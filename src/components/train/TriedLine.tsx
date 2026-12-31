import type { DrawShape } from '@lichess-org/chessground/draw';
import type { Key } from '@lichess-org/chessground/types';
import type { Branch, Replay } from '../../hooks/useReplay';
import type { FeedbackState, Tried } from '../../hooks/useMoveFeedback';
import { formatScore } from '../../engine/score';
import { uciLineToSan } from '../../lib/chessutil';
import { formatLine } from '../../lib/review/explain';
import type { MoveFeedback } from '../../lib/review/feedback';
import { LABEL_META, LabelIcon, VERDICT, badgeSvg } from '../labels';
import { Icon } from '../icons';

export const triedLine = (b: Branch): Tried => ({ startFen: b.start.fen, ucis: b.moves.slice(0, b.cursor).map((m) => m.uci) });

/** The tried move's label on its square, and the best reply to it. */
export function triedShapes(branch: Branch, verdict: FeedbackState | null): DrawShape[] {
  const mv = branch.moves[branch.cursor - 1];
  if (!mv || verdict?.status !== 'ready') return [];
  const out: DrawShape[] = [];
  const reply = verdict.feedback.after.lines[0]?.pv[0];
  if (reply) out.push({ orig: reply.slice(0, 2) as Key, dest: reply.slice(2, 4) as Key, brush: 'pmLine' });
  out.push({ orig: mv.to, customSvg: { html: badgeSvg(verdict.feedback.review.label) } });
  return out;
}

function Verdict({ feedback }: { feedback: MoveFeedback }) {
  const { ply, review, explanation, after } = feedback;
  const reply = after.lines[0] ? uciLineToSan(ply.after, after.lines[0].pv.slice(0, 4)) : [];
  return (
    <div className="enter">
      <p className="flex items-center gap-2 font-medium text-ink-100">
        <LabelIcon label={review.label} />
        <span>
          <span className="font-mono tabular">{ply.san}</span>{' '}
          <span style={{ color: LABEL_META[review.label].color }}>{VERDICT[review.label]}</span>
        </span>
      </p>
      <p className="mt-1.5 break-words text-ink-100">{explanation.text}</p>
      {after.terminal ? (
        after.terminal !== 'checkmate' && <p className="mt-1.5 text-ink-400">The game is drawn.</p>
      ) : (
        <p className="mt-1.5 break-words text-ink-400">
          <span className="font-mono text-ink-100 tabular">{formatScore(after.score)}</span> · best reply{' '}
          <span className="font-mono tabular">{formatLine(ply.after, reply)}</span>
        </p>
      )}
    </div>
  );
}

/** The user's own line from a finished puzzle, with the engine's verdict on the move shown. */
export function TriedLine({ replay, branch, verdict }: { replay: Replay; branch: Branch; verdict: FeedbackState | null }) {
  const [, turn, , , , num] = branch.start.fen.split(' ');
  const offset = turn === 'b' ? 1 : 0;
  return (
    <section className="enter mt-3 text-sm" aria-label="Your line">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-medium text-ink-100">Your line</h3>
        <button
          type="button"
          onClick={replay.leaveBranch}
          className="flex items-center gap-1 rounded-md border border-ink-700 px-2.5 py-1 text-xs text-ink-100 hover:bg-ink-800 pointer-coarse:py-2"
        >
          <Icon name="back" className="h-3.5 w-3.5" /> Back
        </button>
      </div>
      <div className="mt-2 flex flex-wrap gap-1">
        {branch.moves.map((m, k) => {
          const half = k + offset;
          const n = Number(num) + Math.floor(half / 2);
          return (
            <button
              key={k}
              type="button"
              onClick={() => replay.goBranch(k + 1)}
              aria-current={k + 1 === branch.cursor || undefined}
              className={`rounded px-1.5 py-0.5 font-mono text-xs tabular pointer-coarse:px-2.5 pointer-coarse:py-2 ${k + 1 === branch.cursor ? 'bg-ink-600 text-ink-100' : 'text-ink-300 hover:bg-ink-800'}`}
            >
              {half % 2 === 0 ? `${n}.` : k === 0 ? `${n}…` : ''}
              {m.san}
            </button>
          );
        })}
      </div>
      {/* Held open so the buttons below move less as verdicts come in. */}
      <div className="mt-2 min-h-24" aria-live="polite">
        {branch.cursor === 0 ? (
          <p className="text-ink-400">Where your line starts.</p>
        ) : verdict?.status === 'ready' ? (
          <Verdict key={verdict.feedback.ply.after} feedback={verdict.feedback} />
        ) : verdict?.status === 'failed' ? (
          <p className="text-ink-400">The engine couldn’t check this move.</p>
        ) : (
          <p className="text-ink-400">Checking your move…</p>
        )}
      </div>
    </section>
  );
}
