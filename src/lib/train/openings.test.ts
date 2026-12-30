import { describe, expect, it } from 'vitest';
import { drillsByOpening, openingKey } from './openings';
import { addDays } from './schedule';
import type { TrainItem } from './types';

const NOW = Date.UTC(2026, 0, 10, 12);
const item = (id: string, side: 'w' | 'b', family: string | null, dueIn: number, p: Partial<TrainItem> = {}) =>
  ({
    id,
    kind: 'opening',
    side,
    createdAt: 0,
    meta: { family, eco: 'B20' },
    srs: { box: 1, due: addDays(NOW, dueIn), seen: 1, correct: 1 },
    ...p,
  }) as TrainItem;

describe('drills by opening', () => {
  it('groups by colour and family, due ones first, and leaves puzzles out', () => {
    const map = drillsByOpening(
      [
        item('later', 'w', 'Sicilian Defense', 7),
        item('soon', 'w', 'Sicilian Defense', 3),
        item('due', 'w', 'Sicilian Defense', 0),
        item('black', 'b', 'Sicilian Defense', 0),
        item('unnamed', 'w', null, 0),
        item('puzzle', 'w', 'Sicilian Defense', 0, { kind: 'puzzle' }),
      ],
      NOW,
    );
    expect(map.get(openingKey('w', 'Sicilian Defense'))).toEqual(['due', 'soon', 'later']);
    expect(map.get(openingKey('b', 'Sicilian Defense'))).toEqual(['black']);
    expect(map.get(openingKey('w', 'B20'))).toEqual(['unnamed']);
  });

  it('caps an opening at one session', () => {
    const many = Array.from({ length: 14 }, (_, i) => item(`i${i}`, 'w', 'Italian Game', 0));
    expect(drillsByOpening(many, NOW).get(openingKey('w', 'Italian Game'))).toHaveLength(10);
  });
});
