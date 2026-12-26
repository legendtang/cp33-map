import type { Cp33SampleWork, LiveWork } from '../types';
import { resolveAllcppImageUrl } from './imageUrl';

export type WorksScope = 'cp33' | 'all';

export interface CircleWorksResult {
  total: number;
  works: LiveWork[];
  loadedPages: number;
  pageCount: number;
  scope: WorksScope;
  fallbackHistory?: boolean;
  authEnriched?: boolean;
  note?: string;
  error?: string;
}

const MAX_CONCURRENT = 6;
const PAGE_SIZE = 30;

const cache = new Map<string, CircleWorksResult>();
const inflight = new Map<string, Promise<CircleWorksResult>>();
const queue: Array<() => void> = [];
let activeCount = 0;

function cacheKey(circleId: string, scope: WorksScope): string {
  return `${circleId}:${scope}`;
}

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

function parseWorksResponse(
  data: any,
  requestedScope: WorksScope
): {
  list: LiveWork[];
  total: number;
  pageCount: number;
  scope: WorksScope;
  fallbackHistory: boolean;
  authEnriched: boolean;
  note?: string;
} | null {
  if (data?.ok) {
    const list: LiveWork[] = Array.isArray(data.works) ? data.works : [];
    const total = Number(data.total || list.length);
    const pageCount = Math.max(1, Number(data.pageCount || Math.ceil(total / PAGE_SIZE) || 1));
    const scope: WorksScope = data.scope === 'all' ? 'all' : requestedScope;
    return {
      list,
      total,
      pageCount,
      scope,
      fallbackHistory: Boolean(data.fallbackHistory),
      authEnriched: Boolean(data.authEnriched),
      note: typeof data.note === 'string' ? data.note : undefined,
    };
  }
  if (data?.result?.rows) {
    const rows = data.result.rows;
    const confirmed = requestedScope === 'cp33';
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
      confirmedCp33: confirmed,
      source: confirmed ? 'event' : 'history',
    }));
    const total = Number(data.result.total || list.length);
    const pageCount = Math.max(1, Number(data.result.pageCount || Math.ceil(total / PAGE_SIZE) || 1));
    return {
      list,
      total,
      pageCount,
      scope: requestedScope,
      fallbackHistory: false,
      authEnriched: false,
    };
  }
  return null;
}

/** Merge official CP33 comic sample works (previews, wannaBuy) into a booth's LiveWork list */
export function mergeSampleWorksIntoList(
  works: LiveWork[],
  samples?: Cp33SampleWork[]
): LiveWork[] {
  if (!samples || samples.length === 0) return works;
  const byId = new Map<number, LiveWork>();
  const out = works.map((w) => {
    const copy = { ...w };
    if (copy.id > 0) byId.set(copy.id, copy);
    return copy;
  });

  for (const s of samples) {
    const resolvedCover = resolveAllcppImageUrl(s.cover);
    const resolvedPreviews = (s.previews || []).map((p) => resolveAllcppImageUrl(p)).filter(Boolean);
    const existing = byId.get(s.id);
    if (existing) {
      existing.confirmedCp33 = true;
      if (s.worksId && !existing.worksId) existing.worksId = s.worksId;
      if (!existing.cover && resolvedCover) existing.cover = resolvedCover;
      if (resolvedPreviews.length > 0) {
        const mergedPics = Array.from(new Set([...(existing.samplePics || []), ...resolvedPreviews]));
        existing.samplePics = mergedPics;
      }
      if (!existing.intro && s.desc) existing.intro = s.desc;
    } else {
      const created: LiveWork = {
        id: s.id,
        worksId: s.worksId,
        name: s.title,
        type: 'CP33原创漫画抢先看',
        theme: s.inter || '',
        tags: s.tags,
        intro: s.desc,
        cover: resolvedCover || resolvedPreviews[0] || '',
        saleStatus: 3,
        authors: s.author ? [s.author] : [],
        cppUrl: `https://www.allcpp.cn/d/${s.id}.do`,
        confirmedCp33: true,
        source: 'sample',
        samplePics: resolvedPreviews,
      };
      out.unshift(created);
      byId.set(s.id, created);
    }
  }
  return out;
}

