import { useDue } from '../../hooks/useDue';

/** What's left today and what comes back tomorrow, under a finished session. */
export function NextUp() {
  const { today, tomorrow } = useDue();
  const n = (v: number) => <span className="font-mono text-ink-100 tabular">{v}</span>;
  return (
    <p className="mt-3 border-t border-ink-800 pt-3 text-sm text-ink-400">
      {today ? <>{n(today)} still due today</> : 'All done for today'}
      {' · '}
      {tomorrow ? <>{n(tomorrow)} due tomorrow</> : 'nothing due tomorrow'}
    </p>
  );
}
