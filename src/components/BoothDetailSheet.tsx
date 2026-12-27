import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  CalendarClock,
  Compass,
  ExternalLink,
  Eye,
  Flame,
  Gift,
  Heart,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
  Route,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type {
  ActivityItem,
  BoothPromoPost,
  CommercialBoothBookingGroup,
  CommercialExtraData,
  CompactBooth,
  Cp33SampleWork,
  LiveWork,
  SectionInfo,
} from '../types';
import { HALL_BY_KEY, translateBoothCode } from '../lib/venue';
import { isSyntheticSectionRaw } from '../lib/ipCatalog';
import {
  fetchCircleWorks,
  fetchMoreCircleWorks,
  getCachedCircleWorks,
  mergeSampleWorksIntoList,
  type WorksScope,
} from '../lib/circleWorksCache';
import {
  compareWorksByHeatThenNewest,
  formatHeatCount,
  getCachedWorkHeat,
  requestWorkHeats,
} from '../lib/workHeatCache';
import { getWorkFreshnessBadge, isCp33RecentWork } from '../lib/workFreshness';
import { optimizeCoverThumb, optimizeLightboxImage, resolveAllcppImageUrl } from '../lib/imageUrl';
import { useWorkSortByHeat } from '../lib/sortPrefs';
import { WorkDetailModal } from './WorkDetailModal';

interface BoothDetailSheetProps {
  booth: CompactBooth;
  section: SectionInfo;
  activities: ActivityItem[];
  commercialExtra?: CommercialExtraData | null;
  boothSamples?: Cp33SampleWork[];
  boothPromos?: BoothPromoPost[];
  inRoute: boolean;
  isRouteStart?: boolean;
  wantedWorks?: string[];
  boothIndex?: number;
  totalBooths?: number;
  hasPrevBooth?: boolean;
  hasNextBooth?: boolean;
  suspendShortcuts?: boolean;
  onPrevBooth?: () => void;
  onNextBooth?: () => void;
  onModalOpenChange?: (open: boolean) => void;
  onClose: () => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onSetAsRouteStart?: (booth: CompactBooth) => void;
  onBookmarkWorkToRoute: (booth: CompactBooth, workName?: string) => void;
  onLocateOnMap: (booth: CompactBooth) => void;
  onFilterSection: (sectionIndex: number) => void;
}

