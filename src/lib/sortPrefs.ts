import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEYS = {
  boothSortByHeat: 'cp33_booth_sort_by_heat_v1',
  workSortByHeat: 'cp33_work_sort_by_heat_v1',
  liveSearchOrderBy: 'cp33_live_search_order_v1',
  comicSortBy: 'cp33_comic_sort_v1',
  ipDirSortBy: 'cp33_ip_dir_sort_v1',
} as const;

export type ComicSortKey = 'hot' | 'latest' | 'booth' | 'pages';
export type IpDirSortKey = 'count' | 'name';

function readStoredBool(key: string, fallback: boolean): boolean {
  try {
    const v = localStorage.getItem(key);
    if (v === '1' || v === 'true') return true;
    if (v === '0' || v === 'false') return false;
  } catch {
    // Ignore storage unavailable (private mode / SSR)
  }
  return fallback;
}

function writeStoredValue(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / private mode errors
  }
}

function readStoredLiveOrder(fallback: 0 | 1): 0 | 1 {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.liveSearchOrderBy);
    if (v === '1') return 1;
    if (v === '0') return 0;
  } catch {}
  return fallback;
}

function readStoredComicSort(fallback: ComicSortKey): ComicSortKey {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.comicSortBy);
    if (v === 'hot' || v === 'latest' || v === 'booth' || v === 'pages') return v;
  } catch {}
  return fallback;
}

function readStoredIpDirSort(fallback: IpDirSortKey): IpDirSortKey {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.ipDirSortBy);
    if (v === 'count' || v === 'name') return v;
  } catch {}
  return fallback;
}

// Authoritative in-memory state + in-tab listeners (safe even when localStorage throws in private mode)
let boothSortMemory = readStoredBool(STORAGE_KEYS.boothSortByHeat, false);
const boothSortListeners = new Set<(val: boolean) => void>();

let workSortMemory = readStoredBool(STORAGE_KEYS.workSortByHeat, true);
const workSortListeners = new Set<(val: boolean) => void>();

let liveOrderMemory: 0 | 1 = readStoredLiveOrder(0);
const liveOrderListeners = new Set<(val: 0 | 1) => void>();

let comicSortMemory: ComicSortKey = readStoredComicSort('hot');
const comicSortListeners = new Set<(val: ComicSortKey) => void>();

let ipDirSortMemory: IpDirSortKey = readStoredIpDirSort('count');
const ipDirSortListeners = new Set<(val: IpDirSortKey) => void>();

// Single global cross-tab storage listener stays alive even when modals/sheets are unmounted
if (typeof window !== 'undefined') {
  window.addEventListener('storage', (e: StorageEvent) => {
    if (e.key === null || e.key === STORAGE_KEYS.boothSortByHeat) {
      boothSortMemory = readStoredBool(STORAGE_KEYS.boothSortByHeat, false);
      for (const fn of boothSortListeners) fn(boothSortMemory);
    }
    if (e.key === null || e.key === STORAGE_KEYS.workSortByHeat) {
      workSortMemory = readStoredBool(STORAGE_KEYS.workSortByHeat, true);
      for (const fn of workSortListeners) fn(workSortMemory);
    }
    if (e.key === null || e.key === STORAGE_KEYS.liveSearchOrderBy) {
      liveOrderMemory = readStoredLiveOrder(0);
      for (const fn of liveOrderListeners) fn(liveOrderMemory);
    }
    if (e.key === null || e.key === STORAGE_KEYS.comicSortBy) {
      comicSortMemory = readStoredComicSort('hot');
      for (const fn of comicSortListeners) fn(comicSortMemory);
    }
    if (e.key === null || e.key === STORAGE_KEYS.ipDirSortBy) {
      ipDirSortMemory = readStoredIpDirSort('count');
      for (const fn of ipDirSortListeners) fn(ipDirSortMemory);
    }
  });
}

