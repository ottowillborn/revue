import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAccount } from '../../store/account';
import { useGame } from '../../store/game';
import { useTutorial } from '../../store/tutorial';
import type { Label } from '../../lib/review/config';
import { useExtension } from '../../store/flagBridge';
import { canUseExtension } from '../../lib/platform';
import { ExtensionSteps } from '../ExtensionHint';
import { Eye } from '../Eye';
import { Icon } from '../icons';
import { LABEL_META, LabelIcon } from '../labels';
import { PRIMARY, SECONDARY } from '../train/shared';
import { SolveBoard, StepBoard } from './Boards';

interface Step {
  title: string;
  points: ReactNode[];
  visual: ReactNode;
}

const Key = ({ children }: { children: ReactNode }) => (
  <kbd className="rounded bg-ink-800 px-1 font-mono text-xs text-ink-100">{children}</kbd>
);
const B = ({ children }: { children: ReactNode }) => <b className="font-medium text-ink-100">{children}</b>;

const SAMPLE_ROWS = [
  { result: 'Won', style: 'bg-emerald-500/15 text-emerald-300', name: 'Opponent 1', accuracy: '84.2' },
  { result: 'Lost', style: 'bg-rose-500/15 text-rose-300', name: 'Opponent 2', accuracy: '61.7' },
  { result: 'Won', style: 'bg-emerald-500/15 text-emerald-300', name: 'Opponent 3', accuracy: null },
];

