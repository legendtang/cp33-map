import type { CompactBooth } from '../types';
import { fetchCircleWorks } from './circleWorksCache';
import { getCachedWorkHeat, requestWorkHeats } from './workHeatCache';

/** Shared session-wide cache of peak CPP doujinshiHotCount per booth code (uppercase) */
const boothPeakHeatMap = new Map<string, number>();
const listeners = new Set<() => void>();
let notifyScheduled = false;

function scheduleNotify() {
  if (notifyScheduled) return;
  notifyScheduled = true;
  setTimeout(() => {
    notifyScheduled = false;
    for (const fn of listeners) fn();
  }, 120);
}

export function getCachedBoothPeakHeat(boothCode: string): number | undefined {
  if (!boothCode) return undefined;
  return boothPeakHeatMap.get(boothCode.toUpperCase());
}

export function getBoothPeakHeatSnapshot(): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of boothPeakHeatMap.entries()) {
    out[k] = v;
  }
  return out;
}

export function recordBoothPeakHeat(boothCode: string, peakHeat: number) {
  if (!boothCode || !Number.isFinite(peakHeat) || peakHeat < 0) return;
  const key = boothCode.toUpperCase();
  const prev = boothPeakHeatMap.get(key);
  if (prev !== undefined && prev >= peakHeat) return;
  boothPeakHeatMap.set(key, peakHeat);
  scheduleNotify();
}

export function subscribeBoothHeat(cb: () => void): () => void {
  listeners.add(cb);
  return () => {
    listeners.delete(cb);
  };
}

/**
 * Background concurrency-bounded pre-warmer for booth heat sorting.
 * Reuses the existing circleWorksCache (max 6 concurrent) and micro-batched workHeatCache
 * so toggling "按热度" sorts up to `maxBooths` booths without spamming the API.
 */
export function prefetchBoothHeats(
  booths: CompactBooth[],
  maxBooths = 600
): () => void {
  let cancelled = false;
  const cleanups: Array<() => void> = [];

  const targets = booths
    .filter((b) => b.cid && getCachedBoothPeakHeat(b.c) === undefined)
    .slice(0, maxBooths);

  let cursor = 0;
  const CONCURRENCY = 4;

  const worker = async () => {
    while (!cancelled && cursor < targets.length) {
      const booth = targets[cursor++];
      if (!booth || !booth.cid) continue;
      if (getCachedBoothPeakHeat(booth.c) !== undefined) continue;
      try {
        const res = await fetchCircleWorks(booth.cid, 'cp33');
        if (cancelled) return;
        // Never cache transient fetch failures as 0 heat; allow later retry
        if (res.error) continue;
        const ids = res.works
          .map((w) => w.id)
          .filter((id) => id > 0)
          .slice(0, 6);
        if (ids.length === 0) {
          recordBoothPeakHeat(booth.c, 0);
          continue;
        }
        let peak = 0;
        let resolvedAny = false;
        for (const id of ids) {
          const cached = getCachedWorkHeat(id);
          if (typeof cached === 'number') {
            resolvedAny = true;
            if (cached > peak) peak = cached;
          }
        }
        if (resolvedAny) {
          recordBoothPeakHeat(booth.c, peak);
        }
        const cancelHeat = requestWorkHeats(ids, (_id, hot) => {
          if (cancelled) return;
          if (hot > peak) peak = hot;
          recordBoothPeakHeat(booth.c, peak);
        });
        cleanups.push(cancelHeat);
      } catch {
        // Ignore transient network errors during background heat prefetch
      }
    }
  };

  for (let i = 0; i < Math.min(CONCURRENCY, targets.length); i++) {
    void worker();
  }

  return () => {
    cancelled = true;
    for (const fn of cleanups) fn();
  };
}

export function sortBoothsByHeat(
  booths: CompactBooth[],
  heatSnapshot: Record<string, number>
): CompactBooth[] {
  return booths.slice().sort((a, b) => {
    const ha = heatSnapshot[a.c.toUpperCase()];
    const hb = heatSnapshot[b.c.toUpperCase()];
    const aHas = typeof ha === 'number';
    const bHas = typeof hb === 'number';
    if (aHas && bHas && ha !== hb) return hb - ha;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return 0;
  });
}