export function useBoothSortByHeat(): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const [sortByHeat, setState] = useState<boolean>(() => {
    boothSortMemory = readStoredBool(STORAGE_KEYS.boothSortByHeat, boothSortMemory);
    return boothSortMemory;
  });

  useEffect(() => {
    const onLocal = (val: boolean) => setState(val);
    boothSortListeners.add(onLocal);
    return () => {
      boothSortListeners.delete(onLocal);
    };
  }, []);

  const setSortByHeat = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(boothSortMemory) : next;
    boothSortMemory = resolved;
    writeStoredValue(STORAGE_KEYS.boothSortByHeat, resolved ? '1' : '0');
    for (const fn of boothSortListeners) fn(resolved);
  }, []);

  return [sortByHeat, setSortByHeat];
}

export function useWorkSortByHeat(): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const [sortByHeat, setState] = useState<boolean>(() => {
    workSortMemory = readStoredBool(STORAGE_KEYS.workSortByHeat, workSortMemory);
    return workSortMemory;
  });

  useEffect(() => {
    const onLocal = (val: boolean) => setState(val);
    workSortListeners.add(onLocal);
    return () => {
      workSortListeners.delete(onLocal);
    };
  }, []);

  const setSortByHeat = useCallback((next: boolean | ((prev: boolean) => boolean)) => {
    const resolved = typeof next === 'function' ? next(workSortMemory) : next;
    workSortMemory = resolved;
    writeStoredValue(STORAGE_KEYS.workSortByHeat, resolved ? '1' : '0');
    for (const fn of workSortListeners) fn(resolved);
  }, []);

  return [sortByHeat, setSortByHeat];
}

export function useLiveSearchOrderBy(): [0 | 1, (next: 0 | 1) => void] {
  const [orderBy, setState] = useState<0 | 1>(() => {
    liveOrderMemory = readStoredLiveOrder(liveOrderMemory);
    return liveOrderMemory;
  });

  useEffect(() => {
    const onLocal = (val: 0 | 1) => setState(val);
    liveOrderListeners.add(onLocal);
    return () => {
      liveOrderListeners.delete(onLocal);
    };
  }, []);

  const setOrderBy = useCallback((next: 0 | 1) => {
    liveOrderMemory = next;
    writeStoredValue(STORAGE_KEYS.liveSearchOrderBy, String(next));
    for (const fn of liveOrderListeners) fn(next);
  }, []);

  return [orderBy, setOrderBy];
}

export function useComicSortBy(): [ComicSortKey, (next: ComicSortKey) => void] {
  const [sortBy, setState] = useState<ComicSortKey>(() => {
    comicSortMemory = readStoredComicSort(comicSortMemory);
    return comicSortMemory;
  });

  useEffect(() => {
    const onLocal = (val: ComicSortKey) => setState(val);
    comicSortListeners.add(onLocal);
    return () => {
      comicSortListeners.delete(onLocal);
    };
  }, []);

  const setSortBy = useCallback((next: ComicSortKey) => {
    comicSortMemory = next;
    writeStoredValue(STORAGE_KEYS.comicSortBy, next);
    for (const fn of comicSortListeners) fn(next);
  }, []);

  return [sortBy, setSortBy];
}

export function useIpDirSortBy(): [
  IpDirSortKey,
  (next: IpDirSortKey | ((prev: IpDirSortKey) => IpDirSortKey)) => void,
] {
  const [sortBy, setState] = useState<IpDirSortKey>(() => {
    ipDirSortMemory = readStoredIpDirSort(ipDirSortMemory);
    return ipDirSortMemory;
  });

  useEffect(() => {
    const onLocal = (val: IpDirSortKey) => setState(val);
    ipDirSortListeners.add(onLocal);
    return () => {
      ipDirSortListeners.delete(onLocal);
    };
  }, []);

  const setSortBy = useCallback((next: IpDirSortKey | ((prev: IpDirSortKey) => IpDirSortKey)) => {
    const resolved = typeof next === 'function' ? next(ipDirSortMemory) : next;
    ipDirSortMemory = resolved;
    writeStoredValue(STORAGE_KEYS.ipDirSortBy, resolved);
    for (const fn of ipDirSortListeners) fn(resolved);
  }, []);

  return [sortBy, setSortBy];
}
