import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  Check,
  ChevronDown,
  ChevronRight,
  Filter,
  Flame,
  LayoutGrid,
  List,
  MapPin,
  Maximize2,
  Plus,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import type {
  BoothPromosData,
  CommercialExtraData,
  CompactBooth,
  Cp33SamplesData,
  HallKey,
  LiveWork,
  SectionInfo,
} from '../types';
import {
  BROAD_CATEGORIES,
  type BroadCategory,
  filterIpCatalog,
  formatSubSectionLabel,
  type IpGroup,
} from '../lib/ipCatalog';
import { HALL_BY_KEY, translateBoothCode } from '../lib/venue';
import { compareBoothCode, matchBoothCodesDirect } from '../lib/jargon';
import {
  prefetchBoothHeats,
  useStableHeatSortedBooths,
} from '../lib/boothHeatCache';
import { useBoothSortByHeat, useIpDirSortBy } from '../lib/sortPrefs';
import { formatHeatCount } from '../lib/workHeatCache';
import { BoothCoverGrid } from './BoothCoverGrid';
import { InfiniteScrollSentinel } from './InfiniteScrollSentinel';

interface IpFilterExplorerProps {
  catalog: IpGroup[];
  sections: SectionInfo[];
  booths: CompactBooth[];
  commercialExtra?: CommercialExtraData | null;
  cp33Samples?: Cp33SamplesData | null;
  boothPromos?: BoothPromosData | null;
  hallFilter: HallKey | 'ALL';
  selectedIpIds: Set<string>;
  selectedSectionIndices: Set<number>;
  routeBoothSet: Set<string>;
  onChangeHallFilter: (hall: HallKey | 'ALL') => void;
  onToggleIp: (ipId: string) => void;
  onToggleSection: (sectionIndex: number) => void;
  onClearSelection: () => void;
  onLocateBooth: (booth: CompactBooth) => void;
  onOpenWorkPreview: (booth: CompactBooth, works: LiveWork[], index: number) => void;
  onToggleBoothInRoute: (booth: CompactBooth) => void;
  onOpenMapWithFilter: (targetHall: HallKey | null) => void;
  onAddIpCentroidToRoute: (group: IpGroup) => void;
  onOpenCoverGallery: (title: string, booths: CompactBooth[], subtitle?: string) => void;
}

const HALL_LIST: Array<HallKey | 'ALL'> = ['ALL', '壹', '贰', '叁', '肆', '伍', '陆', '捌'];
const getCompactBoothCode = (b: CompactBooth) => b.c;

