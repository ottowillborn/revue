import { useAccount, type View } from './account';
import { useGame } from './game';
import { useLadder } from './ladder';
import { useLearn } from './learn';
import { useMates } from './mates';
import { listedId, reopen, useRecent } from './recent';
import { loadOpened } from './saved';
import { useTrain } from './train';
import type { Game, Side } from '../lib/types';

/**
 * Browser history for the app's pages: the phone's (or browser's) Back closes a
 * game, ends a session or leaves a page, and a reload comes back to the same
 * page. The stores stay the source of truth; this follows them. Pages live in
 * history.state, not in the URL, which sign-in links use.
 */
export interface Route {
  view: View;
  opening?: { name: string; side: Side; from: View };
  /** A training session, line or ladder puzzle is being played. Can't be resumed from history. */
  play?: boolean;
  /** Id of the open game. */
  game?: string;
}

interface Entry {
  revue: 1;
  /** Position in this tab's history, to tell back from forward. */
  idx: number;
  route: Route;
  scroll: number;
  /** The entry behind this one. */
  prev: { key: string; scroll: number } | null;
  /** Move shown in the open game, and the player listed under Analyze: restored on reload only. */
  move?: number;
  player?: string;
}

export const routeKey = (r: Route) => [r.view, r.opening?.name ?? '', r.play ? 'play' : '', r.game ?? ''].join('|');

let gameId: { game: Game; id: string } | null = null;
function openGameId(): string | undefined {
  const game = useGame.getState().game;
  if (!game) return undefined;
  if (gameId?.game !== game) {
    // Any other game was just saved as the latest opened one.
    gameId = { game, id: listedId(game) ?? loadOpened()[0]?.id ?? 'unsaved' };
  }
  return gameId.id;
}

function currentRoute(): Route {
  const { view } = useAccount.getState();
  const learn = useLearn.getState();
  const inTrain = view === 'train';
  const play = (inTrain && !!(useTrain.getState().session || learn.session || useMates.getState().playing)) || (view === 'ladder' && !!useLadder.getState().playing);
  return {
    view,
    ...(inTrain && learn.opening ? { opening: { name: learn.opening.name, side: learn.side, from: learn.from } } : {}),
    ...(play ? { play } : {}),
    ...(useGame.getState().game ? { game: openGameId() } : {}),
  };
}

let entry: Entry;
/** Waiting for the popstate of our own history.back(). */
let goingBack = false;
/** An entry is being applied to the stores; their changes aren't new pages. */
let applying = false;
let queued = false;
/** Scroll position when the stores first changed, before the new page renders. */
let leftAt = 0;

const isEntry = (s: unknown): s is Entry => (s as Entry | null)?.revue === 1;

function write(e: Entry, how: 'push' | 'replace') {
  entry = e;
  if (how === 'push') history.pushState(e, '');
  else history.replaceState(e, '');
}

function changed() {
  if (queued || applying || goingBack) return;
  queued = true;
  leftAt = window.scrollY;
  // One step can change several stores.
  queueMicrotask(() => {
    queued = false;
    sync();
  });
}

function sync() {
  if (applying || goingBack) return;
  const route = currentRoute();
  const key = routeKey(route);
  if (key === routeKey(entry.route)) {
    // Same page, e.g. the opening's other side.
    if (JSON.stringify(route) !== JSON.stringify(entry.route)) write({ ...entry, route }, 'replace');
    return;
  }
  if (entry.prev?.key === key) {
    // Back inside the app is Back in the history too.
    goingBack = true;
    scrollSoon(entry.prev.scroll);
    history.back();
    return;
  }
  write({ ...entry, scroll: leftAt }, 'replace');
  write({ revue: 1, idx: entry.idx + 1, route, scroll: 0, prev: { key: routeKey(entry.route), scroll: leftAt } }, 'push');
  scrollSoon(0);
}

