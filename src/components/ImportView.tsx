import { useEffect, useEffectEvent, useRef, useState } from 'react';
import { useGame } from '../store/game';
import { SAMPLE_PGN } from '../lib/sample';
import { pgnFromText } from '../lib/importText';
import { RecentGames } from './RecentGames';

const MAX_BYTES = 5 * 1024 * 1024;
/** Games of a file listed at a time. */
const PICKER_STEP = 200;

/** The text box's content, kept while a game is open. */
let draft = '';

/** `analyze`: the signed-in Analyze page (any player or PGN); default: the account-less home page. */
export function ImportView({ mode = 'home' }: { mode?: 'home' | 'analyze' }) {
  const importText = useGame((s) => s.importText);
  const error = useGame((s) => s.importError);
  const picker = useGame((s) => s.picker);
  const pickGame = useGame((s) => s.pickGame);
  const [text, setTextState] = useState(draft);
  const [dragging, setDragging] = useState(false);
  /** What is wrong before it gets as far as being read as a PGN. */
  const [ownError, setOwnError] = useState<string | null>(null);
  const [listed, setListed] = useState(PICKER_STEP);
  const fileInput = useRef<HTMLInputElement>(null);

  const result = useRef<HTMLDivElement>(null);

  function setText(t: string) {
    draft = t;
    setTextState(t);
  }

  function load(t: string) {
    setOwnError(null);
    setListed(PICKER_STEP);
    try {
      importText(pgnFromText(t));
    } catch (e) {
      setOwnError(e instanceof Error ? e.message : String(e));
    }
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setOwnError(`${file.name} is larger than 5 MB.`);
      return;
    }
    let content: string;
    try {
      content = await file.text();
    } catch {
      // A folder, or a file that has gone.
      setOwnError(`${file.name} can’t be opened.`);
      return;
    }
    setText(content);
    load(content);
  }

  // Dropped anywhere on the page: missing the box would make the browser leave ReVue for the file.
  const onDrop = useEffectEvent((e: DragEvent) => {
    setDragging(false);
    if (!e.dataTransfer?.types.includes('Files')) return;
    e.preventDefault();
    void readFile(e.dataTransfer.files[0]);
  });
  useEffect(() => {
    const over = (e: DragEvent) => {
      if (!e.dataTransfer?.types.includes('Files')) return;
      e.preventDefault();
      setDragging(true);
    };
    const leave = (e: DragEvent) => {
      if (!e.relatedTarget) setDragging(false);
    };
    const drop = (e: DragEvent) => onDrop(e);
    window.addEventListener('dragover', over);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragover', over);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  const shownError = ownError ?? error;
  // On a phone these appear below the screen.
  useEffect(() => {
    if (shownError || picker) result.current?.scrollIntoView({ block: 'nearest' });
  }, [shownError, picker]);

  return (
    <div className="enter mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
      {mode === 'analyze' ? (
        <>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Analyze a game</h1>
          <p className="mt-2 text-ink-300">Look up any Chess.com player’s recent games, or paste a PGN.</p>
        </>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">Every game leaves evidence.</h1>
          <p className="mt-2 text-ink-300">
            Find a Chess.com player’s recent games, or paste a PGN. Stockfish runs right here in your browser.
          </p>
        </>
      )}

      <div className="mt-6">
        <RecentGames />
      </div>

      <div className="mt-8 flex items-center gap-3 text-xs uppercase tracking-wider text-ink-400">
        <span className="h-px flex-1 bg-ink-800" />
        or paste a PGN
        <span className="h-px flex-1 bg-ink-800" />
      </div>

      <div
        className={`relative mt-4 rounded-xl border transition-colors ${
          dragging ? 'border-ember bg-ink-800' : 'border-ink-700 bg-ink-900'
        }`}
      >
        <label htmlFor="pgn-input" className="sr-only">
          PGN text
        </label>
        <textarea
          id="pgn-input"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) load(text);
          }}
          spellCheck={false}
          placeholder={'[White "…"]\n[Black "…"]\n\n1. e4 e5 2. Nf3 …'}
          className="h-52 w-full resize-y rounded-xl bg-transparent p-4 font-mono text-sm text-ink-100 placeholder:text-ink-600 focus:outline-none"
        />
        {dragging && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center rounded-xl text-ember">
            Drop the .pgn file
          </div>
        )}
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={!text.trim()}
          onClick={() => load(text)}
          className="rounded-lg bg-ember px-4 py-2 font-medium text-ink-950 hover:opacity-90 disabled:opacity-40"
        >
          Analyze game
        </button>
        <button
          type="button"
          onClick={() => fileInput.current?.click()}
          className="rounded-lg border border-ink-700 px-4 py-2 text-ink-100 hover:bg-ink-800"
        >
          Open file…
        </button>
        <button
          type="button"
          onClick={() => {
            setText(SAMPLE_PGN);
            load(SAMPLE_PGN);
          }}
          className="rounded-lg px-3 py-2 text-ink-300 underline-offset-4 hover:text-ink-100 hover:underline"
        >
          Load sample game
        </button>
        <input
          ref={fileInput}
          type="file"
          accept=".pgn,application/x-chess-pgn,text/plain"
          className="hidden"
          onChange={(e) => {
            void readFile(e.target.files?.[0]);
            e.target.value = '';
          }}
        />
      </div>

      <div ref={result} className="scroll-mb-4">
        {shownError && (
          <p role="alert" className="enter mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200">
            <span className="font-medium">Couldn’t read that.</span> {shownError}
          </p>
        )}
        {picker && (
          <div className="enter mt-6">
            <h2 className="text-sm font-medium text-ink-300">This file has {picker.length} games. Pick one:</h2>
            <ul className="scrollbar-thin mt-2 max-h-72 overflow-y-auto rounded-xl border border-ink-700 bg-ink-900">
              {picker.slice(0, listed).map((g) => (
                <li key={g.index} className="border-b border-ink-800 last:border-0">
                  <button
                    type="button"
                    onClick={() => pickGame(g)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-ink-800"
                  >
                    <span className="min-w-0 truncate">
                      {g.white} <span className="text-ink-400">vs</span> {g.black}
                      {g.event && <span className="ml-2 text-xs text-ink-400">{g.event}</span>}
                    </span>
                    <span className="shrink-0 font-mono text-sm text-ink-300">{g.result}</span>
                  </button>
                </li>
              ))}
              {picker.length > listed && (
                <li>
                  <button type="button" onClick={() => setListed((n) => n + PICKER_STEP)} className="w-full px-4 py-2.5 text-sm text-ink-400 hover:bg-ink-800 hover:text-ink-100">
                    Show more ({picker.length - listed} left)
                  </button>
                </li>
              )}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
