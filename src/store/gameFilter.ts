import { create } from 'zustand';
import { NO_FILTER, type GameFilter, type GameSort } from '../lib/gameFilter';
import { useRecent } from './recent';

/** How the games list is filtered and sorted. Kept while a game is open; another player's list starts fresh. */
interface GameFilterState {
  filter: GameFilter;
  sort: GameSort;
  /** The filter row is showing. */
  open: boolean;
  set: (change: Partial<GameFilter>) => void;
  setSort: (sort: GameSort) => void;
  toggle: () => void;
  clear: () => void;
}

export const useGameFilter = create<GameFilterState>((set) => ({
  filter: NO_FILTER,
  sort: 'newest',
  open: false,
  set: (change) => set((s) => ({ filter: { ...s.filter, ...change } })),
  setSort: (sort) => set({ sort }),
  toggle: () => set((s) => ({ open: !s.open })),
  clear: () => set({ filter: NO_FILTER }),
}));

useRecent.subscribe((s, p) => {
  if (s.listedFor !== p.listedFor) useGameFilter.setState({ filter: NO_FILTER, sort: 'newest', open: false });
});
