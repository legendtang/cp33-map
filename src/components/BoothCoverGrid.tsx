import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookOpen,
  Check,
  Flame,
  ImageOff,
  LayoutGrid,
  Loader2,
  Plus,
  RefreshCw,
  X,
} from 'lucide-react';
import type {
  BoothPromosData,
  CommercialExtraData,
  CompactBooth,
  Cp33SamplesData,
  LiveWork,
  SectionInfo,
} from '../types';
import {
  fetchCircleWorks,
  getCachedCircleWorks,
  mergeSampleWorksIntoList,
  type CircleWorksResult,
} from '../lib/circleWorksCache';
import {
  compareWorksByHeatThenNewest,
  formatHeatCount,
  getCachedWorkHeat,
  requestWorkHeats,
} from '../lib/workHeatCache';
import { getWorkFreshnessBadge, isCp33RecentWork } from '../lib/workFreshness';
import {
  getCachedBoothPeakHeat,
  prefetchBoothHeats,
  recordBoothPeakHeat,
  useStableHeatSortedBooths,
} from '../lib/boothHeatCache';
import { useBoothSortByHeat } from '../lib/sortPrefs';
import { HALL_BY_KEY } from '../lib/venue';
import { optimizeCoverThumb } from '../lib/imageUrl';
import { InfiniteScrollSentinel } from './InfiniteScrollSentinel';

interface BoothCoverTileProps {
  booth: CompactBooth;
  section?: SectionInfo;
  commercialExtra?: CommercialExtraData | null;
  cp33Samples?: Cp33SamplesData | null;
  boothPromos?: BoothPromosData | null;
  inRoute: boolean;
  boothHeat?: number;
  compact?: boolean;
  recentOnly?: boolean;
  globalCycleEpoch?: number;
  onOpenBooth: (booth: CompactBooth) => void;
  onOpenWorkPreview?: (booth: CompactBooth, works: LiveWork[], index: number) => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onHeatResolved?: (boothCode: string, peakHeat: number) => void;
}

