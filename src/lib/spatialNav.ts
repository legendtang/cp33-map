import type { CompactBooth, HallKey } from '../types';
import { HALLS } from './venue';

export type NavDirection = 'up' | 'down' | 'left' | 'right';

const DIR_VEC: Record<NavDirection, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

/**
 * Find the best spatial neighbor booth in `direction` from `current`.
 * Weights perpendicular deviation more heavily than forward distance so
 * up/down walks cleanly along a row (e.g. 78 -> 79 -> 80) and left/right
 * jumps cleanly across the aisle to the facing booth.
 */
export function findDirectionalBooth(
  current: CompactBooth,
  candidates: CompactBooth[],
  direction: NavDirection
): CompactBooth | null {
  const { dx: vx, dy: vy } = DIR_VEC[direction];
  const cx = current.x + current.w / 2;
  const cy = current.y + current.ht / 2;

  let bestTight: CompactBooth | null = null;
  let bestTightScore = Infinity;

  let bestWide: CompactBooth | null = null;
  let bestWideScore = Infinity;

  for (const b of candidates) {
    if (b.c === current.c) continue;
    const bx = b.x + b.w / 2;
    const by = b.y + b.ht / 2;
    const rx = bx - cx;
    const ry = by - cy;

    // Projection along desired direction
    const along = rx * vx + ry * vy;
    if (along <= 2) continue;

    // Perpendicular distance to desired ray
    const perp = Math.abs(rx * -vy + ry * vx);

    // Tight cone (roughly same column/row, <= ~35 deg)
    if (perp <= along * 0.72 + 12) {
      const score = along + perp * 2.6;
      if (score < bestTightScore) {
        bestTightScore = score;
        bestTight = b;
      }
    }

    // Wide fallback cone (< 72 deg) when reaching end of an aisle
    if (perp <= along * 3.0 + 30) {
      const score = along + perp * 3.2;
      if (score < bestWideScore) {
        bestWideScore = score;
        bestWide = b;
      }
    }
  }

  return bestTight || bestWide;
}

/** Pick the booth closest to a world-space point (e.g. viewport center) when nothing is selected yet */
export function findNearestBoothToPoint(
  candidates: CompactBooth[],
  wx: number,
  wy: number
): CompactBooth | null {
  let best: CompactBooth | null = null;
  let bestD = Infinity;
  for (const b of candidates) {
    const d = Math.hypot(b.x + b.w / 2 - wx, b.y + b.ht / 2 - wy);
    if (d < bestD) {
      bestD = d;
      best = b;
    }
  }
  return best;
}

/** Find the best spatial neighbor hall petal on the four-leaf clover overview map */
export function findDirectionalHall(currentHall: HallKey, direction: NavDirection): HallKey {
  const cur = HALLS.find((h) => h.key === currentHall);
  if (!cur) return HALLS[0].key;
  const { dx: vx, dy: vy } = DIR_VEC[direction];

  let best: HallKey = currentHall;
  let bestScore = Infinity;

  for (const h of HALLS) {
    if (h.key === currentHall) continue;
    const rx = h.center.x - cur.center.x;
    const ry = h.center.y - cur.center.y;
    const along = rx * vx + ry * vy;
    if (along <= 150) continue;
    const perp = Math.abs(rx * -vy + ry * vx);
    const score = along + perp * 1.4;
    if (score < bestScore) {
      bestScore = score;
      best = h.key;
    }
  }
  return best;
}