export function getCachedCircleWorks(
  circleId: string,
  scope: WorksScope = 'cp33'
): CircleWorksResult | undefined {
  if (!circleId) return undefined;
  return cache.get(cacheKey(circleId, scope));
}

/** Shared, deduplicated, concurrency-limited fetcher for page 1 of CPP circle works */
export function fetchCircleWorks(
  circleId: string,
  scope: WorksScope = 'cp33'
): Promise<CircleWorksResult> {
  const cleanId = (circleId || '').trim();
  if (!cleanId) {
    return Promise.resolve({ total: 0, works: [], loadedPages: 1, pageCount: 1, scope });
  }
  const ck = cacheKey(cleanId, scope);
  const hit = cache.get(ck);
  if (hit) {
    return Promise.resolve(hit);
  }
  const existing = inflight.get(ck);
  if (existing) {
    return existing;
  }

  const promise = enqueue(async (): Promise<CircleWorksResult> => {
    try {
      const resp = await fetch(
        `/api/circle-works?circleId=${encodeURIComponent(cleanId)}&scope=${scope}&page=1&pageSize=${PAGE_SIZE}`
      );
      const data = await resp.json();
      const parsed = parseWorksResponse(data, scope);
      if (parsed) {
        const result: CircleWorksResult = {
          total: parsed.total,
          works: parsed.list,
          loadedPages: 1,
          pageCount: parsed.pageCount,
          scope: parsed.scope,
          fallbackHistory: parsed.fallbackHistory,
          authEnriched: parsed.authEnriched,
          note: parsed.note,
        };
        cache.set(ck, result);
        if (parsed.fallbackHistory && scope === 'cp33') {
          cache.set(cacheKey(cleanId, 'all'), result);
        }
        return result;
      }
      return {
        total: 0,
        works: [],
        loadedPages: 0,
        pageCount: 1,
        scope,
        error: data?.error || 'CPP 公开接口暂未返回刊物数据',
      };
    } catch (err: any) {
      return {
        total: 0,
        works: [],
        loadedPages: 0,
        pageCount: 1,
        scope,
        error: err?.message || '拉取摊主刊物失败',
      };
    } finally {
      inflight.delete(ck);
    }
  });

  inflight.set(ck, promise);
  return promise;
}

/** Load next page of works for prolific circles (>30 works) and merge into shared cache */
export async function fetchMoreCircleWorks(
  circleId: string,
  scope: WorksScope = 'cp33'
): Promise<CircleWorksResult> {
  const cleanId = (circleId || '').trim();
  const ck = cacheKey(cleanId, scope);
  const current = cache.get(ck);
  if (!cleanId || !current) {
    return fetchCircleWorks(cleanId, scope);
  }
  const nextPage = current.loadedPages + 1;
  if (nextPage > current.pageCount || current.works.length >= current.total) {
    return current;
  }

  const reqScope = current.scope || scope;
  const key = `${ck}:p${nextPage}`;
  const existing = inflight.get(key);
  if (existing) return existing;

  const promise = enqueue(async (): Promise<CircleWorksResult> => {
    try {
      const resp = await fetch(
        `/api/circle-works?circleId=${encodeURIComponent(cleanId)}&scope=${reqScope}&page=${nextPage}&pageSize=${PAGE_SIZE}`
      );
      const data = await resp.json();
      const parsed = parseWorksResponse(data, reqScope);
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
          ...current,
          total: Math.max(current.total, parsed.total, merged.length),
          works: merged,
          loadedPages: nextPage,
          pageCount: Math.max(current.pageCount, parsed.pageCount),
        };
        cache.set(ck, updated);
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
