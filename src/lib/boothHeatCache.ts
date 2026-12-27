import { useCallback, useEffect, useMemo, useState } from 'react';
import type { CompactBooth } from '../types';
import { fetchCircleWorks } from './circleWorksCache';
import { getCachedWorkHeat, requestWorkHeats } from './workHeatCache';

/** Shared session-wide cache of peak CPP doujinshiHotCount per booth code (uppercase) */
const boothPeakHeatMap = new Map<string, number>();
const listeners = new Set<() => void>();
let notifyScheduled = false;
let baselineEpoch = 0;

function emitNow() {
  notifyScheduled = false;
  for (const fn of listeners) fn();
}

function scheduleNotify() {
  if (notifyScheduled) return;
  notifyScheduled = true;
  setTimeout(emitNow, 120);
}

export function getBoothHeatBaselineEpoch(): number {
  return baselineEpoch;
}

/**
 * Seed static CP33 baseline peak heat snapshot (from /data/booth-heat.json) on app boot.
 * Preserves any higher live values already recorded in this session, then bumps baselineEpoch
 * so currently mounted views snap once to the full baseline without reshuffling during scroll.
 */
export function seedBoothPeakHeats(byBooth: Record<string, number> | null | undefined) {
  if (!byBooth || typeof byBooth !== 'object') return;
  let changed = false;
  for (const [rawKey, rawVal] of Object.entries(byBooth)) {
    if (!rawKey || typeof rawVal !== 'number' || !Number.isFinite(rawVal) || rawVal < 0) continue;
    const key = rawKey.toUpperCase();
    const prev = boothPeakHeatMap.get(key);
    if (prev === undefined || rawVal > prev) {
      boothPeakHeatMap.set(key, rawVal);
      changed = true;
    }
  }
  baselineEpoch += 1;
  if (changed || listeners.size > 0) {
    emitNow();
  }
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
 * Background concurrency-bounded pre-warmer for booths missing from the static CP33 heat baseline.
 * Reuses circleWorksCache (max 6 concurrent) and micro-batched workHeatCache (up to 16 works,
 * matching BoothCoverTile so scrolling into view won't discover an uninspected hotter work).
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
        // If circle has 0 CP33 works and fell back to historical releases, record 0 CP33 heat
        // so old 2024/2025 books never outrank real CP33 booths.
        if (res.fallbackHistory) {
          recordBoothPeakHeat(booth.c, 0);
          continue;
        }
        const ids = res.works
          .map((w) => w.id)
          .filter((id) => id > 0)
          .slice(0, 16);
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

/** Pure stable sort helper (preserves source order on equal or unknown heat) */
export function sortItemsByHeat<T>(
  items: T[],
  getBoothCode: (item: T) => string,
  heatSnapshot: Record<string, number>
): T[] {
  return items.slice().sort((a, b) => {
    const ha = heatSnapshot[getBoothCode(a).toUpperCase()];
    const hb = heatSnapshot[getBoothCode(b).toUpperCase()];
    const aHas = typeof ha === 'number';
    const bHas = typeof hb === 'number';
    if (aHas && bHas && ha !== hb) return hb - ha;
    if (aHas !== bHas) return aHas ? -1 : 1;
    return 0;
  });
}

export function sortBoothsByHeat(
  booths: CompactBooth[],
  heatSnapshot: Record<string, number>
): CompactBooth[] {
  return sortItemsByHeat(booths, (b) => b.c, heatSnapshot);
}

/** Returns true iff sorting `sourceItems` with `liveSnapshot` would move at least one item vs `frozenItems` */
export function hasHeatRankOrderChanged<T>(
  frozenItems: T[],
  sourceItems: T[],
  getBoothCode: (item: T) => string,
  liveSnapshot: Record<string, number>
): boolean {
  if (sourceItems.length <= 1 || frozenItems.length !== sourceItems.length) return false;
  const liveOrdered = sortItemsByHeat(sourceItems, getBoothCode, liveSnapshot);
  for (let i = 0; i < frozenItems.length; i++) {
    if (getBoothCode(frozenItems[i]) !== getBoothCode(liveOrdered[i])) {
      return true;
    }
  }
  return false;
}

export interface StableHeatSortResult<T> {
  /** Sorted items frozen against mid-scroll live heat updates */
  items: T[];
  /** Latest live heat map for rendering flame counts without jumping card positions */
  liveHeat: Record<string, number>;
  /** True only when live heat updates would genuinely change the displayed rank order */
  hasPendingReorder: boolean;
  /** Number of items in `sourceItems` that currently have a resolved heat score in `liveHeat` */
  resolvedCount: number;
  /** Explicitly apply the latest live heat ranking on user click */
  applyLiveOrder: () => void;
}

/**
 * Keeps heat-sorted booth lists 100% stable while scrolling/browsing:
 * - Snaps immediately to the freshest heat snapshot whenever `resetKey`, `sortByHeat`,
 *   or the boot-time static baseline (`booth-heat.json`) updates.
 * - Freezes card positions during scrolling and background prefetch so items never jump
 *   out from under the user's cursor; exposes `hasPendingReorder` + `applyLiveOrder()`
 *   for an explicit one-tap re-sort pill when newer live heats change the order.
 */
export function useStableHeatSortedBooths<T>(
  sourceItems: T[],
  getBoothCode: (item: T) => string,
  sortByHeat: boolean,
  resetKey: string
): StableHeatSortResult<T> {
  const [liveHeat, setLiveHeat] = useState<Record<string, number>>(() => getBoothPeakHeatSnapshot());
  const [currentBaselineEpoch, setCurrentBaselineEpoch] = useState<number>(() =>
    getBoothHeatBaselineEpoch()
  );

  const snapKey = `${sortByHeat ? '1' : '0'}:${resetKey}`;
  const [frozen, setFrozen] = useState<{
    key: string;
    baselineEpoch: number;
    snapshot: Record<string, number>;
  }>(() => ({
    key: snapKey,
    baselineEpoch: getBoothHeatBaselineEpoch(),
    snapshot: getBoothPeakHeatSnapshot(),
  }));

  useEffect(() => {
    const sync = () => {
      setLiveHeat(getBoothPeakHeatSnapshot());
      setCurrentBaselineEpoch(getBoothHeatBaselineEpoch());
    };
    sync();
    return subscribeBoothHeat(sync);
  }, []);

  const needsResnap =
    frozen.key !== snapKey || frozen.baselineEpoch !== currentBaselineEpoch;
  const effectiveFrozenSnapshot = needsResnap ? liveHeat : frozen.snapshot;

  useEffect(() => {
    if (!needsResnap) return;
    setFrozen({
      key: snapKey,
      baselineEpoch: currentBaselineEpoch,
      snapshot: liveHeat,
    });
  }, [needsResnap, snapKey, currentBaselineEpoch, liveHeat]);

  const applyLiveOrder = useCallback(() => {
    const latest = getBoothPeakHeatSnapshot();
    const epoch = getBoothHeatBaselineEpoch();
    setLiveHeat(latest);
    setCurrentBaselineEpoch(epoch);
    setFrozen({
      key: snapKey,
      baselineEpoch: epoch,
      snapshot: latest,
    });
  }, [snapKey]);

  const items = useMemo(() => {
    if (!sortByHeat) return sourceItems;
    return sortItemsByHeat(sourceItems, getBoothCode, effectiveFrozenSnapshot);
  }, [sourceItems, sortByHeat, getBoothCode, effectiveFrozenSnapshot]);

  const hasPendingReorder = useMemo(() => {
    if (!sortByHeat || liveHeat === effectiveFrozenSnapshot) return false;
    return hasHeatRankOrderChanged(items, sourceItems, getBoothCode, liveHeat);
  }, [sortByHeat, items, sourceItems, getBoothCode, liveHeat, effectiveFrozenSnapshot]);

  const resolvedCount = useMemo(() => {
    if (!sortByHeat) return 0;
    let n = 0;
    for (const item of sourceItems) {
      if (typeof liveHeat[getBoothCode(item).toUpperCase()] === 'number') n += 1;
    }
    return n;
  }, [sortByHeat, sourceItems, getBoothCode, liveHeat]);

  return {
    items,
    liveHeat,
    hasPendingReorder,
    resolvedCount,
    applyLiveOrder,
  };
}
