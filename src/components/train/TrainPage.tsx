import { useMemo, useState } from 'react';
import { useAccount } from '../../store/account';
import { useTrain, useTrainPlayer } from '../../store/train';
import { dueItems, dueText, SESSION_SIZE } from '../../lib/train/schedule';
import type { TrainItem, TrainKind } from '../../lib/train/types';
import { LabelIcon } from '../labels';
import { THEMES, THEME_TEXT, ofTheme, themeOf, type Theme } from '../../lib/train/themes';
import { useDue } from '../../hooks/useDue';
import { StreakText } from './StreakText';
import { TrainSession } from './TrainSession';
import { useLearn } from '../../store/learn';
import { LearnPicker } from '../learn/LearnPicker';
import { useMates } from '../../store/mates';
import { MatePlay } from '../mates/MatePlay';
import { Mates } from '../mates/Mates';
import { OpeningPage } from '../learn/OpeningPage';
import { CARD, PRIMARY, SECONDARY, gameLine, moveNo } from './shared';

const KIND_TEXT: Record<TrainKind, { title: string; blurb: string }> = {
  puzzle: { title: 'Puzzles', blurb: 'A mix of every kind: your mistakes, misses and blunders.' },
  opening: { title: 'Opening slips', blurb: 'Replay your opening and find the move where you went wrong.' },
};

/** What the list of items shows. */
type Show = 'all' | 'opening' | Theme;

/** Items listed before "Show all". */
const RECENT = 12;

function nextDue(items: TrainItem[], now: number): string | null {
  if (!items.length) return null;
  const soonest = items.reduce((a, b) => (b.srs.due < a.srs.due ? b : a));
  return dueText(soonest.srs, now);
}

/** A session's worth of items to practise ahead of time, soonest due first. */
const soonest = (items: TrainItem[]) =>
  [...items]
    .sort((a, b) => a.srs.due - b.srs.due || (a.srs.lastAt ?? 0) - (b.srs.lastAt ?? 0))
    .slice(0, SESSION_SIZE)
    .map((i) => i.id);

function KindCard({ kind, items, primary }: { kind: TrainKind; items: TrainItem[]; primary: boolean }) {
  const start = useTrain((s) => s.start);
  const now = Date.now();
  const own = items.filter((i) => i.kind === kind);
  const due = dueItems(own, now).length;
  const text = KIND_TEXT[kind];
  return (
    <section className={`${CARD} flex flex-col`} aria-label={text.title}>
      <div className="flex items-baseline justify-between gap-2">
        <h2 className="text-base font-medium">{text.title}</h2>
        <p className="text-sm text-ink-400">
          <span className="font-mono text-ink-100 tabular">{due}</span> due
          <span className="text-ink-600"> · </span>
          <span className="font-mono tabular">{own.length}</span> total
        </p>
      </div>
      <p className="mt-1 text-sm text-ink-400">{text.blurb}</p>
      <div className="mt-auto flex flex-wrap items-center gap-3 pt-3">
        <button
          type="button"
          disabled={!own.length}
          onClick={() => (due ? start(kind) : start(kind, { ids: soonest(own) }))}
          className={primary && due ? PRIMARY : SECONDARY}
        >
          {due ? `Start ${Math.min(due, SESSION_SIZE)}` : own.length ? `Practise ${Math.min(own.length, SESSION_SIZE)}` : 'Nothing yet'}
        </button>
        {!due && own.length > 0 && <span className="text-xs text-ink-400">Nothing due · next {nextDue(own, now)}</span>}
      </div>
    </section>
  );
}

