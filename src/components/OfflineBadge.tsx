import { useEffect, useState } from 'react';

/** Small status chip: shows when the app is offline (everything still works). */
export function OfflineBadge() {
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);
  if (online) return null;
  return (
    <span className="rounded-full border border-ink-700 px-2 py-0.5 text-xs text-ink-300" title="Postmortem runs fully offline">
      Offline
    </span>
  );
}
