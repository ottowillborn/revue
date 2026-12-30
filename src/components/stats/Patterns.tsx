import type { Pattern } from '../../lib/stats';
import { CARD } from './shared';

/** Habits found across the filtered games; only rendered when something stands out. */
export function Patterns({ items }: { items: Pattern[] }) {
  if (!items.length) return null;
  return (
    <section className={CARD} aria-labelledby="habits-title">
      <h2 id="habits-title" className="font-medium">
        What you keep doing
      </h2>
      <ul className="mt-2 space-y-1.5 text-sm text-ink-100">
        {items.map((p) => (
          <li key={p.id} className="flex gap-2">
            <span aria-hidden="true" className="mt-[0.45rem] h-1.5 w-1.5 shrink-0 rounded-full bg-ink-400" />
            <span>{p.text}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
