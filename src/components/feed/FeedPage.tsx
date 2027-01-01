import { useCallback, useEffect, useLayoutEffect, useRef } from 'react';
import { useAdvanceKey } from '../../hooks/useAdvanceKey';
import { useDue } from '../../hooks/useDue';
import { useAccount } from '../../store/account';
import { useFeed } from '../../store/feed';
import { useTrainPlayer } from '../../store/train';
import { Loading } from '../Eye';
import { StreakText } from '../train/StreakText';
import { PRIMARY } from '../train/shared';
import { FeedCard } from './FeedCard';
import { FilterMenu } from './FilterMenu';
import { NO_FILTER } from '../../lib/feed/filter';

/** Cards kept on the page either side of the one on screen. */
const NEAR = 1;

const LINK = 'rounded-md px-2 py-1 text-ink-300 hover:bg-ink-800 hover:text-ink-100 pointer-coarse:min-h-11';

/** Combo, what is shown, and the ways out to the other puzzle pages. */
function Bar() {
  const { combo, best } = useFeed((s) => s.progress);
  const setView = useAccount((s) => s.setView);
  const signedIn = useAccount((s) => s.status === 'signedIn');
  const due = useDue().today;
  return (
    <div className="relative mx-auto flex w-full max-w-5xl items-center justify-between gap-2 px-4 py-1 text-xs text-ink-400">
      <h1 className="sr-only">Puzzles</h1>
      <p className="min-w-0 truncate">
        <span key={combo} className={`feed-pop inline-block font-mono text-base tabular ${combo ? 'text-ember' : 'text-ink-100'}`}>
          {combo}
        </span>{' '}
        in a row · best <span className="font-mono text-ink-100 tabular">{best}</span>
        <StreakText className="before:content-['_·_'] max-sm:hidden" />
      </p>
      <div className="flex min-w-0 items-center">
        <FilterMenu />
        <button type="button" onClick={() => setView('train')} className={LINK}>
          Train{due > 0 && <span className="ml-1 font-mono text-ember tabular">{due}</span>}
        </button>
        {signedIn && (
          <button type="button" onClick={() => setView('ladder')} className={`${LINK} max-[389px]:hidden`}>
            Ladder
          </button>
        )}
      </div>
    </div>
  );
}

/** After the last puzzle that fits the filter. */
function End({ none }: { none: boolean }) {
  const { show } = useFeed((s) => s.filter);
  const setFilter = useFeed((s) => s.setFilter);
  return (
    <div className="mx-auto max-w-sm px-4 text-center">
      <h2 className="text-lg font-medium">{show !== 'own' ? 'You’ve done all of these' : none ? 'No mistakes to solve yet' : 'That’s all your mistakes'}</h2>
      <p className="mt-1 text-sm text-ink-400">
        {show === 'own' ? 'They come from your games: list them under Analyze and ReVue finds the moves worth another try.' : 'Choose another kind to go on.'}
      </p>
      <button type="button" onClick={() => setFilter(NO_FILTER)} className={`${PRIMARY} mt-4`}>
        Back to mixed puzzles
      </button>
    </div>
  );
}

/** Endless puzzles, one per screen. */
export function FeedPage() {
  const cards = useFeed((s) => s.cards);
  const index = useFeed((s) => s.index);
  const error = useFeed((s) => s.error);
  const fill = useFeed((s) => s.fill);
  const goTo = useFeed((s) => s.goTo);
  const filter = useFeed((s) => s.filter);
  const ended = useFeed((s) => s.ended);
  const player = useTrainPlayer();
  const box = useRef<HTMLDivElement>(null);

  // Also when the account arrives after the page.
  useEffect(() => void fill(), [fill, player]);

  const ready = cards.length > 0 || ended;
  // Back on the page: where it was left.
  useLayoutEffect(() => {
    const el = box.current;
    if (el) el.scrollTop = useFeed.getState().index * el.clientHeight;
  }, [ready, player, filter]);

  const move = useCallback((delta: number) => {
    const el = box.current;
    if (!el) return;
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ top: (useFeed.getState().index + delta) * el.clientHeight, behavior: smooth ? 'smooth' : 'auto' });
  }, []);
  const next = useCallback(() => move(1), [move]);

  useAdvanceKey(next, ready);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open], [role="dialog"]')) return;
      if ((e.target as HTMLElement | null)?.closest?.('input, select, textarea')) return;
      e.preventDefault();
      if (!e.repeat) move(e.key === 'ArrowDown' ? 1 : -1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [move]);

  return (
    <div className="flex h-full flex-col">
      <Bar />
      {ready ? (
        <div
          ref={box}
          className="feed min-h-0 flex-1"
          onScroll={(e) => goTo(Math.round(e.currentTarget.scrollTop / e.currentTarget.clientHeight))}
        >
          {cards.map((card, i) => (
            <section key={card.key} className="feed-card" aria-label={`Puzzle ${i + 1}`} inert={i !== index}>
              {Math.abs(i - index) <= NEAR && <FeedCard card={card} active={i === index} onNext={next} />}
            </section>
          ))}
          {ended && (
            <section className="feed-card" aria-label="The end" inert={index < cards.length}>
              <End none={!cards.length} />
            </section>
          )}
        </div>
      ) : error ? (
        <div role="alert" className="mx-auto max-w-lg px-4 py-16 text-center">
          <p className="text-sm text-ink-300">The puzzles couldn’t be loaded. Check your connection and try again.</p>
          <button type="button" onClick={() => void fill()} className={`${PRIMARY} mt-4`}>
            Try again
          </button>
        </div>
      ) : (
        <Loading label="Loading puzzles…" className="mt-16" />
      )}
    </div>
  );
}