function GamesVisual() {
  return (
    <div aria-hidden="true">
      <p className="mb-2 text-xs text-ink-400">Example</p>
      <ul className="divide-y divide-ink-800 overflow-hidden rounded-xl border border-ink-700 bg-ink-950 text-sm">
        {SAMPLE_ROWS.map((r) => (
          <li key={r.name} className="flex items-center gap-3 px-3 py-2.5">
            <span className={`w-11 rounded py-0.5 text-center text-xs font-medium ${r.style}`}>{r.result}</span>
            <span className="min-w-0 flex-1 truncate">{r.name}</span>
            {r.accuracy ? (
              <span className="font-mono tabular">{r.accuracy}</span>
            ) : (
              <span className="flex w-16 flex-col items-end gap-1 text-[11px] text-ink-400">
                analyzing
                <span className="h-1 w-full overflow-hidden rounded-full bg-ink-800">
                  <span className="block h-full w-3/5 bg-ember" />
                </span>
              </span>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

const LEGEND: { label: Label; text: string }[] = [
  { label: 'best', text: 'the engine’s choice' },
  { label: 'inaccuracy', text: 'a small slip' },
  { label: 'mistake', text: 'costs you real chances' },
  { label: 'miss', text: 'a big chance not taken' },
  { label: 'blunder', text: 'gives away the most' },
];

function PracticeVisual() {
  return (
    <div>
      <p className="mb-2 text-xs text-ink-400">What the badges mean</p>
      <ul className="space-y-2 rounded-xl border border-ink-700 bg-ink-950 p-3 text-sm">
        {LEGEND.map(({ label, text }) => (
          <li key={label} className="flex items-center gap-2.5">
            <LabelIcon label={label} />
            <span>
              {LABEL_META[label].name} <span className="text-ink-400">{text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const HEADER: { icon: string; name: string; text: string }[] = [
  { icon: 'search', name: 'Analyze', text: 'any player’s games, or a PGN' },
  { icon: 'target', name: 'Train', text: 'puzzles from your games' },
  { icon: 'ladder', name: 'Ladder', text: 'timed puzzles' },
  { icon: 'user', name: 'You', text: 'your page; again for your account' },
  { icon: 'sliders', name: 'Settings', text: 'board colours and engine' },
];

function HeaderVisual() {
  return (
    <div>
      <p className="mb-2 text-xs text-ink-400">At the top of every page</p>
      <ul className="space-y-2.5 rounded-xl border border-ink-700 bg-ink-950 p-3 text-sm">
        {HEADER.map((h) => (
          <li key={h.name} className="flex items-start gap-2.5">
            <Icon name={h.icon} className="mt-0.5 h-4 w-4 shrink-0 text-ember" />
            <span>
              {h.name} <span className="text-ink-400">{h.text}</span>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The extension's prompt (extension/chesscom.js), on a finished game. */
function ExtensionVisual() {
  return (
    <div aria-hidden="true">
      <p className="mb-2 text-xs text-ink-400">On Chess.com, when a game ends</p>
      <div className="flex h-40 flex-col justify-between rounded-xl border border-ink-700 bg-ink-950 p-3 sm:h-52">
        <p className="mx-auto mt-3 rounded-lg bg-ink-800 px-6 py-3 text-sm text-ink-300 sm:mt-6">Game over</p>
        <div className="flex items-center gap-2 self-start whitespace-nowrap rounded-xl border border-ink-600 bg-ink-900 px-2.5 py-2 text-xs font-semibold shadow-xl">
          <Eye size={26} blink="loop" />
          Flag for ReVue
          <span className="ml-1 text-ember">Review now</span>
        </div>
      </div>
    </div>
  );
}

/** How to get the extension, as far as this browser can. */
function GetExtension() {
  const { installed, outdated } = useExtension();
  if (installed && !outdated) return <><B>It’s installed</B> in this browser, so you’re ready to go.</>;
  if (!installed && !canUseExtension()) return <>To get it, open ReVue in <B>Chrome, Edge or Brave on a computer</B>.</>;
  return (
    <details>
      <summary className="cursor-pointer font-medium text-ember underline-offset-2 hover:underline pointer-coarse:py-2">
        {outdated ? 'How to update it' : 'How to install it'}
      </summary>
      <div className="mt-2">
        <ExtensionSteps />
      </div>
      {!outdated && <p className="mt-2 text-xs text-ink-400">For later: “Get the extension” at the top of the page has the same steps.</p>}
    </details>
  );
}

const STEPS: Step[] = [
  {
    title: 'Your games, analyzed for you',
    visual: <GamesVisual />,
    points: [
      <>Link your Chess.com username and ReVue lists your <B>20 latest games</B>.</>,
      <>Each one is analyzed here in your browser, so <B>keep the tab open</B> while they finish.</>,
      <>Your accuracy, mistakes and openings build up on your page.</>,
      <><B>Click a game</B> to open its full review.</>,
    ],
  },
  {
    title: 'Step through a review',
    visual: <StepBoard />,
    points: [
      <>Use the buttons under the board<span className="hidden pointer-fine:inline">, or <Key>←</Key> <Key>→</Key></span>.</>,
      <>A <B>badge</B> rates each move, and a green <B>arrow</B> shows a better one. The Debrief panel says why.</>,
      <><B>Key moments</B> takes you to where the game turned.</>,
      <><B>Drag any piece</B> to try your own idea. The engine scores it live.</>,
    ],
  },
  {
    title: 'Fix your mistakes',
    visual: <SolveBoard />,
    points: [
      <>In a review, <B>Retry mistakes</B> puts you back before each mistake to find a better move. It opens once the analysis is done.</>,
      <>Stuck? Ask for a hint or the answer.</>,
      <>Puzzles work the same way: play the move on the board.</>,
    ],
  },
  {
    title: 'Practise a little each day',
    visual: <PracticeVisual />,
    points: [
      <><B>Train</B> turns your own mistakes into puzzles, and your opening slips into drills. You can also learn any opening’s main lines there.</>,
      <>Miss one and it’s back tomorrow. Get it right and it returns after 1, 3, 7, then 21 days.</>,
      <><B>Ladder</B> is 250 puzzles from easy to hard. Faster answers score more.</>,
    ],
  },
  {
    title: 'Review straight from Chess.com',
    visual: <ExtensionVisual />,
    points: [
      <>The free <B>browser extension</B> is optional. It asks what to do with each game you finish on Chess.com.</>,
      <><B>Review now</B> opens the game’s review here straight away.</>,
      <><B>Flag for ReVue</B> saves it for later: it’s marked with a flag in your games list, and the flag button above the list shows only those.</>,
      <GetExtension />,
    ],
  },
  {
    title: 'Find your way around',
    visual: <HeaderVisual />,
    points: [
      <>The <B>arrow</B> at the top left takes you back.</>,
      <span data-keys>Press <Key>?</Key> in a review to see every shortcut.</span>,
      <>To see this again, open <B>Settings</B> and choose “How ReVue works”.</>,
    ],
  },
];

/** Shown once to a new account on its home page, or from Settings. Mounted only while open, so it always starts at step 1. */
export function Tutorial() {
  const user = useAccount((s) => (s.status === 'signedIn' ? s.user?.id : undefined));
  const atHome = useAccount((s) => s.view === 'home');
  const inGame = useGame((s) => s.game !== null);
  const open = useTutorial((s) => s.open);
  const welcome = useTutorial((s) => s.welcome);
  if (!user || !(open || (welcome === user && atHome && !inGame))) return null;
  return <TutorialDialog user={user} />;
}

function TutorialDialog({ user }: { user: string }) {
  const linked = useAccount((s) => s.chesscom !== null);
  const setView = useAccount((s) => s.setView);
  const close = useTutorial((s) => s.close);
  const [k, setK] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const step = STEPS[k]!;
  const last = k === STEPS.length - 1;

  useEffect(() => {
    const d = dialog.current;
    if (d && !d.open) d.showModal();
    next.current?.focus();
  }, []);
  useEffect(() => void body.current?.scrollTo({ top: 0 }), [k]);

  function finish() {
    close(user);
    if (linked) return;
    // On to the one thing left to do.
    setView('home');
    setTimeout(() => document.getElementById('link-user')?.focus(), 0);
  }

  return (
    <dialog
      ref={dialog}
      aria-labelledby="tutorial-title"
      onClose={() => close(user)}
      className="m-auto w-[min(44rem,calc(100vw-1.5rem))] max-w-none rounded-xl border border-ink-700 bg-ink-900 p-0 text-ink-100 shadow-2xl backdrop:bg-ink-950/70"
    >
      <div className="flex max-h-[calc(100dvh-1.5rem)] flex-col">
        <div className="flex items-center justify-between gap-2 px-4 pt-3">
          <p className="text-xs text-ink-400">
            How ReVue works · <span className="font-mono tabular">{k + 1} / {STEPS.length}</span>
          </p>
          <button
            type="button"
            onClick={() => close(user)}
            className="-mr-2 rounded-md px-2 py-1.5 text-sm text-ink-400 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11 pointer-coarse:px-3"
          >
            {last ? 'Close' : 'Skip'}
          </button>
        </div>

        <div ref={body} className="scrollbar-thin min-h-0 flex-1 overflow-y-auto px-4 pb-4 pt-1 sm:min-h-[23rem]">
          {/* Fades only: a board measures itself on mount. */}
          <div key={k} className="enter-fade grid gap-x-6 gap-y-3 sm:grid-cols-[17rem_minmax(0,1fr)] sm:grid-rows-[auto_1fr]">
            <h2 id="tutorial-title" aria-live="polite" className="text-lg font-semibold tracking-tight sm:col-start-2">
              {step.title}
            </h2>
            {/* Phones: right under the title, so a board to try is in view. */}
            <div className="mx-auto w-full max-w-[15rem] sm:col-start-1 sm:row-span-2 sm:row-start-1 sm:max-w-none">{step.visual}</div>
            <ul className="list-disc space-y-2 pl-4 text-sm leading-relaxed text-ink-300 marker:text-ink-600 sm:col-start-2">
              {step.points.map((p, i) => (
                <li key={i} className="not-pointer-fine:has-data-keys:hidden">{p}</li>
              ))}
            </ul>
          </div>
        </div>

        <div className="flex items-center justify-between gap-3 border-t border-ink-800 px-4 py-3">
          <div className="flex gap-1.5" aria-hidden="true">
            {STEPS.map((s, i) => (
              <span key={s.title} className={`h-1.5 w-2.5 rounded-full sm:w-5 transition-colors duration-200 ${i <= k ? 'bg-ember' : 'bg-ink-700'}`} />
            ))}
          </div>
          <div className="flex gap-2">
            {k > 0 && (
              <button type="button" onClick={() => setK(k - 1)} className={SECONDARY}>
                Back
              </button>
            )}
            <button ref={next} type="button" onClick={last ? finish : () => setK(k + 1)} className={`${PRIMARY} whitespace-nowrap`}>
              {!last ? 'Next' : linked ? 'Done' : 'Link Chess.com'}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