/** The puzzles sorted by what they train, each with a session of just those. */
function Themes({ items }: { items: TrainItem[] }) {
  const start = useTrain((s) => s.start);
  const now = Date.now();
  const rows = THEMES.map((theme) => ({ theme, own: ofTheme(items, theme) })).filter((r) => r.own.length);
  if (!rows.length) return null;
  return (
    <section className={`${CARD} mt-4`} aria-label="Puzzles by kind">
      <h2 className="text-base font-medium">Puzzles by kind</h2>
      <ul className="mt-2 divide-y divide-ink-800">
        {rows.map(({ theme, own }) => {
          const due = dueItems(own, now).length;
          const { title, blurb } = THEME_TEXT[theme];
          const action = due ? `Start ${Math.min(due, SESSION_SIZE)}` : `Practise ${Math.min(own.length, SESSION_SIZE)}`;
          return (
            <li key={theme} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block text-sm text-ink-100">{title}</span>
                <span className="block text-xs text-ink-400">{blurb}</span>
                <span className="block text-xs text-ink-400">
                  <span className="font-mono text-ink-100 tabular">{due}</span> due · <span className="font-mono tabular">{own.length}</span> total
                </span>
              </span>
              <button
                type="button"
                aria-label={`${title}: ${action}`}
                onClick={() => start('puzzle', due ? { theme } : { theme, ids: soonest(own) })}
                className={`${SECONDARY} w-28 shrink-0 whitespace-nowrap px-2`}
              >
                {action}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ItemRow({ item, showTheme }: { item: TrainItem; showTheme: boolean }) {
  const start = useTrain((s) => s.start);
  const theme = showTheme ? themeOf(item) : null;
  return (
    <li>
      <button
        type="button"
        onClick={() => start(item.kind, { ids: [item.id] })}
        className="flex w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-ink-800 pointer-coarse:min-h-11"
      >
        <LabelIcon label={item.kind === 'opening' ? 'book' : item.label} title={item.kind === 'opening' ? 'Opening drill' : undefined} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm text-ink-100">
            <span className="font-mono tabular">
              {moveNo(item)}
              {item.played.san}
            </span>
            {item.kind === 'opening' && item.meta.family && <span className="text-ink-400"> · {item.meta.family}</span>}
          </span>
          <span className="block truncate text-xs text-ink-400">
            {theme && `${THEME_TEXT[theme].title} · `}
            {gameLine(item)}
          </span>
        </span>
        <span className="shrink-0 text-xs text-ink-400">{dueText(item.srs, Date.now())}</span>
      </button>
    </li>
  );
}

export function TrainPage() {
  const session = useTrain((s) => s.session);
  const items = useTrain((s) => s.items);
  const loaded = useTrain((s) => s.loaded);
  const accounts = useAccount((s) => s.enabled);
  const signedIn = useAccount((s) => s.status === 'signedIn');
  const setView = useAccount((s) => s.setView);
  const player = useTrainPlayer();
  const own = useMemo(() => items.filter((i) => i.username === player), [items, player]);
  const [show, setShow] = useState<Show>('all');
  const recent = useMemo(
    () =>
      own
        .filter((i) => show === 'all' || (themeOf(i) ?? 'opening') === show)
        .sort((a, b) => b.meta.date.localeCompare(a.meta.date) || b.ply - a.ply),
    [own, show],
  );
  const [all, setAll] = useState(false);
  const due = useDue().today;

  const opening = useLearn((s) => s.opening);

  const mate = useMates((s) => s.playing);
  const round = useMates((s) => s.round);

  if (mate) return <MatePlay key={`${mate}-${round}`} id={mate} />;
  if (session) return <TrainSession />;
  if (opening) return <OpeningPage items={own} />;

  const findGames = () => setView(accounts && signedIn ? 'home' : accounts ? 'analyze' : 'home');

  return (
    <div className="enter mx-auto w-full max-w-4xl px-4 py-6 sm:py-8">
      <h1 className="text-2xl font-semibold tracking-tight">Train</h1>
      <p className="mt-0.5 text-sm text-ink-400">
        {player ? (
          <>
            From <span className="text-ink-100">{player}</span>’s games analyzed in this browser ·{' '}
            <span className="font-mono text-ink-100 tabular">{due}</span> due today
            <StreakText className="before:content-['_·_']" />
          </>
        ) : (
          'From games analyzed in this browser.'
        )}
      </p>

      {loaded && own.length === 0 ? (
        <>
          <div className={`${CARD} mt-5 max-w-xl`}>
            <h2 className="text-base font-medium">No puzzles yet</h2>
            <p className="mt-1 text-sm text-ink-400">
              Puzzles appear as games are analyzed. List a player’s Chess.com games and each one that finishes its
              background pass turns that player’s mistakes, misses and blunders into puzzles, and their opening slip into a
              drill. They’re kept in this browser and come back on a schedule: tomorrow if you miss one, then 1, 3, 7 and 21
              days as you get it right.
            </p>
            <button type="button" onClick={findGames} className={`${PRIMARY} mt-3`}>
              Find games
            </button>
          </div>
          <Mates />
          <LearnPicker items={own} />
        </>
      ) : (
        <>
          <div className="mt-5 grid gap-4 sm:grid-cols-2">
            <KindCard kind="puzzle" items={own} primary />
            <KindCard kind="opening" items={own} primary={false} />
          </div>
          <Themes items={own} />
          <Mates />
          <LearnPicker items={own} />
          {own.length > 0 && (
            <section className="mt-6" aria-label="Recent puzzles">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-sm font-medium text-ink-300">{all ? 'All' : 'Recent'}</h2>
                <select
                  aria-label="Show in the list"
                  value={show}
                  onChange={(e) => setShow(e.target.value as Show)}
                  className={`min-w-0 rounded-md border bg-ink-900 px-2 py-1.5 text-sm hover:border-ink-600 pointer-coarse:min-h-11 ${
                    show === 'all' ? 'border-ink-700 text-ink-300' : 'border-ember-dim text-ink-100'
                  }`}
                >
                  <option value="all">Every kind</option>
                  {THEMES.filter((t) => t === show || own.some((i) => themeOf(i) === t)).map((t) => (
                    <option key={t} value={t}>
                      {THEME_TEXT[t].title}
                    </option>
                  ))}
                  {(show === 'opening' || own.some((i) => i.kind === 'opening')) && <option value="opening">{KIND_TEXT.opening.title}</option>}
                </select>
              </div>
              <ul className="mt-2 divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700 bg-ink-900">
                {(all ? recent : recent.slice(0, RECENT)).map((i) => (
                  <ItemRow key={i.id} item={i} showTheme={show === 'all'} />
                ))}
              </ul>
              <div className="mt-2 flex items-center justify-between gap-3 text-xs text-ink-400">
                <p>Tap one to play it again, any time.</p>
                {recent.length > RECENT && (
                  <button type="button" onClick={() => setAll((a) => !a)} className="hover:text-ink-100 pointer-coarse:min-h-11">
                    {all ? 'Show fewer' : `Show all ${recent.length}`}
                  </button>
                )}
              </div>
            </section>
          )}
        </>
      )}
    </div>
  );
}
