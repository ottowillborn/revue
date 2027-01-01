import { useAccount } from '../store/account';
import { SignInForm } from './Account';
import { LabelIcon } from './labels';

const FEATURES = [
  { title: 'Every game, reviewed', text: 'Your recent Chess.com games are analyzed by Stockfish in your browser. Open any one for a full move-by-move review.' },
  { title: 'Accuracy over time', text: 'See whether you’re improving, by time control and colour.' },
  { title: 'Where it goes wrong', text: 'Blunders, mistakes and missed chances per game, split by opening, middlegame and endgame.' },
  { title: 'Your openings', text: 'Results and accuracy for each opening you play, as White and as Black.' },
] as const;

const STEPS = ['Create an account', 'Link your Chess.com username', 'Your games are analyzed while you browse'];

/** Home when signed out: what an account gets you, with sign-up right there. */
export function Landing() {
  const setView = useAccount((s) => s.setView);
  return (
    <div className="enter mx-auto w-full max-w-4xl px-4 py-8 sm:py-14">
      <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Every game leaves evidence.</h1>
      <p className="mt-2 max-w-2xl text-ink-300">
        Link your Chess.com account and ReVue reviews the games you play: how accurate you are, where your mistakes happen, and how
        your openings score. Stockfish runs right here in your browser.
      </p>

      <div className="mt-8 grid gap-6 md:grid-cols-[minmax(0,1fr)_20rem] md:gap-10">
        <ul className="space-y-4 md:order-first">
          {FEATURES.map((f, i) => (
            <li key={f.title} className="flex gap-3">
              <span className="mt-0.5">
                <LabelIcon label={(['best', 'great', 'blunder', 'book'] as const)[i]!} size={20} title="" />
              </span>
              <span>
                <span className="font-medium text-ink-100">{f.title}</span>
                <span className="mt-0.5 block text-sm text-ink-400">{f.text}</span>
              </span>
            </li>
          ))}
        </ul>

        <div className="order-first rounded-xl border border-ink-700 bg-ink-900 p-4 md:order-none">
          <h2 className="font-medium">Get started</h2>
          <ol className="mt-2 space-y-1 text-sm text-ink-400">
            {STEPS.map((s, i) => (
              <li key={s} className="flex gap-2">
                <span className="font-mono text-ink-300 tabular">{i + 1}.</span>
                {s}
              </li>
            ))}
          </ol>
          <div className="mt-4">
            <SignInForm initialMode="signup" />
          </div>
        </div>
      </div>

      <div className="mt-10 rounded-xl border border-dashed border-ink-700 px-4 py-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
        <p className="text-sm text-ink-300">No account needed to look up any player, paste a PGN or solve puzzles.</p>
        <div className="mt-3 flex shrink-0 gap-2 sm:mt-0">
          <button type="button" onClick={() => setView('analyze')} className="rounded-lg border border-ink-600 px-4 py-2 text-sm text-ink-100 hover:bg-ink-800">
            Analyze a game
          </button>
          <button type="button" onClick={() => setView('feed')} className="rounded-lg border border-ink-600 px-4 py-2 text-sm text-ink-100 hover:bg-ink-800">
            Solve puzzles
          </button>
        </div>
      </div>
    </div>
  );
}