let stopScroll = () => {};
/** Scrolls once the page has rendered. Restoring waits for content still loading, unless the user scrolls first. */
function scrollSoon(y: number, patient = false) {
  stopScroll();
  let raf = 0;
  const until = performance.now() + (patient ? 5000 : 0);
  const events = ['wheel', 'touchstart', 'pointerdown', 'keydown'];
  const stop = () => {
    cancelAnimationFrame(raf);
    for (const e of events) window.removeEventListener(e, stop);
  };
  const attempt = () => {
    window.scrollTo(0, y);
    if (Math.abs(window.scrollY - y) > 2 && performance.now() < until) raf = requestAnimationFrame(attempt);
    else stop();
  };
  if (patient) for (const e of events) window.addEventListener(e, stop, { passive: true });
  stopScroll = stop;
  raf = requestAnimationFrame(attempt);
}

/** Shows `route` as far as it can be: a session isn't resumed, and a game no longer saved isn't reopened. */
async function show(route: Route) {
  const account = useAccount.getState();
  const game = useGame.getState();
  if (game.game && openGameId() !== route.game) game.closeGame();
  if (account.view !== route.view) account.setView(route.view);
  if (!route.play) {
    if (useTrain.getState().session) useTrain.getState().end();
    if (useLearn.getState().session) useLearn.getState().end();
    if (useMates.getState().playing) useMates.getState().stop();
    if (useLadder.getState().playing) useLadder.getState().stop();
  }
  const learn = useLearn.getState();
  if (!route.opening) {
    if (learn.opening) learn.close();
  } else if (learn.opening?.name !== route.opening.name) {
    if (learn.status !== 'ready') await learn.load();
    // Unless the user has moved on while it loaded.
    if (useAccount.getState().view === 'train' && !useLearn.getState().opening) {
      useLearn.getState().open(route.opening.name, route.opening.side);
      useLearn.setState({ from: route.opening.from });
    }
  }
  if (route.game && !useGame.getState().game) reopen(route.game);
}

async function apply(route: Route) {
  applying = true;
  try {
    await show(route);
  } finally {
    applying = false;
  }
  // What is really shown, if it couldn't all be.
  write({ ...entry, route: currentRoute() }, 'replace');
}

function onPop(e: PopStateEvent) {
  const from = entry;
  if (!isEntry(e.state)) {
    // Not ours, e.g. a sign-in link's hash was cleared: adopt it as this page.
    goingBack = false;
    write({ ...from, idx: from.idx + 1, prev: null }, 'replace');
    return;
  }
  entry = e.state;
  if (goingBack) {
    goingBack = false;
    sync();
    return;
  }
  // A finished session can't be gone back into: skip over it.
  if (entry.route.play && entry.idx < from.idx && routeKey(currentRoute()) !== routeKey(entry.route)) {
    if (entry.idx > 0) {
      history.back();
      return;
    }
  }
  void apply(entry.route);
  scrollSoon(entry.scroll);
}

/** Starts following the stores, after restoring the page a reload was on. Called once, before the first render. */
export function initNav() {
  history.scrollRestoration = 'manual';
  const saved: unknown = history.state;
  if (isEntry(saved)) {
    entry = saved;
    if (saved.route.view === 'analyze' && saved.player) void useRecent.getState().search(saved.player);
    void apply(saved.route);
    if (saved.route.game && saved.move) useGame.getState().goto(saved.move, false);
    scrollSoon(saved.scroll, true);
  } else {
    entry = { revue: 1, idx: 0, route: currentRoute(), scroll: 0, prev: null };
    write(entry, 'replace');
  }
  window.addEventListener('popstate', onPop);
  for (const store of [useAccount, useGame, useLearn, useTrain, useLadder, useMates] as { subscribe: (fn: () => void) => void }[]) store.subscribe(changed);
  // Saved soon after they change: an update made while the page unloads is lost.
  const remember = () => {
    if (goingBack || applying || queued) return;
    write({ ...entry, scroll: window.scrollY, move: useGame.getState().index, player: useRecent.getState().listedFor ?? undefined }, 'replace');
  };
  let timer = 0;
  const rememberSoon = () => {
    clearTimeout(timer);
    timer = window.setTimeout(remember, 400);
  };
  window.addEventListener('scroll', rememberSoon, { passive: true });
  useGame.subscribe((s, p) => {
    if (s.index !== p.index) rememberSoon();
  });
  useRecent.subscribe((s, p) => {
    if (s.listedFor !== p.listedFor) rememberSoon();
  });
}