export const IpFilterExplorer: React.FC<IpFilterExplorerProps> = ({
  catalog,
  sections,
  booths,
  commercialExtra,
  cp33Samples,
  boothPromos,
  hallFilter,
  selectedIpIds,
  selectedSectionIndices,
  routeBoothSet,
  onChangeHallFilter,
  onToggleIp,
  onToggleSection,
  onClearSelection,
  onLocateBooth,
  onOpenWorkPreview,
  onToggleBoothInRoute,
  onOpenMapWithFilter,
  onAddIpCentroidToRoute,
  onOpenCoverGallery,
}) => {
  const [category, setCategory] = useState<BroadCategory>('全部');
  const [filterText, setFilterText] = useState('');
  const [sortBy, setSortBy] = useIpDirSortBy();
  const [expandedIpId, setExpandedIpId] = useState<string | null>(null);
  const [expandedSubSecIdx, setExpandedSubSecIdx] = useState<number | 'ALL'>('ALL');
  const [inlineLimit, setInlineLimit] = useState(24);
  const [viewMode, setViewMode] = useState<'ips' | 'booths'>('ips');
  const [boothDisplayMode, setBoothDisplayMode] = useState<'grid' | 'list'>('grid');
  const [boothSortByHeat, setBoothSortByHeat] = useBoothSortByHeat();
  const [boothPageLimit, setBoothPageLimit] = useState(36);
  const inlineScrollRef = useRef<HTMLDivElement>(null);

  // Count how many IPs exist in each broad category (respecting hall filter)
  const categoryCounts = useMemo(() => {
    const counts: Record<BroadCategory, number> = {
      全部: 0,
      游戏: 0,
      日漫: 0,
      国创与动画: 0,
      小说与文学: 0,
      欧美影视漫: 0,
      特摄与舞台: 0,
      原创与企业: 0,
      虚拟与音乐: 0,
      综合与其他: 0,
    };
    for (const g of catalog) {
      if (hallFilter !== 'ALL' && !(g.hallCounts[hallFilter] && g.hallCounts[hallFilter]! > 0)) continue;
      counts['全部'] += 1;
      counts[g.broadCat] += 1;
    }
    return counts;
  }, [catalog, hallFilter]);

  const visibleCatalog = useMemo(
    () => filterIpCatalog(catalog, { category, hall: hallFilter, filterText, sortBy }),
    [catalog, category, hallFilter, filterText, sortBy]
  );

  // If user types a booth code (e.g. "k16", "二馆k16", "捌辛78") directly in the IP filter box, surface direct booth hits
  const directBoothHits = useMemo(
    () => (filterText.trim() ? matchBoothCodesDirect(filterText, booths, sections, hallFilter, 20) : []),
    [filterText, booths, sections, hallFilter]
  );

  // Compute all booths matching currently selected IPs + sub-sections (+ hallFilter)
  const matchedBooths = useMemo(() => {
    const activeSecSet = new Set<number>(selectedSectionIndices);
    if (selectedIpIds.size > 0) {
      for (const g of catalog) {
        if (selectedIpIds.has(g.id)) {
          for (const s of g.sections) activeSecSet.add(s.index);
        }
      }
    }
    if (activeSecSet.size === 0) return [];
    const list: CompactBooth[] = [];
    for (const b of booths) {
      if (hallFilter !== 'ALL' && b.h !== hallFilter) continue;
      if (activeSecSet.has(b.si)) list.push(b);
    }
    list.sort(compareBoothCode);
    return list;
  }, [catalog, booths, selectedIpIds, selectedSectionIndices, hallFilter]);

  const hasSelection = selectedIpIds.size > 0 || selectedSectionIndices.size > 0;

  // Precompute inline booths for currently expanded IP in natural physical booth order
  const expandedIpBooths = useMemo(() => {
    if (!expandedIpId) return [];
    const grp = catalog.find((g) => g.id === expandedIpId);
    if (!grp) return [];
    const secSet =
      expandedSubSecIdx === 'ALL'
        ? new Set(grp.sections.map((x) => x.index))
        : new Set([expandedSubSecIdx]);
    return booths
      .filter((b) => secSet.has(b.si) && (hallFilter === 'ALL' || b.h === hallFilter))
      .sort(compareBoothCode);
  }, [expandedIpId, expandedSubSecIdx, catalog, booths, hallFilter]);

  const matchedResetKey = useMemo(
    () =>
      `${hallFilter}|${Array.from(selectedIpIds).sort().join(',')}|${Array.from(selectedSectionIndices)
        .sort((a, b) => a - b)
        .join(',')}`,
    [hallFilter, selectedIpIds, selectedSectionIndices]
  );

  const expandedResetKey = `${hallFilter}|${expandedIpId ?? ''}|${expandedSubSecIdx}`;

  const {
    items: sortedMatchedBooths,
    liveHeat: heatSnapshot,
    hasPendingReorder: hasMatchedHeatReorder,
    applyLiveOrder: applyMatchedLiveHeatOrder,
  } = useStableHeatSortedBooths(
    matchedBooths,
    getCompactBoothCode,
    boothSortByHeat,
    matchedResetKey
  );

  const {
    items: sortedExpandedIpBooths,
    hasPendingReorder: hasExpandedHeatReorder,
    applyLiveOrder: applyExpandedLiveHeatOrder,
  } = useStableHeatSortedBooths(
    expandedIpBooths,
    getCompactBoothCode,
    boothSortByHeat,
    expandedResetKey
  );

  useEffect(() => {
    setBoothPageLimit(36);
  }, [selectedIpIds, selectedSectionIndices, hallFilter, boothSortByHeat]);

  useEffect(() => {
    setInlineLimit(24);
  }, [expandedIpId, expandedSubSecIdx, hallFilter, boothSortByHeat]);

  // Background heat prefetch when user turns on "按热度"
  useEffect(() => {
    if (!boothSortByHeat) return;
    if (viewMode === 'booths' && matchedBooths.length > 0) {
      return prefetchBoothHeats(matchedBooths, matchedBooths.length);
    }
    if (expandedIpBooths.length > 0) {
      return prefetchBoothHeats(expandedIpBooths, expandedIpBooths.length);
    }
    return undefined;
  }, [boothSortByHeat, viewMode, matchedBooths, expandedIpBooths]);

  const toggleExpandIp = (id: string) => {
    if (expandedIpId === id) {
      setExpandedIpId(null);
    } else {
      setExpandedIpId(id);
      setExpandedSubSecIdx('ALL');
      setInlineLimit(24);
    }
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Selected IP / Section Active Filter Sticky Banner */}
      {hasSelection && (
        <div className="rounded-xl border border-sky-300 bg-sky-50 p-3 dark:border-sky-500/40 dark:bg-sky-950/35 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-bold text-sky-900 dark:text-sky-200">
              <Filter className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              已筛中 {matchedBooths.length} 个摊位
            </div>
            <button
              type="button"
              onClick={() => {
                onClearSelection();
                setViewMode('ips');
              }}
              className="text-[11px] font-semibold text-rose-600 hover:underline dark:text-rose-300"
            >
              清空已选
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {Array.from(selectedIpIds).map((id) => (
              <button
                key={`ip-${id}`}
                type="button"
                onClick={() => onToggleIp(id)}
                className="inline-flex items-center gap-1 rounded-full bg-sky-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
              >
                {id}
                <X className="h-3 w-3" />
              </button>
            ))}
            {Array.from(selectedSectionIndices).map((si) => {
              const sec = sections[si];
              if (!sec) return null;
              return (
                <button
                  key={`sec-${si}`}
                  type="button"
                  onClick={() => onToggleSection(si)}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-600 px-2.5 py-0.5 text-[11px] font-semibold text-white hover:bg-amber-700 dark:bg-amber-400 dark:text-slate-950"
                >
                  {sec.raw || sec.ip}
                  <X className="h-3 w-3" />
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-1.5 pt-0.5">
            <button
              type="button"
              onClick={() => setViewMode(viewMode === 'booths' ? 'ips' : 'booths')}
              className="rounded-lg border border-sky-300 bg-white px-2.5 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-slate-900 dark:text-sky-200 dark:hover:bg-slate-800"
            >
              {viewMode === 'booths' ? '返回继续选 IP' : `查看筛出的 ${matchedBooths.length} 摊`}
            </button>
            <button
              type="button"
              onClick={() => {
                const uniqueHalls = new Set(matchedBooths.map((b) => b.h));
                onOpenMapWithFilter(uniqueHalls.size === 1 ? Array.from(uniqueHalls)[0] : null);
              }}
              className="rounded-lg bg-sky-600 px-2.5 py-1.5 text-xs font-bold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400"
            >
              在地图高亮查看
            </button>
          </div>
        </div>
      )}

      {/* Search within ALL IPs + Sort */}
      <div className="flex gap-1.5">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
          <input
            type="text"
            value={filterText}
            onChange={(e) => setFilterText(e.target.value)}
            placeholder={`搜全部 ${catalog.length} 个 IP 或摊位号（如 k16、二馆k16、银魂）...`}
            className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100 dark:placeholder:text-slate-500"
          />
          {filterText && (
            <button
              type="button"
              onClick={() => setFilterText('')}
              className="absolute right-2.5 top-2 text-slate-400 hover:text-slate-700 dark:hover:text-white"
              aria-label="清空IP过滤词"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSortBy((s) => (s === 'count' ? 'name' : 'count'))}
          className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-white px-2.5 py-2 text-[11px] font-semibold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200"
          title="切换排序方式"
        >
          <ArrowUpDown className="h-3.5 w-3.5" />
          {sortBy === 'count' ? '按摊数' : 'A-Z'}
        </button>
      </div>

      {/* Hall Filter Row */}
      <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
        {HALL_LIST.map((hk) => {
          const active = hallFilter === hk;
          return (
            <button
              key={hk}
              type="button"
              onClick={() => onChangeHallFilter(hk)}
              className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition border ${
                active
                  ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500/25 dark:text-sky-200'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-slate-700/80 dark:bg-slate-800/60 dark:text-slate-300 dark:hover:text-white'
              }`}
            >
              {hk === 'ALL' ? '全馆' : `${HALL_BY_KEY[hk].shortLabel}(${hk})`}
            </button>
          );
        })}
      </div>

      {/* Broad Category Pills */}
      <div className="flex flex-wrap gap-1.5">
        {BROAD_CATEGORIES.map((cat) => {
          const active = category === cat;
          const cnt = categoryCounts[cat];
          if (cat !== '全部' && cnt === 0) return null;
          return (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition border ${
                active
                  ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                  : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
              }`}
            >
              {cat}
              <span className="ml-1 opacity-70">{cnt}</span>
            </button>
          );
        })}
      </div>

      {/* Mode Switch: Filtered Booth List/Grid vs Full IP Directory */}
      {viewMode === 'booths' && hasSelection ? (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap text-xs font-bold text-slate-700 dark:text-slate-200">
            <span>
              已筛摊位（共 {sortedMatchedBooths.length} 摊 · {boothSortByHeat ? '按热度↓' : '按摊号'}）
            </span>
            <div className="flex items-center gap-1.5 flex-wrap">
              <button
                type="button"
                onClick={() => setBoothSortByHeat((v) => !v)}
                className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-1 text-[10px] font-bold transition ${
                  boothSortByHeat
                    ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-200'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
                title="切换按 CPP 刊物热度从高到低排序（浏览中保持顺序锁定不跳动）"
              >
                <Flame className={`h-3 w-3 ${boothSortByHeat ? 'fill-amber-500 text-amber-500' : ''}`} />
                {boothSortByHeat ? '热度↓' : '按热度'}
              </button>
              {boothSortByHeat && hasMatchedHeatReorder && (
                <button
                  type="button"
                  onClick={applyMatchedLiveHeatOrder}
                  className="inline-flex items-center gap-0.5 rounded-lg border border-sky-400 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-800 hover:bg-sky-100 active:scale-95 transition dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200"
                  title="已拉取到新的实时热度，点击按最新热度重新排序"
                >
                  <RefreshCw className="h-2.5 w-2.5" />
                  有更新·重排
                </button>
              )}
              <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                <button
                  type="button"
                  onClick={() => setBoothDisplayMode('grid')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold ${
                    boothDisplayMode === 'grid'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <LayoutGrid className="h-3 w-3" />
                  宫格
                </button>
                <button
                  type="button"
                  onClick={() => setBoothDisplayMode('list')}
                  className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-bold ${
                    boothDisplayMode === 'list'
                      ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  <List className="h-3 w-3" />
                  列表
                </button>
              </div>
              <button
                type="button"
                onClick={() => onOpenCoverGallery('已筛全部 IP', matchedBooths)}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[10px] font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
              >
                <Maximize2 className="h-3 w-3" />
                大宫格
              </button>
              <button
                type="button"
                onClick={() => setViewMode('ips')}
                className="text-[11px] text-sky-600 hover:underline dark:text-sky-400"
              >
                ← 目录
              </button>
            </div>
          </div>

          {boothDisplayMode === 'grid' ? (
            <BoothCoverGrid
              booths={sortedMatchedBooths.slice(0, boothPageLimit)}
              sections={sections}
              commercialExtra={commercialExtra}
              cp33Samples={cp33Samples}
              boothPromos={boothPromos}
              routeBoothSet={routeBoothSet}
              heatSnapshot={heatSnapshot}
              layout="sidebar"
              showInlineRotateBar
              onOpenBooth={onLocateBooth}
              onOpenWorkPreview={onOpenWorkPreview}
              onToggleRoute={onToggleBoothInRoute}
            />
          ) : (
            sortedMatchedBooths.slice(0, boothPageLimit).map((booth) => {
              const sec = sections[booth.si];
              const added = routeBoothSet.has(booth.c);
              const heat = heatSnapshot[booth.c.toUpperCase()];
              return (
                <div
                  key={booth.c}
                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 shadow-xs hover:border-sky-400 transition dark:border-slate-700/80 dark:bg-slate-800/75"
                >
                  <button
                    type="button"
                    onClick={() => onLocateBooth(booth)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-rose-100 px-1.5 py-0.5 text-xs font-black text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                        {booth.c}
                      </span>
                      {typeof heat === 'number' && heat > 0 && (
                        <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-[10px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                          <Flame className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                          {formatHeatCount(heat)}
                        </span>
                      )}
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {booth.sn || booth.cn || booth.c}
                      </span>
                    </div>
                    <div className="mt-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300 truncate">
                      {sec?.ip} {sec?.raw ? `· ${sec.raw}` : ''}
                    </div>
                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                      {translateBoothCode(booth.c, booth.h)}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onToggleBoothInRoute(booth)}
                    className={`shrink-0 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                      added
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
                        : 'bg-slate-100 text-slate-700 hover:bg-sky-600 hover:text-white dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-sky-500 dark:hover:text-slate-950'
                    }`}
                  >
                    {added ? '已在路线' : '+路线'}
                  </button>
                </div>
              );
            })
          )}
          <InfiniteScrollSentinel
            hasMore={sortedMatchedBooths.length > boothPageLimit}
            itemCount={Math.min(boothPageLimit, sortedMatchedBooths.length)}
            onLoadMore={() => setBoothPageLimit((n) => n + 36)}
            label={`下滑自动加载更多摊位（已显示 ${Math.min(boothPageLimit, sortedMatchedBooths.length)} / ${sortedMatchedBooths.length} 摊）`}
          />
        </div>
      ) : (
        <div className="space-y-2">
          {directBoothHits.length > 0 && (
            <div className="space-y-1.5 rounded-xl border border-rose-200 bg-rose-50/50 p-2.5 dark:border-rose-500/30 dark:bg-rose-950/20">
              <div className="flex items-center justify-between text-[11px] font-bold text-rose-700 dark:text-rose-300">
                <span>直达匹配摊位（共 {directBoothHits.length} 摊 · 点击直达精图）</span>
              </div>
              <div className="space-y-1.5">
                {directBoothHits.map(({ booth, section, matchedReason }) => {
                  const added = routeBoothSet.has(booth.c);
                  return (
                    <div
                      key={booth.c}
                      className="flex items-center gap-2 rounded-lg border border-slate-200 bg-white p-2 shadow-xs hover:border-sky-400 transition dark:border-slate-700/80 dark:bg-slate-800/85"
                    >
                      <button
                        type="button"
                        onClick={() => onLocateBooth(booth)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="rounded bg-rose-100 px-1.5 py-0.5 text-xs font-black text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                            {booth.c}
                          </span>
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                            {HALL_BY_KEY[booth.h].shortLabel}
                          </span>
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {booth.sn || booth.cn || booth.c}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-sky-700 dark:text-sky-300/90 truncate">
                          {section?.ip || '未分类'} · {matchedReason}
                        </div>
                        <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                          {translateBoothCode(booth.c, booth.h)}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleBoothInRoute(booth)}
                        className={`shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                          added
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/40'
                            : 'bg-slate-100 text-slate-700 hover:bg-sky-600 hover:text-white dark:bg-slate-700 dark:text-slate-200 dark:hover:bg-sky-500 dark:hover:text-slate-950'
                        }`}
                      >
                        {added ? '已在路线' : '+路线'}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {visibleCatalog.length > 0 && (
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                当前显示 <b className="text-slate-800 dark:text-slate-100">{visibleCatalog.length}</b> 个 IP（支持多选勾选联合筛摊位）
              </span>
            </div>
          )}

          {visibleCatalog.map((group) => {
            const isChecked = selectedIpIds.has(group.id);
            const isExpanded = expandedIpId === group.id;
            const displayCount =
              hallFilter === 'ALL' ? group.totalCount : group.hallCounts[hallFilter] || 0;
            const jargonDiff = group.rawPrefixes.filter((p) => p && !group.ip.includes(p));

            return (
              <div
                key={group.id}
                className={`rounded-xl border transition ${
                  isChecked
                    ? 'border-sky-500 bg-sky-50/70 dark:border-sky-400 dark:bg-sky-950/30'
                    : 'border-slate-200 bg-white dark:border-slate-700/80 dark:bg-slate-800/65'
                }`}
              >
                <div className="flex items-start gap-2 p-2.5">
                  {/* Multi-select checkbox */}
                  <button
                    type="button"
                    onClick={() => onToggleIp(group.id)}
                    aria-label={`选择筛选 ${group.ip}`}
                    aria-pressed={isChecked}
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
                      isChecked
                        ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-400 dark:text-slate-950'
                        : 'border-slate-300 bg-white hover:border-sky-500 dark:border-slate-600 dark:bg-slate-900'
                    }`}
                  >
                    {isChecked && <Check className="h-3.5 w-3.5 stroke-[3]" />}
                  </button>

                  {/* Main IP Info (click expands sub-streets & booths directly inline) */}
                  <button
                    type="button"
                    onClick={() => toggleExpandIp(group.id)}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span
                        className="inline-block h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: group.color }}
                      />
                      <span className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {group.ip}
                      </span>
                      <span className="rounded-full bg-slate-100 px-1.5 py-0.5 text-[10px] font-bold text-slate-700 dark:bg-slate-700 dark:text-sky-200">
                        {displayCount} 摊
                      </span>
                    </div>

                    {jargonDiff.length > 0 && (
                      <div className="mt-0.5 text-[10px] text-amber-700 dark:text-amber-300/90 truncate">
                        官方黑话：{jargonDiff.join(' / ')}
                      </div>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-1 text-[10px]">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-600 dark:bg-slate-700/80 dark:text-slate-300">
                        {group.broadCat}
                      </span>
                      {group.halls.map((h) => (
                        <span
                          key={h}
                          className="rounded bg-emerald-50 px-1.5 py-0.5 font-medium text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"
                        >
                          {HALL_BY_KEY[h].shortLabel} {group.hallCounts[h]}摊
                        </span>
                      ))}
                      {group.sections.length > 1 && (
                        <span className="text-slate-400 dark:text-slate-400">
                          · {group.sections.length} 个细分街道
                        </span>
                      )}
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => toggleExpandIp(group.id)}
                    className="mt-0.5 inline-flex items-center gap-0.5 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[10px] font-bold text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                    aria-label={isExpanded ? '收起摊位列表' : '展开查看摊位列表'}
                  >
                    {isExpanded ? '收起' : '看摊'}
                    {isExpanded ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
                  </button>
                </div>

                {/* Expanded Inline Booths & Sub-Street Filter */}
                {isExpanded && (
                  <div className="border-t border-slate-200/80 bg-slate-50/80 px-3 py-2.5 space-y-2.5 rounded-b-xl dark:border-slate-700/70 dark:bg-slate-900/60">
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          if (!isChecked) onToggleIp(group.id);
                          onOpenMapWithFilter(group.halls.length === 1 ? group.halls[0] : null);
                        }}
                        className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-bold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                      >
                        <MapPin className="h-3 w-3" />
                        地图高亮这 {displayCount} 摊
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenCoverGallery(group.ip, expandedIpBooths)}
                        className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                      >
                        <LayoutGrid className="h-3 w-3" />
                        全屏首图宫格 ({expandedIpBooths.length}摊)
                      </button>
                      <button
                        type="button"
                        onClick={() => onAddIpCentroidToRoute(group)}
                        className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                      >
                        <Plus className="h-3 w-3" />
                        加主区进路线
                      </button>
                    </div>

                    {/* Sub-street filter chips (when IP has multiple streets) */}
                    {group.sections.length > 1 && (
                      <div className="space-y-1">
                        <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400">
                          细分街道/CP（点按筛选下方摊位，勾框可联合高亮）：
                        </div>
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setExpandedSubSecIdx('ALL');
                              setInlineLimit(25);
                            }}
                            className={`rounded-md px-2 py-0.5 text-[10px] font-bold border transition ${
                              expandedSubSecIdx === 'ALL'
                                ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                                : 'border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                          >
                            全部({displayCount})
                          </button>
                          {group.sections.map(({ index, section }) => {
                            const secChecked = selectedSectionIndices.has(index);
                            const activeSub = expandedSubSecIdx === index;
                            return (
                              <div
                                key={section.raw || index}
                                className={`inline-flex items-center rounded-md border overflow-hidden text-[10px] ${
                                  activeSub
                                    ? 'border-sky-600 bg-sky-50 dark:border-sky-400 dark:bg-sky-950/60'
                                    : 'border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => onToggleSection(index)}
                                  aria-label={`选择筛选专区 ${section.raw || section.ip}`}
                                  aria-pressed={secChecked}
                                  className={`flex h-5 w-5 items-center justify-center border-r border-slate-200 dark:border-slate-700 ${
                                    secChecked
                                      ? 'bg-amber-400 text-slate-950'
                                      : 'text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-700'
                                  }`}
                                >
                                  {secChecked && <Check className="h-3 w-3 stroke-[3]" />}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedSubSecIdx(index);
                                    setInlineLimit(25);
                                  }}
                                  className="px-1.5 py-0.5 font-semibold text-slate-700 dark:text-slate-200 max-w-[155px] truncate"
                                  title={`${section.raw}：${section.plain}`}
                                >
                                  {formatSubSectionLabel(section)}
                                  <span className="ml-0.5 opacity-70">({section.count})</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Direct Inline Booth Cover Grid / Ordered List right inside this IP card! */}
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-1.5 flex-wrap">
                        <span className="text-[10px] font-bold text-slate-600 dark:text-slate-300">
                          旗下摊位（共 {sortedExpandedIpBooths.length} 摊 · {boothSortByHeat ? '按热度↓' : '按摊号'}）：
                        </span>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setBoothSortByHeat((v) => !v)}
                            className={`inline-flex items-center gap-0.5 rounded-md border px-1.5 py-0.5 text-[10px] font-bold transition ${
                              boothSortByHeat
                                ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-200'
                                : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                            }`}
                            title="切换按 CPP 刊物热度从高到低排序（浏览中保持顺序锁定不跳动）"
                          >
                            <Flame className={`h-2.5 w-2.5 ${boothSortByHeat ? 'fill-amber-500 text-amber-500' : ''}`} />
                            {boothSortByHeat ? '热度↓' : '按热度'}
                          </button>
                          {boothSortByHeat && hasExpandedHeatReorder && (
                            <button
                              type="button"
                              onClick={applyExpandedLiveHeatOrder}
                              className="inline-flex items-center gap-0.5 rounded-md border border-sky-400 bg-sky-50 px-1.5 py-0.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100 active:scale-95 transition dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200"
                              title="已拉取到新的实时热度，点击按最新热度重新排序"
                            >
                              <RefreshCw className="h-2.5 w-2.5" />
                              重排
                            </button>
                          )}
                          <div className="inline-flex rounded-md border border-slate-200 bg-white overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                            <button
                              type="button"
                              onClick={() => setBoothDisplayMode('grid')}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold ${
                                boothDisplayMode === 'grid'
                                  ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <LayoutGrid className="h-2.5 w-2.5" />
                              首图
                            </button>
                            <button
                              type="button"
                              onClick={() => setBoothDisplayMode('list')}
                              className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold ${
                                boothDisplayMode === 'list'
                                  ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              <List className="h-2.5 w-2.5" />
                              列表
                            </button>
                          </div>
                        </div>
                      </div>
                      <div ref={inlineScrollRef} className="max-h-[420px] overflow-y-auto pr-0.5 space-y-1.5">
                        {boothDisplayMode === 'grid' ? (
                          <BoothCoverGrid
                            booths={sortedExpandedIpBooths.slice(0, inlineLimit)}
                            sections={sections}
                            commercialExtra={commercialExtra}
                            cp33Samples={cp33Samples}
                            boothPromos={boothPromos}
                            routeBoothSet={routeBoothSet}
                            heatSnapshot={heatSnapshot}
                            layout="sidebar"
                            showInlineRotateBar
                            onOpenBooth={onLocateBooth}
                            onOpenWorkPreview={onOpenWorkPreview}
                            onToggleRoute={onToggleBoothInRoute}
                          />
                        ) : (
                          sortedExpandedIpBooths.slice(0, inlineLimit).map((booth) => {
                            const added = routeBoothSet.has(booth.c);
                            const bSec = sections[booth.si];
                            const heat = heatSnapshot[booth.c.toUpperCase()];
                            return (
                              <div
                                key={booth.c}
                                className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2 py-1.5 hover:border-sky-400 transition dark:border-slate-700/80 dark:bg-slate-800/80"
                              >
                                <button
                                  type="button"
                                  onClick={() => onLocateBooth(booth)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-black text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                      {booth.c}
                                    </span>
                                    {typeof heat === 'number' && heat > 0 && (
                                      <span className="inline-flex items-center gap-0.5 rounded bg-amber-100 px-1 py-0.5 text-[9px] font-bold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                                        <Flame className="h-2.5 w-2.5 fill-amber-500 text-amber-500" />
                                        {formatHeatCount(heat)}
                                      </span>
                                    )}
                                    <span className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                                      {booth.sn || booth.cn || booth.c}
                                    </span>
                                  </div>
                                  <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                    {HALL_BY_KEY[booth.h].shortLabel}
                                    {booth.cn && booth.cn !== booth.sn ? ` · 社团:${booth.cn}` : ''}
                                    {bSec?.raw && bSec.raw.includes('-') ? ` · ${bSec.raw.split('-').slice(1).join('-')}` : ''}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onToggleBoothInRoute(booth)}
                                  className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold transition ${
                                    added
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                      : 'bg-slate-100 text-slate-700 hover:bg-sky-600 hover:text-white dark:bg-slate-700 dark:text-slate-200'
                                  }`}
                                >
                                  {added ? '已加' : '+路线'}
                                </button>
                              </div>
                            );
                          })
                        )}
                        <InfiniteScrollSentinel
                          hasMore={sortedExpandedIpBooths.length > inlineLimit}
                          itemCount={Math.min(inlineLimit, sortedExpandedIpBooths.length)}
                          onLoadMore={() => setInlineLimit((n) => n + 24)}
                          scrollRootRef={inlineScrollRef}
                          rootMargin="200px 0px"
                          label={`下滑自动展开更多（还有 ${sortedExpandedIpBooths.length - inlineLimit} 摊）`}
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {visibleCatalog.length === 0 && directBoothHits.length === 0 && (
            <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
              当前分类/展馆下没有匹配的 IP 或摊位号，试试切回「全馆」或「全部」分类。
            </div>
          )}
        </div>
      )}
    </div>
  );
};
