/** Shared micro-batched cache for real CPP doujinshiHotCount values */

const BATCH_SIZE = 12;
const FLUSH_DELAY_MS = 55;
const MAX_CONCURRENT_BATCHES = 4;

const heatCache = new Map<number, number>();
const listeners = new Map<number, Set<(hot: number) => void>>();
const pendingIds = new Set<number>();
const inflightIds = new Set<number>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let activeBatches = 0;
const batchQueue: number[][] = [];

export function formatHeatCount(hot: number): string {
  if (!Number.isFinite(hot) || hot < 0) return '0';
  if (hot >= 10000) return `${(hot / 10000).toFixed(1).replace(/\.0$/, '')}w`;
  if (hot >= 1000) return `${(hot / 1000).toFixed(1).replace(/\.0$/, '')}k`;
  return String(Math.round(hot));
}

/** Sort works by CPP heat descending, then newest first (monotonic auto-increment doujinshiID DESC) */
export function compareWorksByHeatThenNewest(
  a: { id: number },
  b: { id: number },
  getHeat: (id: number) => number | undefined
): number {
  const ha = getHeat(a.id);
  const hb = getHeat(b.id);
  const aHas = typeof ha === 'number';
  const bHas = typeof hb === 'number';
  if (aHas && bHas && ha !== hb) return hb - ha;
  if (aHas !== bHas) return aHas ? -1 : 1;
  return b.id - a.id;
}

export function getCachedWorkHeat(id: number): number | undefined {
  if (!id || id <= 0) return undefined;
  return heatCache.get(id);
}

/** Seed cache from WorkDetailModal or other already-loaded detail responses */
export function setCachedWorkHeat(id: number, hot: number) {
  if (!id || id <= 0 || !Number.isFinite(hot)) return;
  heatCache.set(id, hot);
  const subs = listeners.get(id);
  if (subs) {
    for (const fn of subs) fn(hot);
    listeners.delete(id);
  }
}

function pumpBatches() {
  while (activeBatches < MAX_CONCURRENT_BATCHES && batchQueue.length > 0) {
    const chunk = batchQueue.shift();
    if (!chunk || chunk.length === 0) continue;
    activeBatches += 1;
    fetch(`/api/work-heat?ids=${chunk.join(',')}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        const heats = data?.ok && data.heats && typeof data.heats === 'object' ? data.heats : {};
        for (const id of chunk) {
          const val = heats[String(id)];
          if (typeof val === 'number' && Number.isFinite(val)) {
            setCachedWorkHeat(id, val);
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        for (const id of chunk) inflightIds.delete(id);
        activeBatches -= 1;
        pumpBatches();
      });
  }
}

function flushPending() {
  flushTimer = null;
  if (pendingIds.size === 0) return;
  const ids = Array.from(pendingIds);
  pendingIds.clear();
  for (let i = 0; i < ids.length; i += BATCH_SIZE) {
    const chunk = ids.slice(i, i + BATCH_SIZE);
    for (const id of chunk) inflightIds.add(id);
    batchQueue.push(chunk);
  }
  pumpBatches();
}

/** Request heat counts for a list of work IDs (batched & deduplicated); calls onUpdate as each resolves */
export function requestWorkHeats(
  ids: number[],
  onUpdate: (id: number, hot: number) => void
): () => void {
  const registered: Array<[number, (hot: number) => void]> = [];
  let needFlush = false;

  for (const rawId of ids) {
    const id = Number(rawId);
    if (!Number.isInteger(id) || id <= 0) continue;
    const cached = heatCache.get(id);
    if (cached !== undefined) {
      onUpdate(id, cached);
      continue;
    }
    let set = listeners.get(id);
    if (!set) {
      set = new Set();
      listeners.set(id, set);
    }
    const cb = (hot: number) => onUpdate(id, hot);
    set.add(cb);
    registered.push([id, cb]);

    if (!inflightIds.has(id) && !pendingIds.has(id)) {
      pendingIds.add(id);
      needFlush = true;
    }
  }

  if (needFlush && flushTimer === null) {
    flushTimer = setTimeout(flushPending, FLUSH_DELAY_MS);
  }

  return () => {
    for (const [id, cb] of registered) {
      const set = listeners.get(id);
      if (set) {
        set.delete(cb);
        if (set.size === 0) listeners.delete(id);
      }
    }
  };
}