const BoothCoverTile: React.FC<BoothCoverTileProps> = React.memo(
  ({
    booth,
    section,
    commercialExtra,
    cp33Samples,
    boothPromos,
    inRoute,
    boothHeat,
    compact = false,
    recentOnly = true,
    globalCycleEpoch = 0,
    onOpenBooth,
    onOpenWorkPreview,
    onToggleRoute,
    onHeatResolved,
  }) => {
    const tileRef = useRef<HTMLDivElement>(null);
    const swipeRef = useRef<{ x: number; y: number; swiped: boolean }>({ x: 0, y: 0, swiped: false });
    const [visible, setVisible] = useState(false);
    const [failedCovers, setFailedCovers] = useState<Set<number>>(() => new Set());
    const [localPageOffset, setLocalPageOffset] = useState(0);
    const [heatMap, setHeatMap] = useState<Record<number, number>>({});
    const activeScope = recentOnly ? 'cp33' : 'all';
    const [result, setResult] = useState<CircleWorksResult | undefined>(() =>
      getCachedCircleWorks(booth.cid, activeScope)
    );
    const [loading, setLoading] = useState(false);

    // Sync cached state if booth.cid or scope changes
    useEffect(() => {
      setFailedCovers(new Set());
      setLocalPageOffset(0);
      setHeatMap({});
      const cached = getCachedCircleWorks(booth.cid, activeScope);
      setResult(cached);
      setLoading(false);
    }, [booth.cid, activeScope]);

    // Observe proximity to viewport before firing /api/circle-works
    useEffect(() => {
      if (visible || result || !booth.cid) return;
      const el = tileRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setVisible(true);
        return;
      }
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setVisible(true);
            io.disconnect();
          }
        },
        { rootMargin: '280px 0px' }
      );
      io.observe(el);
      return () => io.disconnect();
    }, [visible, result, booth.cid]);

    // Fetch works through shared concurrency-limited cache once near viewport
    useEffect(() => {
      if (!visible || result || !booth.cid) return;
      let cancelled = false;
      setLoading(true);
      fetchCircleWorks(booth.cid, activeScope).then((res) => {
        if (cancelled) return;
        setResult(res);
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [visible, result, booth.cid, activeScope]);

    const allWorks = useMemo(() => {
      const base = mergeSampleWorksIntoList(result?.works || [], cp33Samples?.byBooth?.[booth.c]);
      if (base.length > 0) return base;
      const promos = boothPromos?.byBooth?.[booth.c];
      if (promos && promos.length > 0) {
        const promoItems: LiveWork[] = [];
        for (const p of promos) {
          for (const pic of p.pics) {
            promoItems.push({
              id: -(p.id * 10 + promoItems.length + 1),
              name: p.title,
              type: 'CP33摊宣图文',
              theme: p.inter || '摊宣',
              tags: p.tags,
              intro: p.snippet,
              cover: pic,
              saleStatus: 3,
              authors: p.author ? [p.author] : [],
              cppUrl: p.url,
              confirmedCp33: true,
              source: 'sample' as const,
            });
          }
        }
        if (promoItems.length > 0) return promoItems;
      }
      if (booth.com !== 1) return base;
      const bg = commercialExtra?.bookingsByBooth?.[booth.c.toUpperCase()];
      if (!bg || bg.covers.length === 0) return base;
      return bg.covers.map((cover, idx) => ({
        id: -(idx + 1),
        name: bg.projects[idx] || bg.projects[0] || booth.sn || booth.c,
        type: '企业预约海报',
        theme: commercialExtra?.tiers?.[booth.c] || '企业展台',
        tags: [],
        intro: bg.sessions[0]?.detail || '',
        cover,
        saleStatus: 3,
        authors: [],
        cppUrl: 'https://cp.allcpp.cn/mobile/event/appointment?eventMainId=7454',
        confirmedCp33: true,
        source: 'event' as const,
      }));
    }, [result?.works, cp33Samples, boothPromos, booth.c, booth.com, booth.sn, commercialExtra]);
    // Filter to CP33 / recent works by default so ancient out-of-print books never crowd out current releases.
    // If a booth has 0 recent works on CPP, fall back to its historical works and display a clear "往届" warning.
    const { activeWorks, isHistoricalFallback, recentCount } = useMemo(() => {
      if (allWorks.length === 0) {
        return { activeWorks: allWorks, isHistoricalFallback: false, recentCount: 0 };
      }
      const recent = allWorks.filter(isCp33RecentWork);
      if (!recentOnly) {
        return { activeWorks: allWorks, isHistoricalFallback: false, recentCount: recent.length };
      }
      if (recent.length > 0) {
        return { activeWorks: recent, isHistoricalFallback: false, recentCount: recent.length };
      }
      return { activeWorks: allWorks, isHistoricalFallback: true, recentCount: 0 };
    }, [allWorks, recentOnly]);

    // Sort active works by Heat DESC, then Newest (doujinshiID DESC)
    const sortedWorks = useMemo(() => {
      if (activeWorks.length <= 1) return activeWorks;
      return activeWorks
        .slice()
        .sort((a, b) =>
          compareWorksByHeatThenNewest(a, b, (id) => heatMap[id] ?? getCachedWorkHeat(id))
        );
    }, [activeWorks, heatMap]);

    // Collect works that actually have valid cover URLs (preserving index in sortedWorks for preview)
    const coverWorks = useMemo(() => {
      const list: Array<{ work: LiveWork; origIndex: number }> = [];
      sortedWorks.forEach((w, idx) => {
        if (w.cover && !failedCovers.has(w.id || idx)) {
          list.push({ work: w, origIndex: idx });
        }
      });
      return list;
    }, [sortedWorks, failedCovers]);

    const pageCount = Math.max(1, Math.ceil(coverWorks.length / 4));
    const currentPage = (localPageOffset + globalCycleEpoch) % pageCount;

    const visibleSlice = useMemo(() => {
      if (coverWorks.length === 0) return [];
      const start = currentPage * 4;
      let slice = coverWorks.slice(start, start + 4);
      // If the last page has fewer than 4 items and the booth has >= 4 total covers, wrap smoothly to fill 2x2
      if (slice.length < 4 && coverWorks.length >= 4) {
        const needed = 4 - slice.length;
        slice = [...slice, ...coverWorks.slice(0, needed)];
      }
      return slice;
    }, [coverWorks, currentPage]);

    // Request real CPP doujinshiHotCount for up to 16 candidate works (1 batched edge-cached request!)
    const candidateWorkIdsKey = useMemo(
      () =>
        activeWorks
          .filter((w) => w.cover && w.id > 0)
          .slice(0, 16)
          .map((w) => w.id)
          .join(','),
      [activeWorks]
    );
    useEffect(() => {
      if (!visible || !candidateWorkIdsKey) return;
      const ids = candidateWorkIdsKey
        .split(',')
        .map((s) => Number(s))
        .filter((id) => id > 0);
      if (ids.length === 0) return;

      // Seed immediately from synchronous cache
      const initial: Record<number, number> = {};
      let hasInitial = false;
      for (const id of ids) {
        const h = getCachedWorkHeat(id);
        if (h !== undefined) {
          initial[id] = h;
          hasInitial = true;
        }
      }
      if (hasInitial) {
        setHeatMap((prev) => ({ ...prev, ...initial }));
      }

      const cancel = requestWorkHeats(ids, (id, hot) => {
        setHeatMap((prev) => (prev[id] === hot ? prev : { ...prev, [id]: hot }));
      });
      return cancel;
    }, [visible, candidateWorkIdsKey]);

    // Compute live peak heat across active CP33 works in this booth (excluding historical fallback books
    // so booths with 0 CP33 works never pollute CP33 heat rankings with ancient out-of-print counts)
    const workPeakHeat = useMemo(() => {
      if (isHistoricalFallback || result?.fallbackHistory) return null;
      let max = -1;
      for (const w of activeWorks) {
        const h = heatMap[w.id] ?? getCachedWorkHeat(w.id);
        if (typeof h === 'number' && h > max) max = h;
      }
      return max >= 0 ? max : null;
    }, [activeWorks, heatMap, isHistoricalFallback, result?.fallbackHistory]);

    // Effective booth peak heat for display: always combines live work heat with pre-seeded booth-heat.json
    // so every heat-ranked card immediately displays its real heat pill from frame 0.
    const cachedBoothHeat =
      typeof boothHeat === 'number' && Number.isFinite(boothHeat)
        ? boothHeat
        : getCachedBoothPeakHeat(booth.c);
    const displayPeakHeat = useMemo(() => {
      const a = typeof workPeakHeat === 'number' ? workPeakHeat : -1;
      const b = typeof cachedBoothHeat === 'number' && Number.isFinite(cachedBoothHeat) ? cachedBoothHeat : -1;
      const best = Math.max(a, b);
      return best >= 0 ? best : null;
    }, [workPeakHeat, cachedBoothHeat]);

    useEffect(() => {
      if (workPeakHeat !== null) {
        recordBoothPeakHeat(booth.c, workPeakHeat);
        if (onHeatResolved) onHeatResolved(booth.c, workPeakHeat);
      }
    }, [booth.c, workPeakHeat, onHeatResolved]);

    const workCount = result?.total || allWorks.length || 0;
    const firstWork = visibleSlice[0]?.work || allWorks[0];
    const titleLine = booth.sn || booth.cn || firstWork?.name || booth.c;
    const subLine =
      firstWork?.name && firstWork.name !== titleLine
        ? firstWork.name
        : section?.raw || HALL_BY_KEY[booth.h].shortLabel;

    const cycleNextPage = (e?: React.MouseEvent) => {
      e?.stopPropagation();
      if (pageCount <= 1) return;
      setLocalPageOffset((p) => (p + 1) % pageCount);
    };

    const handleSubTileClick = (origIndex: number) => {
      if (swipeRef.current.swiped) {
        swipeRef.current.swiped = false;
        return;
      }
      if (onOpenWorkPreview && sortedWorks.length > 0) {
        onOpenWorkPreview(booth, sortedWorks, origIndex);
      } else {
        onOpenBooth(booth);
      }
    };

    const renderSubTile = (item: { work: LiveWork; origIndex: number }, extraCls = '') => {
      const { work, origIndex } = item;
      const hot = heatMap[work.id] ?? getCachedWorkHeat(work.id);
      const fresh = getWorkFreshnessBadge(work);
      return (
        <button
          key={`${work.id || origIndex}-${currentPage}`}
          type="button"
          onClick={() => handleSubTileClick(origIndex)}
          className={`group/cell relative h-full w-full overflow-hidden bg-slate-100 text-left dark:bg-slate-900 focus:outline-none ${extraCls}`}
          title={`点击预览：${work.name}${typeof hot === 'number' ? `（热度 ${hot}）` : ''}${fresh ? ` [${fresh.label}]` : ''}`}
        >
          <img
            src={optimizeCoverThumb(work.cover)}
            alt={work.name}
            loading="lazy"
            decoding="async"
            onError={() =>
              setFailedCovers((prev) => {
                const next = new Set(prev);
                next.add(work.id || origIndex);
                return next;
              })
            }
            className={`h-full w-full object-cover object-top transition-transform duration-200 group-hover/cell:scale-[1.06] ${
              isHistoricalFallback || fresh?.kind === 'old' || fresh?.kind === 'soldout' ? 'opacity-75' : ''
            }`}
          />
          {typeof hot === 'number' && hot > 0 && (
            <span className="pointer-events-none absolute bottom-1 left-1 inline-flex items-center gap-0.5 rounded bg-slate-950/75 px-1 py-0.5 text-[9px] font-bold text-amber-300 backdrop-blur-xs">
              <Flame className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
              {formatHeatCount(hot)}
            </span>
          )}
        </button>
      );
    };

    return (
      <div
        ref={tileRef}
        className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition shadow-xs hover:border-sky-400 hover:shadow-md dark:bg-slate-800/85 ${
          inRoute
            ? 'border-emerald-400 ring-1 ring-emerald-400/40 dark:border-emerald-500/70'
            : 'border-slate-200 dark:border-slate-700/80'
        }`}
      >
        {/* Adaptive 1x1 / 2x1 / 1+2 / 2x2 Mosaic Collage Area (supports swipe-to-rotate on touch) */}
        <div
          className="relative w-full aspect-[3/4] overflow-hidden bg-slate-200 dark:bg-slate-900"
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return;
            swipeRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, swiped: false };
          }}
          onTouchEnd={(e) => {
            if (pageCount <= 1 || e.changedTouches.length !== 1) return;
            const dx = e.changedTouches[0].clientX - swipeRef.current.x;
            const dy = e.changedTouches[0].clientY - swipeRef.current.y;
            if (Math.abs(dx) > 36 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              swipeRef.current.swiped = true;
              setLocalPageOffset((p) => (dx < 0 ? (p + 1) % pageCount : (p - 1 + pageCount) % pageCount));
            }
          }}
        >
          {visibleSlice.length === 1 ? (
            renderSubTile(visibleSlice[0])
          ) : visibleSlice.length === 2 ? (
            <div className="grid h-full w-full grid-cols-2 gap-[1.5px] bg-white/90 dark:bg-slate-950">
              {visibleSlice.map((item) => renderSubTile(item))}
            </div>
          ) : visibleSlice.length === 3 ? (
            <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[1.5px] bg-white/90 dark:bg-slate-950">
              {renderSubTile(visibleSlice[0], 'row-span-2')}
              {renderSubTile(visibleSlice[1])}
              {renderSubTile(visibleSlice[2])}
            </div>
          ) : visibleSlice.length >= 4 ? (
            <div className="grid h-full w-full grid-cols-2 grid-rows-2 gap-[1.5px] bg-white/90 dark:bg-slate-950">
              {visibleSlice.slice(0, 4).map((item) => renderSubTile(item))}
            </div>
          ) : loading || (!result && booth.cid) ? (
            <button
              type="button"
              onClick={() => onOpenBooth(booth)}
              className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-100 to-slate-200/70 text-slate-400 dark:from-slate-800 dark:to-slate-900"
            >
              <Loader2 className="h-5 w-5 animate-spin text-sky-500/70" />
              <span className="text-[10px]">加载拼图…</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onOpenBooth(booth)}
              className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center bg-gradient-to-br from-slate-100 via-slate-50 to-slate-100 text-slate-400 dark:from-slate-800/90 dark:via-slate-900 dark:to-slate-800/90"
            >
              {workCount > 0 ? (
                <BookOpen className="h-5 w-5 text-sky-500/70" />
              ) : (
                <ImageOff className="h-5 w-5 opacity-55" />
              )}
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                {workCount > 0 ? firstWork?.name || '已登记刊物（无封面）' : 'CPP 暂未公开封面'}
              </span>
            </button>
          )}

          {/* Top-left Booth Code Badge (tap jumps straight to Booth Detail) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onOpenBooth(booth);
            }}
            className="absolute left-1.5 top-1.5 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[11px] font-black tracking-tight text-white backdrop-blur-xs shadow-xs hover:bg-sky-600 transition"
            title={`进入 ${booth.c} 摊位详情`}
          >
            {booth.c}
          </button>

          {/* Top-right Work Count / Freshness Badge */}
          <div className="pointer-events-none absolute right-1.5 top-1.5 flex items-center gap-1">
            {isHistoricalFallback && (
              <span
                className="rounded-md bg-amber-600/90 px-1.5 py-0.5 text-[9px] font-bold text-white shadow-xs"
                title="该摊暂未在 CPP 登记 2026 近期/CP33 新刊，当前展示往届作品供参考"
              >
                往届
              </span>
            )}
            {displayPeakHeat !== null && displayPeakHeat > 0 && (
              <span
                className="inline-flex items-center gap-0.5 rounded-md bg-amber-500/95 px-1.5 py-0.5 text-[10px] font-black text-slate-950 shadow-xs"
                title={`摊位峰值热度 ${displayPeakHeat}`}
              >
                <Flame className="h-2.5 w-2.5 fill-slate-950" />
                {formatHeatCount(displayPeakHeat)}
              </span>
            )}
            {workCount > 0 && (
              <span className="rounded-md bg-sky-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                {recentOnly && recentCount > 0 ? `${recentCount}新` : `${workCount}件`}
              </span>
            )}
          </div>

          {/* Bottom-right Fast Rotate Pill when booth has >4 covers (1-tap flip to next 4 covers!) */}
          {pageCount > 1 && (
            <button
              type="button"
              onClick={cycleNextPage}
              className="absolute bottom-1.5 right-1.5 inline-flex items-center gap-0.5 rounded-full bg-slate-950/85 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs shadow hover:bg-sky-600 active:scale-95 transition"
              title="轮换查看该摊下一批 4 张刊物封面（也可左右滑动）"
              aria-label={`轮换 ${booth.c} 拼图`}
            >
              <RefreshCw className="h-2.5 w-2.5" />
              <span>
                {currentPage + 1}/{pageCount}
              </span>
            </button>
          )}
        </div>

        {/* Bottom Booth Bar: Click opens Booth Detail; Right button toggles Route */}
        <div className={`flex items-center gap-1.5 ${compact ? 'p-1.5' : 'p-2'}`}>
          <button
            type="button"
            onClick={() => onOpenBooth(booth)}
            className="min-w-0 flex-1 text-left"
            title={`进入 ${booth.c} 摊位全部刊物与地图定位`}
          >
            <div className="flex items-center gap-1">
              <span className="text-[11px] font-bold text-slate-900 dark:text-white truncate leading-tight">
                {titleLine}
              </span>
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
              {subLine}
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleRoute(booth);
            }}
            aria-label={inRoute ? `从路线移除 ${booth.c}` : `将 ${booth.c} 加入路线`}
            title={inRoute ? '已在逛摊路线（点击移除）' : '直接加入逛摊路线'}
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
              inRoute
                ? 'border-emerald-400 bg-emerald-500 text-white dark:bg-emerald-500 dark:text-slate-950'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-500 hover:bg-sky-600 hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {inRoute ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    );
  }
);

BoothCoverTile.displayName = 'BoothCoverTile';

interface BoothCoverGridProps {
  booths: CompactBooth[];
  sections: SectionInfo[];
  commercialExtra?: CommercialExtraData | null;
  cp33Samples?: Cp33SamplesData | null;
  boothPromos?: BoothPromosData | null;
  routeBoothSet: Set<string>;
  heatSnapshot?: Record<string, number>;
  layout?: 'sidebar' | 'gallery';
  recentOnly?: boolean;
  globalCycleEpoch?: number;
  showInlineRotateBar?: boolean;
  onOpenBooth: (booth: CompactBooth) => void;
  onOpenWorkPreview?: (booth: CompactBooth, works: LiveWork[], index: number) => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onHeatResolved?: (boothCode: string, peakHeat: number) => void;
}

export const BoothCoverGrid: React.FC<BoothCoverGridProps> = ({
  booths,
  sections,
  commercialExtra,
  cp33Samples,
  boothPromos,
  routeBoothSet,
  heatSnapshot,
  layout = 'sidebar',
  recentOnly: recentOnlyProp,
  globalCycleEpoch,
  showInlineRotateBar = false,
  onOpenBooth,
  onOpenWorkPreview,
  onToggleRoute,
  onHeatResolved,
}) => {
  const [internalEpoch, setInternalEpoch] = useState(0);
  const [internalRecentOnly, setInternalRecentOnly] = useState(true);
  const effectiveEpoch = globalCycleEpoch !== undefined ? globalCycleEpoch : internalEpoch;
  const effectiveRecentOnly = recentOnlyProp !== undefined ? recentOnlyProp : internalRecentOnly;

  const gridCls =
    layout === 'gallery'
      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3'
      : 'grid grid-cols-2 gap-2';

  return (
    <div className="space-y-1.5">
      {showInlineRotateBar && booths.length > 0 && (
        <div className="flex items-center justify-between gap-1.5 flex-wrap text-[10px] text-slate-500 dark:text-slate-400">
          <button
            type="button"
            onClick={() => setInternalRecentOnly((v) => !v)}
            className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 font-bold transition ${
              effectiveRecentOnly
                ? 'border-emerald-300 bg-emerald-50 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
                : 'border-slate-300 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
            title="默认优先仅看 CP33 / 2026 近期在售新刊，避免古早旧本干扰"
          >
            {effectiveRecentOnly ? '只看CP33/近期' : '含往届历史'}
          </button>
          <button
            type="button"
            onClick={() => setInternalEpoch((n) => n + 1)}
            className="inline-flex shrink-0 items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-0.5 font-bold text-sky-800 hover:bg-sky-100 active:scale-95 transition dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            title="把下方所有多图摊位的 2×2 拼图同步切到下一批封面"
          >
            <RefreshCw className="h-2.5 w-2.5" />
            全部换图
          </button>
        </div>
      )}
      <div className={gridCls}>
        {booths.map((booth) => (
          <BoothCoverTile
            key={booth.c}
            booth={booth}
            section={sections[booth.si]}
            commercialExtra={commercialExtra}
            cp33Samples={cp33Samples}
            boothPromos={boothPromos}
            inRoute={routeBoothSet.has(booth.c)}
            boothHeat={heatSnapshot?.[booth.c.toUpperCase()]}
            compact={layout === 'sidebar'}
            recentOnly={effectiveRecentOnly}
            globalCycleEpoch={effectiveEpoch}
            onOpenBooth={onOpenBooth}
            onOpenWorkPreview={onOpenWorkPreview}
            onToggleRoute={onToggleRoute}
            onHeatResolved={onHeatResolved}
          />
        ))}
      </div>
    </div>
  );
};

interface BoothCoverGalleryModalProps {
  title: string;
  subtitle?: string;
  booths: CompactBooth[];
  sections: SectionInfo[];
  commercialExtra?: CommercialExtraData | null;
  cp33Samples?: Cp33SamplesData | null;
  boothPromos?: BoothPromosData | null;
  routeBoothSet: Set<string>;
  onOpenBooth: (booth: CompactBooth) => void;
  onOpenWorkPreview?: (booth: CompactBooth, works: LiveWork[], index: number) => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onClose: () => void;
}

const getGalleryBoothCode = (b: CompactBooth) => b.c;

export const BoothCoverGalleryModal: React.FC<BoothCoverGalleryModalProps> = ({
  title,
  subtitle,
  booths,
  sections,
  commercialExtra,
  cp33Samples,
  boothPromos,
  routeBoothSet,
  onOpenBooth,
  onOpenWorkPreview,
  onToggleRoute,
  onClose,
}) => {
  const [limit, setLimit] = useState(36);
  const [onlyRoute, setOnlyRoute] = useState(false);
  const [recentOnly, setRecentOnly] = useState(true);
  const [sortByHeat, setSortByHeat] = useBoothSortByHeat();
  const [cycleEpoch, setCycleEpoch] = useState(0);

  useEffect(() => {
    if (!sortByHeat) return;
    return prefetchBoothHeats(booths, booths.length);
  }, [sortByHeat, booths]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      } else if (
        (e.key === 'r' || e.key === 'R') &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setCycleEpoch((n) => n + 1);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const handleHeatResolved = React.useCallback((code: string, heat: number) => {
    recordBoothPeakHeat(code, heat);
  }, []);

  const baseBooths = useMemo(
    () => (onlyRoute ? booths.filter((b) => routeBoothSet.has(b.c)) : booths),
    [booths, onlyRoute, routeBoothSet]
  );

  const galleryResetKey = `${title}|${subtitle ?? ''}|${onlyRoute ? '1' : '0'}|${baseBooths.length}|${baseBooths[0]?.c ?? ''}`;

  const {
    items: filteredBooths,
    liveHeat: galleryHeatSnapshot,
    hasPendingReorder: hasGalleryHeatReorder,
    resolvedCount: resolvedHeatCount,
    applyLiveOrder: applyGalleryLiveHeatOrder,
  } = useStableHeatSortedBooths(
    baseBooths,
    getGalleryBoothCode,
    sortByHeat,
    galleryResetKey
  );

  const visibleBooths = filteredBooths.slice(0, limit);

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/80 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:p-4 md:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`2×2 拼图宫格预览：${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] sm:h-[90dvh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Top Bar with Rotate All, Sort by Heat, and pinned mobile-friendly Close button */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900 shrink-0">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                {title} · 2×2 拼图速览
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
                共 {filteredBooths.length} 摊 · 点任意小图直开预览 · 按 R 或点「换一批」全屏轮换封面
                {subtitle ? ` · ${subtitle}` : ''}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setRecentOnly((v) => !v)}
              className={`inline-flex h-9 sm:h-8 items-center rounded-xl border px-2.5 text-[11px] font-bold transition ${
                recentOnly
                  ? 'border-emerald-400 bg-emerald-50 text-emerald-800 dark:border-emerald-500/50 dark:bg-emerald-500/20 dark:text-emerald-200'
                  : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
              }`}
              title="默认优先仅展示 CP33 / 2026 近期在售新刊，过滤古早旧本"
            >
              {recentOnly ? 'CP33/近期' : '含往届'}
            </button>

            <button
              type="button"
              onClick={() => setCycleEpoch((n) => n + 1)}
              className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-xl border border-sky-300 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 active:scale-95 transition dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
              title="所有多图摊位同步轮换到下一批 4 张封面 (快捷键 R)"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span className="hidden xs:inline sm:inline">换一批</span>
            </button>

            <button
              type="button"
              onClick={() => setSortByHeat((v) => !v)}
              className={`inline-flex h-9 sm:h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-bold transition ${
                sortByHeat
                  ? 'border-amber-500 bg-amber-500 text-slate-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
              title="切换按真实摊号顺序 / 按刊物热度高→低排序（浏览中保持顺序锁定不跳动）"
            >
              <Flame className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {sortByHeat
                  ? `热度↓${resolvedHeatCount < filteredBooths.length ? ` (${resolvedHeatCount}/${filteredBooths.length})` : ''}`
                  : '按热度'}
              </span>
            </button>

            {sortByHeat && hasGalleryHeatReorder && (
              <button
                type="button"
                onClick={applyGalleryLiveHeatOrder}
                className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-xl border border-sky-400 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 active:scale-95 transition dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200"
                title="已拉取到新的实时热度，点击按最新热度重新排序"
              >
                <RefreshCw className="h-3 w-3" />
                <span>重排</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                setOnlyRoute((v) => !v);
                setLimit(48);
              }}
              className={`hidden sm:inline-flex h-8 items-center rounded-xl border px-2.5 text-[11px] font-bold transition ${
                onlyRoute
                  ? 'border-emerald-500 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {onlyRoute ? '已加路线' : '只看路线'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-3 sm:px-2.5 text-xs font-bold text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 active:scale-95 transition dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
              aria-label="关闭拼图宫格"
            >
              <X className="h-4 w-4 stroke-[2.5]" />
              <span>关闭</span>
            </button>
          </div>
        </div>

        {/* Scrollable Mosaic Grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {visibleBooths.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              {onlyRoute ? '该组里还没有加入路线的摊位。' : '暂无摊位可展示。'}
            </div>
          ) : (
            <div className="space-y-4">
              <BoothCoverGrid
                booths={visibleBooths}
                sections={sections}
                commercialExtra={commercialExtra}
                cp33Samples={cp33Samples}
                boothPromos={boothPromos}
                routeBoothSet={routeBoothSet}
                heatSnapshot={galleryHeatSnapshot}
                layout="gallery"
                recentOnly={recentOnly}
                globalCycleEpoch={cycleEpoch}
                onOpenBooth={(b) => {
                  onClose();
                  onOpenBooth(b);
                }}
                onOpenWorkPreview={onOpenWorkPreview}
                onToggleRoute={onToggleRoute}
                onHeatResolved={handleHeatResolved}
              />

              <InfiniteScrollSentinel
                hasMore={filteredBooths.length > limit}
                itemCount={visibleBooths.length}
                onLoadMore={() => setLimit((n) => n + 36)}
                label={`下滑自动加载更多摊位拼图（已显示 ${visibleBooths.length} / 共 ${filteredBooths.length} 摊）`}
              />
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
