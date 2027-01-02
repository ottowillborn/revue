import { create } from 'zustand';
import { loadRecords, saveRecords, withWin, type MateId, type MateRecords } from '../lib/mates/mates';

/** Practising the basic checkmates. The game itself lives on its page; only the records are saved, in this browser. */
interface MatesState {
  playing: MateId | null;
  /** Counts positions, so that another one starts afresh. */
  round: number;
  records: MateRecords;
  play: (id: MateId) => void;
  stop: () => void;
  /** Mated in `moves`. alone: without hints or moves taken back. */
  won: (id: MateId, moves: number, alone: boolean) => void;
}

export const useMates = create<MatesState>((set, get) => ({
  playing: null,
  round: 0,
  records: loadRecords(),

  play(id) {
    set({ playing: id, round: get().round + 1 });
  },

  stop() {
    set({ playing: null });
  },

  won(id, moves, alone) {
    const records = withWin(get().records, id, moves, alone);
    set({ records });
    saveRecords(records);
  },
}));
