import { MATES } from '../../lib/mates/mates';
import { useMates } from '../../store/mates';
import { CARD, SECONDARY } from '../train/shared';
import { HowTo } from './HowTo';

/** Train's list of basic checkmates to practise. */
export function Mates() {
  const records = useMates((s) => s.records);
  const play = useMates((s) => s.play);
  return (
    <section className={`${CARD} mt-4`} aria-labelledby="mates-title">
      <h2 id="mates-title" className="text-base font-medium">
        Basic checkmates
      </h2>
      <p className="mt-1 text-sm text-ink-400">Win against a king alone. It moves by itself, and tries to trip you up.</p>
      <ul className="mt-2 divide-y divide-ink-800">
        {MATES.map((mate) => {
          const r = records[mate.id];
          return (
            <li key={mate.id} className="relative flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-sm text-ink-100">
                  {mate.title}
                  <HowTo mate={mate} />
                </span>
                <span className="block text-xs text-ink-400">
                  Aim for <span className="font-mono tabular">{mate.target}</span> moves
                  {r && (
                    <>
                      {' · '}mated <span className="font-mono text-ink-100 tabular">{r.won}</span>×
                    </>
                  )}
                  {r?.best != null && (
                    <>
                      {' · '}best <span className="font-mono text-ink-100 tabular">{r.best}</span>
                    </>
                  )}
                </span>
              </span>
              <button type="button" aria-label={`Practise ${mate.title.toLowerCase()}`} onClick={() => play(mate.id)} className={`${SECONDARY} w-28 shrink-0`}>
                Practise
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
