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

// Authoritative in-memory state + in-tab listeners (safe even when localStorage throws in private mode)
let boothSortMemory = readStoredBool(STORAGE_KEYS.boothSortByHeat, false);
const boothSortListeners = new Set<(val: boolean) => void>();

export function useBoothSortByHeat(): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const [sortByHeat, setState] = useState<boolean>(() => boothSortMemory);

  useEffect(() => {
    const onLocal = (val: boolean) => setState(val);
    boothSortListeners.add(onLocal);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.boothSortByHeat) {
        boothSortMemory = readStoredBool(STORAGE_KEYS.boothSortByHeat, false);
        setState(boothSortMemory);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      boothSortListeners.delete(onLocal);
      window.removeEventListener('storage', onStorage);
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

let workSortMemory = readStoredBool(STORAGE_KEYS.workSortByHeat, true);
const workSortListeners = new Set<(val: boolean) => void>();

export function useWorkSortByHeat(): [boolean, (next: boolean | ((prev: boolean) => boolean)) => void] {
  const [sortByHeat, setState] = useState<boolean>(() => workSortMemory);

  useEffect(() => {
    const onLocal = (val: boolean) => setState(val);
    workSortListeners.add(onLocal);
    const onStorage = (e: StorageEvent) => {
      if (e.key === STORAGE_KEYS.workSortByHeat) {
        workSortMemory = readStoredBool(STORAGE_KEYS.workSortByHeat, true);
        setState(workSortMemory);
      }
    };
    window.addEventListener('storage', onStorage);
    return () => {
      workSortListeners.delete(onLocal);
      window.removeEventListener('storage', onStorage);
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

let liveOrderMemory: 0 | 1 = readStoredLiveOrder(0);

export function useLiveSearchOrderBy(): [0 | 1, (next: 0 | 1) => void] {
  const [orderBy, setState] = useState<0 | 1>(() => liveOrderMemory);

  const setOrderBy = useCallback((next: 0 | 1) => {
    liveOrderMemory = next;
    writeStoredValue(STORAGE_KEYS.liveSearchOrderBy, String(next));
    setState(next);
  }, []);

  return [orderBy, setOrderBy];
}

let comicSortMemory: ComicSortKey = readStoredComicSort('hot');

export function useComicSortBy(): [ComicSortKey, (next: ComicSortKey) => void] {
  const [sortBy, setState] = useState<ComicSortKey>(() => comicSortMemory);

  const setSortBy = useCallback((next: ComicSortKey) => {
    comicSortMemory = next;
    writeStoredValue(STORAGE_KEYS.comicSortBy, next);
    setState(next);
  }, []);

  return [sortBy, setSortBy];
}

function readStoredIpDirSort(fallback: IpDirSortKey): IpDirSortKey {
  try {
    const v = localStorage.getItem(STORAGE_KEYS.ipDirSortBy);
    if (v === 'count' || v === 'name') return v;
  } catch {}
  return fallback;
}

let ipDirSortMemory: IpDirSortKey = readStoredIpDirSort('count');

export function useIpDirSortBy(): [IpDirSortKey, (next: IpDirSortKey | ((prev: IpDirSortKey) => IpDirSortKey)) => void] {
  const [sortBy, setState] = useState<IpDirSortKey>(() => ipDirSortMemory);

  const setSortBy = useCallback((next: IpDirSortKey | ((prev: IpDirSortKey) => IpDirSortKey)) => {
    const resolved = typeof next === 'function' ? next(ipDirSortMemory) : next;
    ipDirSortMemory = resolved;
    writeStoredValue(STORAGE_KEYS.ipDirSortBy, resolved);
    setState(resolved);
  }, []);

  return [sortBy, setSortBy];
}