export const BoothDetailSheet: React.FC<BoothDetailSheetProps> = ({
  booth,
  section,
  activities,
  commercialExtra,
  boothSamples,
  boothPromos,
  inRoute,
  isRouteStart = false,
  wantedWorks = [],
  boothIndex = -1,
  totalBooths = 0,
  hasPrevBooth = false,
  hasNextBooth = false,
  suspendShortcuts = false,
  onPrevBooth,
  onNextBooth,
  onModalOpenChange,
  onClose,
  onToggleRoute,
  onSetAsRouteStart,
  onBookmarkWorkToRoute,
  onLocateOnMap,
  onFilterSection,
}) => {
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [rawWorks, setRawWorks] = useState<LiveWork[]>([]);
  const [totalWorks, setTotalWorks] = useState(0);
  const [hasMoreWorks, setHasMoreWorks] = useState(false);
  const [worksFallbackHistory, setWorksFallbackHistory] = useState(false);
  const [worksAuthEnriched, setWorksAuthEnriched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [workFilter, setWorkFilter] = useState('');
  const [recentOnly, setRecentOnly] = useState(true);
  const [worksViewMode, setWorksViewMode] = useState<'grid' | 'list'>('grid');
  const [sortByHeat, setSortByHeat] = useWorkSortByHeat();
  const [workHeats, setWorkHeats] = useState<Record<number, number>>({});
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewWorkIdx, setPreviewWorkIdx] = useState(0);
  const [bookingDayTab, setBookingDayTab] = useState<'ALL' | 'DAY1' | 'DAY2'>('ALL');
  const [liveBookingOverride, setLiveBookingOverride] = useState<{
    boothCode: string;
    group: CommercialBoothBookingGroup;
  } | null>(null);
  const [bookingRefreshStatus, setBookingRefreshStatus] = useState<string | null>(null);
  const [bookingRefreshing, setBookingRefreshing] = useState(false);
  const bookingRefreshSeqRef = useRef(0);
  const [posterZoomUrl, setPosterZoomUrl] = useState<string | null>(null);

  const activeScope: WorksScope = recentOnly ? 'cp33' : 'all';
  const works = useMemo(
    () => mergeSampleWorksIntoList(rawWorks, boothSamples),
    [rawWorks, boothSamples]
  );

  const boothCodeUpper = booth.c.toUpperCase();
  const commercialTier = commercialExtra?.tiers?.[booth.c] || (booth.com === 1 ? '企业展台' : '');
  const bookingGroup =
    (liveBookingOverride?.boothCode === boothCodeUpper ? liveBookingOverride.group : null) ||
    commercialExtra?.bookingsByBooth?.[boothCodeUpper] ||
    null;

  useEffect(() => {
    onModalOpenChange?.(previewOpen || Boolean(posterZoomUrl));
    return () => onModalOpenChange?.(false);
  }, [previewOpen, posterZoomUrl, onModalOpenChange]);

  useEffect(() => {
    bookingRefreshSeqRef.current += 1;
    setWorkFilter('');
    setRecentOnly(true);
    setPreviewWorkIdx(0);
    setBookingDayTab('ALL');
    setLiveBookingOverride(null);
    setBookingRefreshStatus(null);
    setBookingRefreshing(false);
    setPosterZoomUrl(null);
  }, [booth.c]);

  const hallMeta = HALL_BY_KEY[booth.h];
  const plainPos = translateBoothCode(booth.c, booth.h);

  const boothActivities = useMemo(
    () => activities.filter((a) => a.booths.includes(booth.c)),
    [activities, booth.c]
  );

  useEffect(() => {
    setLoadingMore(false);
    if (!booth.cid) {
      setRawWorks([]);
      setTotalWorks(boothSamples?.length || 0);
      setHasMoreWorks(false);
      setWorksFallbackHistory(false);
      setWorksAuthEnriched(false);
      setError(null);
      setLoading(false);
      return;
    }
    const cached = getCachedCircleWorks(booth.cid, activeScope);
    if (cached) {
      setRawWorks(cached.works);
      setTotalWorks(cached.total);
      setHasMoreWorks(cached.works.length < cached.total && cached.loadedPages < cached.pageCount);
      setWorksFallbackHistory(Boolean(cached.fallbackHistory));
      setWorksAuthEnriched(Boolean(cached.authEnriched));
      setError(cached.error || null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetchCircleWorks(booth.cid, activeScope).then((res) => {
      if (cancelled) return;
      setRawWorks(res.works);
      setTotalWorks(res.total);
      setHasMoreWorks(res.works.length < res.total && res.loadedPages < res.pageCount);
      setWorksFallbackHistory(Boolean(res.fallbackHistory));
      setWorksAuthEnriched(Boolean(res.authEnriched));
      setError(res.error || null);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [booth.cid, activeScope, boothSamples?.length]);

  const handleLoadMoreWorks = async () => {
    if (!booth.cid || loadingMore) return;
    setLoadingMore(true);
    const updated = await fetchMoreCircleWorks(booth.cid, activeScope);
    setRawWorks(updated.works);
    setTotalWorks(updated.total);
    setHasMoreWorks(updated.works.length < updated.total && updated.loadedPages < updated.pageCount);
    setLoadingMore(false);
  };

  const handleRefreshLiveBookings = async () => {
    if (bookingRefreshing) return;
    const targetCode = booth.c.toUpperCase();
    const reqSeq = ++bookingRefreshSeqRef.current;
    setBookingRefreshing(true);
    setBookingRefreshStatus(null);
    try {
      const resp = await fetch(`/api/commercial-bookings?boothCode=${encodeURIComponent(targetCode)}`);
      const data = await resp.json();
      if (reqSeq !== bookingRefreshSeqRef.current) return;
      if (data?.ok && data.bookingsByBooth?.[targetCode]) {
        setLiveBookingOverride({ boothCode: targetCode, group: data.bookingsByBooth[targetCode] });
        setBookingRefreshStatus('已通过登录态接口实时刷新余量');
      } else {
        setBookingRefreshStatus(data?.error || '当前展示官方登录态同步快照');
      }
    } catch {
      if (reqSeq !== bookingRefreshSeqRef.current) return;
      setBookingRefreshStatus('实时刷新失败，保留已同步官方快照');
    } finally {
      if (reqSeq === bookingRefreshSeqRef.current) {
        setBookingRefreshing(false);
      }
    }
  };

  const worksIdsKey = works.map((w) => w.id).join(',');
  useEffect(() => {
    const ids = works.map((w) => w.id).filter((id) => id > 0);
    if (ids.length === 0) return;

    const initial: Record<number, number> = {};
    for (const id of ids) {
      const h = getCachedWorkHeat(id);
      if (h !== undefined) initial[id] = h;
    }
    if (Object.keys(initial).length > 0) {
      setWorkHeats((prev) => ({ ...prev, ...initial }));
    }

    return requestWorkHeats(ids, (id, hot) => {
      setWorkHeats((prev) => (prev[id] === hot ? prev : { ...prev, [id]: hot }));
    });
  }, [worksIdsKey]);

  const recentWorksCount = useMemo(() => works.filter(isCp33RecentWork).length, [works]);
  const showingHistoricalFallback = recentOnly && works.length > 0 && recentWorksCount === 0;

  const filteredWorks = useMemo(() => {
    const q = workFilter.trim().toLowerCase();
    const scopeList =
      recentOnly && recentWorksCount > 0 ? works.filter(isCp33RecentWork) : works;
    const base = !q
      ? scopeList
      : scopeList.filter(
          (w) =>
            w.name.toLowerCase().includes(q) ||
            w.type.toLowerCase().includes(q) ||
            w.theme.toLowerCase().includes(q) ||
            w.tags.some((t) => t.toLowerCase().includes(q))
        );
    if (!sortByHeat) {
      return base.slice().sort((a, b) => b.id - a.id);
    }
    return base
      .slice()
      .sort((a, b) =>
        compareWorksByHeatThenNewest(a, b, (id) => workHeats[id] ?? getCachedWorkHeat(id))
      );
  }, [works, workFilter, recentOnly, recentWorksCount, sortByHeat, workHeats]);

  // Keyboard shortcuts when BoothDetailSheet is open (and fullscreen modal is closed):
  // Enter -> instantly open first publication in fullscreen preview
  // [ / ] -> jump directly to previous / next booth
  useEffect(() => {
    if (previewOpen || posterZoomUrl || suspendShortcuts) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Enter' && filteredWorks.length > 0) {
        e.preventDefault();
        setPreviewWorkIdx(0);
        setPreviewOpen(true);
      } else if (e.key === '[' && hasPrevBooth && onPrevBooth) {
        e.preventDefault();
        onPrevBooth();
      } else if (e.key === ']' && hasNextBooth && onNextBooth) {
        e.preventDefault();
        onNextBooth();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen, posterZoomUrl, suspendShortcuts, filteredWorks.length, hasPrevBooth, hasNextBooth, onPrevBooth, onNextBooth]);

  const boothPositionLabel =
    boothIndex >= 0 && totalBooths > 1 ? `第 ${boothIndex + 1}/${totalBooths} 摊` : undefined;

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 max-h-[82dvh] lg:inset-y-3 lg:right-3 lg:left-auto lg:w-[410px] lg:max-h-none flex flex-col rounded-t-2xl lg:rounded-2xl border border-slate-200 bg-white/98 shadow-2xl backdrop-blur-xl overflow-hidden dark:border-slate-700/90 dark:bg-slate-900/98 pb-[env(safe-area-inset-bottom)] lg:pb-0">
      {/* Mobile drag indicator */}
      <div className="flex justify-center pt-2 pb-0.5 lg:hidden bg-white dark:bg-slate-900">
        <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center rounded-md bg-rose-100 border border-rose-200 px-2 py-0.5 text-sm font-black text-rose-700 dark:bg-rose-500/20 dark:border-rose-500/40 dark:text-rose-300">
              {booth.c}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {hallMeta.shortLabel} · {hallMeta.direction}
            </span>
            {booth.com === 1 && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                {commercialTier || '企业展台'}
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white truncate">
            {booth.sn || booth.cn || booth.c}
          </h3>
          {booth.cn && booth.cn !== booth.sn && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">社团：{booth.cn}</p>
          )}
          {/* Rapid Booth Navigation Bar */}
          {totalBooths > 1 && (onPrevBooth || onNextBooth) && (
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrevBooth}
                onClick={onPrevBooth}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="上一个摊位 ( [ )"
              >
                <SkipBack className="h-3 w-3" />
                上一摊
              </button>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {boothIndex + 1}/{totalBooths}
              </span>
              <button
                type="button"
                disabled={!hasNextBooth}
                onClick={onNextBooth}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="下一个摊位 ( ] )"
              >
                下一摊
                <SkipForward className="h-3 w-3" />
              </button>
              {filteredWorks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewWorkIdx(0);
                    setPreviewOpen(true);
                  }}
                  className="ml-auto inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                  title="全屏连刷刊物大图 (Enter)"
                >
                  <Eye className="h-3 w-3" />
                  连刷大图
                </button>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
          aria-label="关闭摊位详情"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {/* Plain Chinese Translation */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 space-y-2 dark:border-sky-500/30 dark:bg-sky-950/30">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            人话翻译（黑话秒懂）
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            IP / 原作：{section.ip}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {section.plain}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="rounded bg-white px-2 py-0.5 text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300">
              {isSyntheticSectionRaw(section.raw)
                ? '分区来源：原底图未标专区（按刊物归类）'
                : `官方原专区名：${section.raw}`}
            </span>
            <button
              type="button"
              onClick={() => onFilterSection(booth.si)}
              className="rounded bg-sky-600 px-2 py-0.5 text-white hover:bg-sky-700 font-semibold dark:bg-sky-500/25 dark:text-sky-200 dark:hover:bg-sky-500/35"
            >
              高亮同区 {section.count} 摊
            </button>
          </div>
        </div>

        {/* Exact Position Guide */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
            <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            人话位置坐标
          </div>
          <p className="text-slate-800 dark:text-slate-200 font-medium">{plainPos}</p>
          <p className="text-slate-500 dark:text-slate-400">所在翼：{hallMeta.wing}（{hallMeta.highlights}）</p>
        </div>

        {/* Commercial / Enterprise Booth Official Booking & Schedule Info (from logged-in ALLCPP API) */}
        {booth.com === 1 && (
          <div className="rounded-xl border border-violet-300 bg-violet-50/75 p-3 space-y-2.5 dark:border-violet-500/40 dark:bg-violet-950/30">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5 text-xs font-bold text-violet-800 dark:text-violet-300">
                <CalendarClock className="h-3.5 w-3.5" />
                企业/商业展台官方情报
                {commercialTier && (
                  <span className="rounded bg-violet-200/80 px-1.5 py-0.5 text-[10px] font-bold text-violet-900 dark:bg-violet-500/25 dark:text-violet-200">
                    {commercialTier}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5">
                {bookingGroup && (
                  <button
                    type="button"
                    disabled={bookingRefreshing}
                    onClick={handleRefreshLiveBookings}
                    className="inline-flex items-center gap-1 rounded-md border border-violet-300 bg-white px-2 py-0.5 text-[10px] font-bold text-violet-700 hover:bg-violet-100 disabled:opacity-50 dark:border-violet-500/40 dark:bg-slate-800 dark:text-violet-200"
                    title="通过已配置的 CPP 登录态接口刷新实时余量"
                  >
                    <RefreshCw className={`h-2.5 w-2.5 ${bookingRefreshing ? 'animate-spin' : ''}`} />
                    刷新余量
                  </button>
                )}
                <a
                  href="https://cp.allcpp.cn/mobile/event/appointment?eventMainId=7454"
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-[10px] font-bold text-violet-700 hover:underline dark:text-violet-300"
                >
                  CPP预约
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>

            {bookingGroup ? (
              <div className="space-y-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  {bookingGroup.projects.join(' / ')}
                  <span className="ml-1.5 text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                    （共 {bookingGroup.sessions.length} 场官方预约）
                  </span>
                </div>

                {bookingGroup.covers.length > 0 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {bookingGroup.covers.map((u, idx) => (
                      <button
                        key={u}
                        type="button"
                        onClick={() => setPosterZoomUrl(u)}
                        className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-violet-200 bg-white hover:border-violet-500 transition dark:border-violet-500/40 dark:bg-slate-900"
                        title="点击放大查看展台官方海报"
                      >
                        <img
                          src={optimizeCoverThumb(u)}
                          alt={`${booth.sn || booth.c} 海报 ${idx + 1}`}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-950/75 px-1 py-0.2 text-[9px] text-white">
                          大图
                        </span>
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center gap-1 text-[10px] font-bold">
                  {(['ALL', 'DAY1', 'DAY2'] as const).map((dayKey) => {
                    const cnt =
                      dayKey === 'ALL'
                        ? bookingGroup.sessions.length
                        : bookingGroup.sessions.filter((s) => s.group.toUpperCase().includes(dayKey)).length;
                    if (dayKey !== 'ALL' && cnt === 0) return null;
                    return (
                      <button
                        key={dayKey}
                        type="button"
                        onClick={() => setBookingDayTab(dayKey)}
                        className={`rounded-md px-2 py-0.5 transition ${
                          bookingDayTab === dayKey
                            ? 'bg-violet-600 text-white'
                            : 'bg-white text-slate-600 border border-slate-200 dark:bg-slate-800 dark:border-slate-700 dark:text-slate-300'
                        }`}
                      >
                        {dayKey === 'ALL' ? `全部(${cnt})` : `${dayKey}(${cnt})`}
                      </button>
                    );
                  })}
                </div>

                {bookingRefreshStatus && (
                  <div className="text-[10px] font-medium text-violet-700 dark:text-violet-300">
                    {bookingRefreshStatus}
                  </div>
                )}

                <div className="max-h-56 overflow-y-auto space-y-1.5 pr-0.5">
                  {bookingGroup.sessions
                    .filter(
                      (s) =>
                        bookingDayTab === 'ALL' || s.group.toUpperCase().includes(bookingDayTab)
                    )
                    .map((s) => (
                      <div
                        key={s.id}
                        className="rounded-lg border border-violet-200/80 bg-white/90 p-2 text-[11px] space-y-1 dark:border-violet-500/25 dark:bg-slate-900/80"
                      >
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-bold text-slate-900 dark:text-white truncate">
                            [{s.group}] {s.boothName || s.projectName}
                          </span>
                          {typeof s.remainQuota === 'number' && (
                            <span
                              className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-bold ${
                                s.remainQuota > 0
                                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                  : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400'
                              }`}
                            >
                              {s.remainQuota > 0 ? `余 ${s.remainQuota}` : '已约满'}
                            </span>
                          )}
                        </div>
                        {s.timeText && (
                          <div className="text-[10px] font-semibold text-violet-700 dark:text-violet-300">
                            场次时间：{s.timeText}
                          </div>
                        )}
                        {s.tags.length > 0 && (
                          <div className="flex flex-wrap gap-1">
                            {s.tags.slice(0, 6).map((tg) => (
                              <span
                                key={tg}
                                className="rounded bg-slate-100 px-1.5 py-0.2 text-[9px] text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                              >
                                {tg}
                              </span>
                            ))}
                          </div>
                        )}
                        {s.detail && (
                          <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-3">
                            {s.detail}
                          </p>
                        )}
                      </div>
                    ))}
                </div>
              </div>
            ) : (
              <p className="text-[11px] text-violet-900/80 dark:text-violet-200/80 leading-relaxed">
                该商业展位未在 CPP 预约中心开设实名预约场次；可查看上方官方集章福利，或直接到 {hallMeta.shortLabel} {booth.c} 现场参与品牌活动/购买官方周边。
              </p>
            )}
          </div>
        )}

        {/* Official Stamp / Postage Activities */}
        {boothActivities.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-1.5 dark:border-amber-500/40 dark:bg-amber-950/30">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
              <Gift className="h-3.5 w-3.5" />
              此摊位有官方打卡活动！
            </div>
            {boothActivities.map((a, i) => (
              <div
                key={i}
                className="text-xs text-amber-950/90 dark:text-amber-100/90 space-y-0.5 border-t border-amber-200 dark:border-amber-500/20 pt-1.5 first:border-0 first:pt-0"
              >
                <div className="font-semibold">
                  [{a.kind === 'postage' ? 'NFC回忆邮票' : a.kind === 'enterpriseStamp' ? '企业集章' : '同人集章'}] {a.title}
                </div>
                <div className="text-amber-800 dark:text-amber-200/80">条件：{a.condition}</div>
                {a.reward && <div className="text-emerald-700 dark:text-emerald-300 font-medium">奖品：{a.reward}</div>}
              </div>
            ))}
          </div>
        )}

        {/* ALLCPP CP33 Tag/Square Booth Promo Posts */}
        {boothPromos && boothPromos.length > 0 && (
          <div className="rounded-xl border border-cyan-300 bg-cyan-50/75 p-3 space-y-2.5 dark:border-cyan-500/40 dark:bg-cyan-950/25">
            <div className="flex items-center gap-1.5 text-xs font-bold text-cyan-900 dark:text-cyan-200">
              <Sparkles className="h-3.5 w-3.5 text-cyan-600 dark:text-cyan-400" />
              CP33 摊宣图文（ALLCPP 广场 · {boothPromos.length} 篇）
            </div>
            <div className="space-y-2">
              {boothPromos.map((promo) => (
                <div
                  key={promo.id}
                  className="rounded-lg border border-cyan-200/90 bg-white/95 p-2.5 space-y-2 dark:border-cyan-500/25 dark:bg-slate-900/85"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {promo.title}
                      </div>
                      <div className="text-[10px] text-slate-500 dark:text-slate-400 mt-0.5">
                        发布者：{promo.author || '未知'}
                        {promo.hotCount > 0 ? ` · 热度 ${promo.hotCount}` : ''}
                      </div>
                    </div>
                    <a
                      href={promo.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-cyan-300 bg-cyan-50 px-2 py-0.5 text-[10px] font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
                    >
                      原帖
                      <ExternalLink className="h-2.5 w-2.5" />
                    </a>
                  </div>
                  {promo.snippet && (
                    <p className="text-[11px] leading-relaxed text-slate-700 dark:text-slate-300 line-clamp-4">
                      {promo.snippet}
                    </p>
                  )}
                  {promo.pics.length > 0 && (
                    <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                      {promo.pics.map((pic, pi) => (
                        <button
                          key={`${promo.id}-pic-${pi}`}
                          type="button"
                          onClick={() => setPosterZoomUrl(resolveAllcppImageUrl(pic))}
                          className="relative h-24 w-20 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-100 hover:border-cyan-500 dark:border-slate-700 dark:bg-slate-800"
                          title="点击放大查看摊宣图"
                        >
                          <img
                            src={optimizeCoverThumb(pic)}
                            alt={`${promo.title} 摊宣图 ${pi + 1}`}
                            loading="lazy"
                            className="h-full w-full object-cover"
                          />
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Action Buttons */}
        <div className="space-y-1.5">
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onToggleRoute(booth)}
              className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
                inRoute
                  ? 'bg-rose-100 border border-rose-300 text-rose-700 hover:bg-rose-200 dark:bg-rose-500/20 dark:border-rose-500/50 dark:text-rose-200'
                  : 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400'
              }`}
            >
              {inRoute ? <Trash2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {inRoute ? '移出我的路线' : '加入逛展路线'}
            </button>
            <button
              type="button"
              onClick={() => onLocateOnMap(booth)}
              className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:border-sky-500 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-sky-400"
            >
              <Route className="h-3.5 w-3.5" />
              单馆精图定位
            </button>
          </div>
          {onSetAsRouteStart && (
            <button
              type="button"
              onClick={() => onSetAsRouteStart(booth)}
              className={`flex w-full items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
                isRouteStart
                  ? 'border-emerald-500 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'border-emerald-300 bg-emerald-50/80 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-950/30 dark:text-emerald-200'
              }`}
            >
              <Compass className="h-3.5 w-3.5" />
              {isRouteStart ? '✓ 已设为当前出发起点' : '设此摊为当前出发起点（从此重排路线）'}
            </button>
          )}
        </div>

        {/* Real-time CPP Publications */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <BookOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              社团刊物 / 制品清单
              {totalWorks > 0 && (
                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-700 dark:bg-slate-800 dark:text-sky-300">
                  共 {totalWorks} 件
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5">
              {filteredWorks.length > 0 && (
                <>
                  <button
                    type="button"
                    onClick={() => setSortByHeat((v) => !v)}
                    className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                      sortByHeat
                        ? 'border-amber-500 bg-amber-500 text-slate-950'
                        : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                    title={sortByHeat ? '当前：热度优先，其次最新（点此切换为仅按最新）' : '当前：仅按最新（点此切换为热度优先）'}
                  >
                    <Flame className="h-3 w-3" />
                    {sortByHeat ? '热度↓' : '按最新'}
                  </button>
                  <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setWorksViewMode('grid')}
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-bold ${
                        worksViewMode === 'grid'
                          ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <LayoutGrid className="h-3 w-3" />
                      首图
                    </button>
                    <button
                      type="button"
                      onClick={() => setWorksViewMode('list')}
                      className={`inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-bold ${
                        worksViewMode === 'list'
                          ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 dark:text-slate-300'
                      }`}
                    >
                      <List className="h-3 w-3" />
                      列表
                    </button>
                  </div>
                </>
              )}
              {booth.cid && (
                <a
                  href={`https://www.allcpp.cn/c/${booth.cid}.do`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-0.5 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
                >
                  CPP
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

              {works.length > 0 && (
                <div className="flex items-center justify-between gap-1.5 flex-wrap">
                  <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[10px] font-bold dark:border-slate-700 dark:bg-slate-800">
                    <button
                      type="button"
                      onClick={() => setRecentOnly(true)}
                      className={`rounded-md px-2 py-1 transition ${
                        recentOnly
                          ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      CP33参展 ({recentWorksCount})
                    </button>
                    <button
                      type="button"
                      onClick={() => setRecentOnly(false)}
                      className={`rounded-md px-2 py-1 transition ${
                        !recentOnly
                          ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                          : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
                      }`}
                    >
                      全部历史 ({!recentOnly ? `${works.length}${totalWorks > works.length ? `/${totalWorks}` : ''}` : '查看'})
                    </button>
                  </div>
                  {(showingHistoricalFallback || worksFallbackHistory) && recentOnly && (
                    <span className="text-[10px] font-semibold text-amber-700 dark:text-amber-300">
                      未单独绑定CP33子活动，以下为历史参考
                    </span>
                  )}
                  {worksAuthEnriched && recentOnly && !worksFallbackHistory && (
                    <span className="text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                      登录态已补全规格与试阅
                    </span>
                  )}
                </div>
              )}

          {works.length > 4 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={workFilter}
                onChange={(e) => setWorkFilter(e.target.value)}
                placeholder="筛选本摊刊物名 / 类型(如无料、徽章、漫画)..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
              正在从 CPP 公开接口拉取该社团刊物…
            </div>
          ) : !booth.cid && works.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              {booth.com === 1
                ? '该商业/企业展位无个人同人社团 ID，请查看上方「企业/商业展台官方情报」与打卡活动。'
                : '该摊位暂未绑定 CPP 社团 ID，可能为官方特设/合作摊位。'}
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200">
              {error}
            </div>
          ) : filteredWorks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              {works.length === 0 ? '该社团在 CPP 暂未公开登记刊物，可能为现场摊宣或寄售摊。' : '没有匹配的摊内刊物。'}
            </div>
          ) : worksViewMode === 'grid' ? (
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2">
                {filteredWorks.map((w, idx) => {
                  const saved = Boolean(inRoute && w.name && wantedWorks.includes(w.name));
                  const hot = workHeats[w.id] ?? getCachedWorkHeat(w.id);
                  const fresh = getWorkFreshnessBadge(w);
                  return (
                    <div
                      key={w.id || w.name}
                      className={`group flex flex-col overflow-hidden rounded-xl border bg-white transition shadow-xs hover:border-sky-400 hover:shadow-sm dark:bg-slate-800/80 ${
                        saved
                          ? 'border-emerald-400 ring-1 ring-emerald-400/40 dark:border-emerald-500/70'
                          : 'border-slate-200 dark:border-slate-700/80'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPreviewWorkIdx(idx);
                          setPreviewOpen(true);
                        }}
                        className="relative w-full aspect-[3/4] overflow-hidden bg-slate-100 text-left dark:bg-slate-900 focus:outline-none"
                        title={`点击看「${w.name}」大图与完整简介`}
                      >
                        {w.cover ? (
                          <img
                            src={optimizeCoverThumb(w.cover)}
                            alt={w.name}
                            loading="lazy"
                            decoding="async"
                            className={`h-full w-full object-contain p-0.5 transition-transform duration-200 group-hover:scale-[1.03] ${
                              fresh?.kind === 'old' || fresh?.kind === 'soldout' ? 'opacity-75' : ''
                            }`}
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center px-2 text-center text-[10px] text-slate-400 dark:text-slate-500">
                            无封面
                          </div>
                        )}
                        <div className="absolute left-1.5 top-1.5 flex items-center gap-1">
                          {fresh && (
                            <span
                              className={`rounded-md px-1.5 py-0.5 text-[9px] font-black shadow-xs ${
                                fresh.kind === 'cp33'
                                  ? 'bg-emerald-600 text-white'
                                  : fresh.kind === 'soldout'
                                  ? 'bg-rose-600 text-white'
                                  : 'bg-amber-600/90 text-white'
                              }`}
                            >
                              {fresh.label}
                            </span>
                          )}
                          {w.type && (
                            <span className="rounded-md bg-slate-950/75 px-1.5 py-0.5 text-[10px] font-bold text-white backdrop-blur-xs">
                              {w.type}
                            </span>
                          )}
                        </div>
                        {saved && (
                          <span className="absolute right-1.5 top-1.5 rounded-md bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
                            已记
                          </span>
                        )}
                        {typeof hot === 'number' && hot > 0 ? (
                          <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-xs shadow-xs">
                            <Flame className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
                            {formatHeatCount(hot)}
                          </span>
                        ) : w.samplePics && w.samplePics.length > 0 ? (
                          <span className="absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-cyan-950/85 px-1.5 py-0.5 text-[10px] font-bold text-cyan-200 backdrop-blur-xs shadow-xs">
                            <BookOpen className="h-2.5 w-2.5 text-cyan-300" />
                            {w.samplePics.length}P试阅
                          </span>
                        ) : null}
                      </button>

                      <div className="flex items-center gap-1.5 p-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewWorkIdx(idx);
                            setPreviewOpen(true);
                          }}
                          className="min-w-0 flex-1 text-left"
                        >
                          <div className="text-[11px] font-bold text-slate-900 dark:text-slate-100 truncate leading-tight">
                            {w.name}
                          </div>
                          <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
                            {w.theme || w.authors[0] || '点封面看大图'}
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onBookmarkWorkToRoute(booth, w.name);
                          }}
                          aria-label={saved ? `从购物车移除 ${w.name}` : `将 ${w.name} 加入购物车`}
                          title={saved ? '已记进购物车（点击移出）' : '直接记进购物车与路线'}
                          className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
                            saved
                              ? 'border-emerald-400 bg-emerald-500 text-white dark:bg-emerald-500 dark:text-slate-950'
                              : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-500 hover:bg-sky-600 hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                          }`}
                        >
                          {saved ? (
                            <BookmarkCheck className="h-3.5 w-3.5" />
                          ) : (
                            <BookmarkPlus className="h-3.5 w-3.5" />
                          )}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
              {hasMoreWorks && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={handleLoadMoreWorks}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {loadingMore
                    ? '正在加载下一页刊物…'
                    : `加载更多刊物（已加载 ${works.length} / 共 ${totalWorks} 件）`}
                </button>
              )}
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                点封面看全屏大图，点右下书签直接记进购物车 · 快捷键 <kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">Enter</kbd> 连刷大图 / <kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">[</kbd><kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">]</kbd> 切上下摊。
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {filteredWorks.map((w, idx) => (
                <button
                  key={w.id || w.name}
                  type="button"
                  onClick={() => {
                    setPreviewWorkIdx(idx);
                    setPreviewOpen(true);
                  }}
                  className="w-full text-left flex gap-3 rounded-xl border border-slate-200 bg-white p-2.5 hover:border-sky-400 hover:shadow-xs transition dark:border-slate-800 dark:bg-slate-800/70 dark:hover:border-sky-500/60"
                >
                  {w.cover ? (
                    <div className="relative h-22 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-700">
                      <img
                        src={optimizeCoverThumb(w.cover)}
                        alt={w.name}
                        loading="lazy"
                        className="h-full w-full object-contain"
                      />
                      <span className="absolute bottom-1 right-1 rounded bg-slate-900/75 px-1 py-0.5 text-[9px] font-bold text-white inline-flex items-center gap-0.5">
                        <Eye className="h-2.5 w-2.5" />
                        大图
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-22 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] text-slate-400 dark:bg-slate-700">
                      无封面
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                        {w.name}
                      </div>
                      <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                        预览
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(workHeats[w.id] ?? getCachedWorkHeat(w.id) ?? 0) > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          <Flame className="h-2.5 w-2.5 fill-current" />
                          {formatHeatCount(workHeats[w.id] ?? getCachedWorkHeat(w.id) ?? 0)}
                        </span>
                      )}
                      {w.type && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                          {w.type}
                        </span>
                      )}
                      {w.theme && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          原作：{w.theme}
                        </span>
                      )}
                      {w.authors.length > 0 && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-700 dark:text-slate-300 truncate max-w-[110px]">
                          {w.authors[0]}
                        </span>
                      )}
                    </div>
                    {w.intro ? (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                        {w.intro}
                      </p>
                    ) : w.tags.length > 0 ? (
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        #{w.tags.slice(0, 5).join(' #')}
                      </div>
                    ) : null}
                  </div>
                </button>
              ))}
              {hasMoreWorks && (
                <button
                  type="button"
                  disabled={loadingMore}
                  onClick={handleLoadMoreWorks}
                  className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-sky-300 bg-sky-50 py-2 text-xs font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-50 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                >
                  {loadingMore && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {loadingMore
                    ? '正在加载下一页刊物…'
                    : `加载更多刊物（已加载 ${works.length} / 共 ${totalWorks} 件）`}
                </button>
              )}
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                快捷键：<kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">Enter</kbd> 直接全屏连刷大图 · <kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">[</kbd>/<kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">]</kbd> 切上/下摊位。
              </p>
            </div>
          )}
        </div>
      </div>

      {posterZoomUrl && (
        <div
          className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/90 p-4 backdrop-blur-sm"
          onClick={() => setPosterZoomUrl(null)}
        >
          <button
            type="button"
            onClick={() => setPosterZoomUrl(null)}
            className="absolute right-4 top-4 rounded-full bg-white/15 p-2 text-white hover:bg-white/25"
            aria-label="关闭大图"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={optimizeLightboxImage(posterZoomUrl)}
            alt="展台官方海报大图"
            className="max-h-[90dvh] max-w-[94vw] rounded-xl object-contain shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          />
        </div>
      )}

      {previewOpen && (
        <WorkDetailModal
          work={filteredWorks[previewWorkIdx] || filteredWorks[0] || null}
          worksList={filteredWorks}
          currentWorkIndex={Math.min(previewWorkIdx, Math.max(0, filteredWorks.length - 1))}
          onSelectWorkIndex={(i) => setPreviewWorkIdx(i)}
          boothLabel={`${booth.c} · ${booth.sn || booth.cn || hallMeta.shortLabel}`}
          boothPositionLabel={boothPositionLabel}
          boothLoading={loading}
          hasPrevBooth={hasPrevBooth}
          hasNextBooth={hasNextBooth}
          onPrevBooth={onPrevBooth}
          onNextBooth={onNextBooth}
          inRoute={inRoute}
          wantedWorks={wantedWorks}
          onBookmarkToRoute={(workName) => onBookmarkWorkToRoute(booth, workName)}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
};
