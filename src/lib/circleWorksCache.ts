import type { LiveWork } from '../types';

export interface CircleWorksResult {
  total: number;
  works: LiveWork[];
  loadedPages: number;
  pageCount: number;
  error?: string;
}

const MAX_CONCURRENT = 6;
const PAGE_SIZE = 30;

const cache = new Map<string, CircleWorksResult>();
const inflight = new Map<string, Promise<CircleWorksResult>>();
const queue: Array<() => void> = [];
let activeCount = 0;

function pumpQueue() {
  while (activeCount < MAX_CONCURRENT && queue.length > 0) {
    const run = queue.shift();
    if (run) run();
  }
}

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const start = () => {
      activeCount += 1;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeCount -= 1;
          pumpQueue();
        });
    };
    if (activeCount < MAX_CONCURRENT) {
      start();
    } else {
      queue.push(start);
    }
  });
}

function parseWorksResponse(data: any): { list: LiveWork[]; total: number; pageCount: number } | null {
  if (data?.ok) {
    const list: LiveWork[] = Array.isArray(data.works) ? data.works : [];
    const total = Number(data.total || list.length);
    const pageCount = Math.max(1, Number(data.pageCount || Math.ceil(total / PAGE_SIZE) || 1));
    return { list, total, pageCount };
  }
  if (data?.result?.rows) {
    const rows = data.result.rows;
    const list: LiveWork[] = rows.map((r: any) => ({
      id: r.doujinshiID ?? 0,
      name: String(r.name || '').trim(),
      type: String(r.typeName || '').trim(),
      theme: String(r.themeAlias || '').trim(),
      tags: String(r.tag || '')
        .split('|')
        .map((t: string) => t.trim())
        .filter(Boolean),
      intro: String(r.intro || '').trim().slice(0, 220),
      cover: r.coverPicUrl || '',
      saleStatus: r.saleStatus ?? null,
      authors: Array.isArray(r.authorList)
        ? r.authorList.map((a: any) => String(a?.name || '').trim()).filter(Boolean)
        : [],
      cppUrl: r.doujinshiID ? `https://www.allcpp.cn/d/${r.doujinshiID}.do` : '',
    }));
    const total = Number(data.result.total || list.length);
    const pageCount = Math.max(1, Number(data.result.pageCount || Math.ceil(total / PAGE_SIZE) || 1));
    return { list, total, pageCount };
  }
  return null;
}

export function getCachedCircleWorks(circleId: string): CircleWorksResult | undefined {
  if (!circleId) return undefined;
  return cache.get(circleId);
}

/** Shared, deduplicated, concurrency-limited fetcher for page 1 of CPP circle works */
export function fetchCircleWorks(circleId: string): Promise<CircleWorksResult> {
  const cleanId = (circleId || '').trim();
  if (!cleanId) {
    return Promise.resolve({ total: 0, works: [], loadedPages: 1, pageCount: 1 });
  }
  const hit = cache.get(cleanId);
  if (hit) {
    return Promise.resolve(hit);
  }
  const existing = inflight.get(cleanId);
  if (existing) {
    return existing;
  }

  const promise = enqueue(async (): Promise<CircleWorksResult> => {
    try {
      const resp = await fetch(
        `/api/circle-works?circleId=${encodeURIComponent(cleanId)}&page=1&pageSize=${PAGE_SIZE}`
      );
      const data = await resp.json();
      const parsed = parseWorksResponse(data);
      if (parsed) {
        const result: CircleWorksResult = {
          total: parsed.total,
          works: parsed.list,
          loadedPages: 1,
          pageCount: parsed.pageCount,
        };
        cache.set(cleanId, result);
        return result;
      }
      return {
        total: 0,
        works: [],
        loadedPages: 0,
        pageCount: 1,
        error: data?.error || 'CPP 公开接口暂未返回刊物数据',
      };
    } catch (err: any) {
      return {
        total: 0,
        works: [],
        loadedPages: 0,
        pageCount: 1,
        error: err?.message || '拉取摊主刊物失败',
      };
    } finally {
      inflight.delete(cleanId);
    }
  });

  inflight.set(cleanId, promise);
  return promise;
}

/** Load next page of works for prolific circles (>30 works) and merge into shared cache */
export async function fetchMoreCircleWorks(circleId: string): Promise<CircleWorksResult> {
  const cleanId = (circleId || '').trim();
  const current = cache.get(cleanId);
  if (!cleanId || !current) {
    return fetchCircleWorks(cleanId);
  }
  const nextPage = current.loadedPages + 1;
  if (nextPage > current.pageCount || current.works.length >= current.total) {
    return current;
  }

  const key = `${cleanId}:p${nextPage}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = enqueue(async (): Promise<CircleWorksResult> => {
    try {
      const resp = await fetch(
        `/api/circle-works?circleId=${encodeURIComponent(cleanId)}&page=${nextPage}&pageSize=${PAGE_SIZE}`
      );
      const data = await resp.json();
      const parsed = parseWorksResponse(data);
      if (parsed) {
        const seen = new Set(current.works.map((w) => w.id || w.name));
        const merged = current.works.slice();
        for (const w of parsed.list) {
          const k = w.id || w.name;
          if (!seen.has(k)) {
            seen.add(k);
            merged.push(w);
          }
        }
        const updated: CircleWorksResult = {
          total: Math.max(current.total, parsed.total, merged.length),
          works: merged,
          loadedPages: nextPage,
          pageCount: Math.max(current.pageCount, parsed.pageCount),
        };
        cache.set(cleanId, updated);
        return updated;
      }
      return current;
    } catch {
      return current;
    } finally {
      inflight.delete(key);
    }
  });

  inflight.set(key, promise);
  return promise;
}
