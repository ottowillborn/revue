import { useState } from 'react';
import { openSearch } from '../../store/search';
import { Icon } from '../icons';
import { SECONDARY } from '../train/shared';

/** Search box that opens the search page for `player`. */
export function FindGame({ player, className = '' }: { player: string; className?: string }) {
  const [text, setText] = useState('');
  return (
    <form
      role="search"
      className={`flex gap-2 ${className}`}
      onSubmit={(e) => {
        e.preventDefault();
        openSearch(player, text);
      }}
    >
      <label className="relative min-w-0 flex-1">
        <span className="sr-only">Find a game of {player} by what happened in it</span>
        <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" />
        <input
          type="search"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Find a game: “I ran the king”"
          autoComplete="off"
          className="w-full rounded-lg border border-ink-700 bg-ink-900 py-2 pl-9 pr-3 text-ink-100 placeholder:text-ink-400 focus:border-ember focus:outline-none"
        />
      </label>
      <button type="submit" className={SECONDARY}>
        Find
      </button>
    </form>
  );
}
