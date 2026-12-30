import { useRef, useState, type DragEvent } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { useGame } from '../store/game';
import { SAMPLE_PGN } from '../lib/sample';
import { SPRING } from './motion';
import { RecentGames } from './RecentGames';

const MAX_BYTES = 5 * 1024 * 1024;

/** `analyze`: the signed-in Analyze page (any player or PGN); default: the account-less home page. */
export function ImportView({ mode = 'home' }: { mode?: 'home' | 'analyze' }) {
  const importText = useGame((s) => s.importText);
  const error = useGame((s) => s.importError);
  const picker = useGame((s) => s.picker);
  const pickGame = useGame((s) => s.pickGame);
  const [text, setText] = useState('');
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  async function readFile(file: File | undefined) {
    setFileError(null);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setFileError(`${file.name} is larger than 5 MB.`);
      return;
    }
    const content = await file.text();
    setText(content);
    importText(content);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    void readFile(e.dataTransfer.files[0]);
  }

  const shownError = fileError ?? error;

  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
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
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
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
            if (e.key === 'Enter' && (e.metaKey || e.ctrlKey) && text.trim()) importText(text);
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
          onClick={() => importText(text)}
          className="rounded-lg bg-ember px-4 py-2 font-medium text-ink-950 transition-opacity hover:opacity-90 disabled:opacity-40"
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
            importText(SAMPLE_PGN);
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

      <AnimatePresence>
        {shownError && (
          <motion.div
            role="alert"
            initial={{ opacity: 0, y: -4 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            className="mt-4 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            <span className="font-medium">Couldn’t read that PGN.</span> {shownError}
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {picker && (
          <motion.div
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            transition={SPRING}
            className="mt-6"
          >
            <h2 className="text-sm font-medium text-ink-300">
              This file has {picker.length} games. Pick one:
            </h2>
            <ul className="scrollbar-thin mt-2 max-h-72 overflow-y-auto rounded-xl border border-ink-700 bg-ink-900">
              {picker.map((g) => (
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
            </ul>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
