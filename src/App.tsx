import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Compass,
  Download,
  Filter,
  Flame,
  Gift,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  List,
  Loader2,
  Map as MapIcon,
  MapPin,
  Maximize2,
  Megaphone,
  Monitor,
  Moon,
  Navigation,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import type {
  ActivityItem,
  ArrivalOrigin,
  BoothPromosData,
  CommercialExtraData,
  CompactBooth,
  Cp33SamplesData,
  EntryTicketMode,
  HallKey,
  LiveSearchWork,
  LiveVenueNotice,
  ObstacleRect,
  RouteStartPoint,
  RouteStop,
  SectionInfo,
  ServicePoint,
  ThemeAliasesData,
} from './types';
import { optimizeCoverThumb } from './lib/imageUrl';
import {
  prefetchBoothHeats,
  seedBoothPeakHeats,
  useStableHeatSortedBooths,
} from './lib/boothHeatCache';
import { formatHeatCount } from './lib/workHeatCache';
import { useBoothSortByHeat, useLiveSearchOrderBy } from './lib/sortPrefs';
import { InfiniteScrollSentinel } from './components/InfiniteScrollSentinel';
import { buildSearchIndex, compareBoothCode, QUICK_IP_CHIPS, runSearch } from './lib/jargon';
import {
  buildIpCatalog,
  formatSubSectionLabel,
  isSyntheticSectionRaw,
  type IpGroup,
} from './lib/ipCatalog';
import { HALL_BY_KEY, translateBoothCode } from './lib/venue';
import { planRoute } from './lib/routing';
import { decodePlanHash, parseBackupInput, type DecodedPlan } from './lib/planSync';
import { useTheme } from './lib/theme';
import { CloverMap } from './components/CloverMap';
import { HallCanvasMap } from './components/HallCanvasMap';
import { BoothDetailSheet } from './components/BoothDetailSheet';
import { RoutePanel } from './components/RoutePanel';
import { JargonGlossary } from './components/JargonGlossary';
import { ComicPreviewModal } from './components/ComicPreviewModal';
import { ActivitiesPanel } from './components/ActivitiesPanel';
import { IpFilterExplorer } from './components/IpFilterExplorer';
import { OfficialGuidesModal } from './components/OfficialGuidesModal';
import { WorkDetailModal } from './components/WorkDetailModal';
import { BoothCoverGalleryModal, BoothCoverGrid } from './components/BoothCoverGrid';
import { CartPreviewModal, type CartMetaPatch } from './components/CartPreviewModal';
import { APP_CHANGELOG, APP_VERSION, APP_VERSION_STORAGE_KEY } from './lib/version';
import type { LiveWork } from './types';

type SidebarTab = 'ips' | 'search' | 'route' | 'jargon' | 'activities';

const getSearchHitBoothCode = (hit: { booth: CompactBooth }) => hit.booth.c;

const STORAGE_STOPS_KEY = 'cp33_route_stops_v1';
const STORAGE_ENTRY_KEY = 'cp33_entry_mode_v1';
const STORAGE_ROUTE_START_KEY = 'cp33_route_start_v1';
const STORAGE_ARRIVAL_ORIGIN_KEY = 'cp33_arrival_origin_v1';
const STORAGE_IPS_KEY = 'cp33_selected_ips_v1';
const STORAGE_SECS_KEY = 'cp33_selected_secs_v1';

export default function App() {
  const { preference: themePref, resolved: resolvedTheme, cyclePreference } = useTheme();

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionInfo[]>([]);
  const [booths, setBooths] = useState<CompactBooth[]>([]);
  const [obstacles, setObstacles] = useState<ObstacleRect[]>([]);
  const [services, setServices] = useState<ServicePoint[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [commercialExtra, setCommercialExtra] = useState<CommercialExtraData | null>(null);
  const [cp33Samples, setCp33Samples] = useState<Cp33SamplesData | null>(null);
  const [boothPromos, setBoothPromos] = useState<BoothPromosData | null>(null);
  const [themeAliases, setThemeAliases] = useState<ThemeAliasesData | null>(null);
  const [venueLive, setVenueLive] = useState<LiveVenueNotice | null>(null);
  const [venueNoticeDismissed, setVenueNoticeDismissed] = useState(false);

  // Live full-exhibition CP33 works / freebies search (/api/search-works)
  const [liveSearchWorks, setLiveSearchWorks] = useState<LiveSearchWork[]>([]);
  const [liveSearchTotal, setLiveSearchTotal] = useState(0);
  const [liveSearchPage, setLiveSearchPage] = useState(1);
  const [liveSearchHasMore, setLiveSearchHasMore] = useState(false);
  const [liveSearchLoading, setLiveSearchLoading] = useState(false);
  const [liveSearchLoadingMore, setLiveSearchLoadingMore] = useState(false);
  const [liveSearchLoadMoreError, setLiveSearchLoadMoreError] = useState(false);
  const [liveSearchOrderBy, setLiveSearchOrderBy] = useLiveSearchOrderBy();
  const liveSearchSeqRef = useRef(0);

  // Default to full All-IP explorer so users can immediately filter across ALL IPs
  const [tab, setTab] = useState<SidebarTab>('ips');
  const [mobilePane, setMobilePane] = useState<'panel' | 'map'>('panel');
  // Collapsible sidebar for iPad & PC users who want full-screen map
  const [sidebarOpen, setSidebarOpen] = useState(true);

  const [query, setQuery] = useState('');
  const [hallFilter, setHallFilter] = useState<HallKey | 'ALL'>('ALL');
  const [selectedIpIds, setSelectedIpIds] = useState<Set<string>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_IPS_KEY);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set(arr.filter((x) => typeof x === 'string'));
      }
    } catch {}
    return new Set();
  });
  const [selectedSectionIndices, setSelectedSectionIndices] = useState<Set<number>>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_SECS_KEY);
      if (saved) {
        const arr = JSON.parse(saved);
        if (Array.isArray(arr)) return new Set(arr.filter((x) => typeof x === 'number'));
      }
    } catch {}
    return new Set();
  });
  const [syncNotice, setSyncNotice] = useState<string | null>(null);

  const [activeHall, setActiveHall] = useState<HallKey | null>(null);
  const [selectedBooth, setSelectedBooth] = useState<CompactBooth | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ boothCode: string; seq: number } | null>(null);
  const [guidesOpen, setGuidesOpen] = useState(false);
  const [comicPreviewState, setComicPreviewState] = useState<{
    open: boolean;
    comicId?: number | null;
    initialQuery?: string;
  }>({ open: false });
  const [boothModalOpen, setBoothModalOpen] = useState(false);
  const [searchPreviewQueue, setSearchPreviewQueue] = useState<{
    works: LiveWork[];
    index: number;
    boothLabels: Array<string | undefined>;
    booths: Array<CompactBooth | undefined>;
  } | null>(null);
  const [expandedSearchIps, setExpandedSearchIps] = useState<Set<string>>(() => new Set());
  const [searchCardSubSec, setSearchCardSubSec] = useState<Record<string, number | 'ALL'>>({});
  const [searchBoothViewMode, setSearchBoothViewMode] = useState<'grid' | 'list'>('grid');
  const [searchBoothSortByHeat, setSearchBoothSortByHeat] = useBoothSortByHeat();
  const [searchBoothLimit, setSearchBoothLimit] = useState(36);
  const [coverGallery, setCoverGallery] = useState<{
    title: string;
    subtitle?: string;
    booths: CompactBooth[];
  } | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [changelogOpen, setChangelogOpen] = useState(false);
  const [swUpdateAvailable, setSwUpdateAvailable] = useState(false);
  const [lastClearedStops, setLastClearedStops] = useState<RouteStop[] | null>(null);
  const [showVersionBanner, setShowVersionBanner] = useState(() => {
    try {
      const seen = localStorage.getItem(APP_VERSION_STORAGE_KEY);
      return seen !== APP_VERSION;
    } catch {
      return false;
    }
  });
  const [installPrompt, setInstallPrompt] = useState<{
    prompt: () => Promise<void>;
    userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
  } | null>(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== 'undefined' ? !navigator.onLine : false
  );

  const searchInputRef = useRef<HTMLInputElement>(null);

  const [entryMode, setEntryMode] = useState<EntryTicketMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ENTRY_KEY);
      if (saved === 'regular' || saved === 'vip' || saved === 'coser') return saved;
    } catch {}
    return 'regular';
  });

  const [arrivalOrigin, setArrivalOrigin] = useState<ArrivalOrigin>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ARRIVAL_ORIGIN_KEY);
      if (saved === 'hongqiao' || saved === 'metro2' || saved === 'taxi') return saved;
    } catch {}
    return 'hongqiao';
  });

  const [routeStart, setRouteStart] = useState<RouteStartPoint>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ROUTE_START_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          if (
            parsed.kind === 'gate' &&
            (parsed.entryMode === 'regular' || parsed.entryMode === 'vip' || parsed.entryMode === 'coser')
          ) {
            return parsed as RouteStartPoint;
          }
          if (
            parsed.kind === 'hall' &&
            ['壹', '贰', '叁', '肆', '伍', '陆', '捌'].includes(parsed.hall)
          ) {
            return parsed as RouteStartPoint;
          }
          if (
            parsed.kind === 'booth' &&
            typeof parsed.boothCode === 'string' &&
            ['壹', '贰', '叁', '肆', '伍', '陆', '捌'].includes(parsed.hall) &&
            typeof parsed.x === 'number' &&
            typeof parsed.y === 'number'
          ) {
            return parsed as RouteStartPoint;
          }
        }
      }
      const savedEntry = localStorage.getItem(STORAGE_ENTRY_KEY);
      if (savedEntry === 'regular' || savedEntry === 'vip' || savedEntry === 'coser') {
        return { kind: 'gate', entryMode: savedEntry };
      }
    } catch {}
    return { kind: 'gate', entryMode: 'regular' };
  });

  const [routeStops, setRouteStops] = useState<RouteStop[]>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_STOPS_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ENTRY_KEY, entryMode);
    } catch {}
  }, [entryMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ARRIVAL_ORIGIN_KEY, arrivalOrigin);
    } catch {}
  }, [arrivalOrigin]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_ROUTE_START_KEY, JSON.stringify(routeStart));
    } catch {}
  }, [routeStart]);

  const handleChangeRouteStart = useCallback((nextStart: RouteStartPoint) => {
    setRouteStart(nextStart);
    if (nextStart.kind === 'gate') {
      setEntryMode(nextStart.entryMode);
    }
  }, []);

  const handleChangeEntryMode = useCallback((nextMode: EntryTicketMode) => {
    setEntryMode(nextMode);
    setRouteStart({ kind: 'gate', entryMode: nextMode });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_STOPS_KEY, JSON.stringify(routeStops));
    } catch {}
  }, [routeStops]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_IPS_KEY, JSON.stringify(Array.from(selectedIpIds)));
    } catch {}
  }, [selectedIpIds]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SECS_KEY, JSON.stringify(Array.from(selectedSectionIndices)));
    } catch {}
  }, [selectedSectionIndices]);

  // PWA install prompt (Chrome/Edge/Android) + offline network indicator
  useEffect(() => {
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallPrompt(e as unknown as {
        prompt: () => Promise<void>;
        userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
      });
    };
    const onInstalled = () => setInstallPrompt(null);
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    const onSwUpdated = () => setSwUpdateAvailable(true);

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('cp33:sw-updated', onSwUpdated);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('cp33:sw-updated', onSwUpdated);
    };
  }, []);

  // PC keyboard shortcuts: '/' focus search, 'Escape' close booth detail
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && selectedBooth) {
        setSelectedBooth(null);
      } else if (
        e.key === '/' &&
        !(e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement)
      ) {
        e.preventDefault();
        setTab('search');
        setSidebarOpen(true);
        setMobilePane('panel');
        setTimeout(() => searchInputRef.current?.focus(), 40);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedBooth]);

  // Load static CP33 datasets
  useEffect(() => {
    let cancelled = false;
    Promise.all([
      fetch('/data/sections.json').then((r) => {
        if (!r.ok) throw new Error(`sections.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('/data/booths.json').then((r) => {
        if (!r.ok) throw new Error(`booths.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('/data/venue-extra.json').then((r) => {
        if (!r.ok) throw new Error(`venue-extra.json HTTP ${r.status}`);
        return r.json();
      }),
      fetch('/data/commercial-extra.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/data/cp33-samples.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/data/booth-promos.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/data/theme-aliases.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      fetch('/data/booth-heat.json')
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
    ])
      .then(([secData, boothData, extraData, comExtraData, samplesData, promosData, aliasesData, heatData]) => {
        if (cancelled) return;
        if (heatData?.byBooth && typeof heatData.byBooth === 'object') {
          seedBoothPeakHeats(heatData.byBooth);
        }
        setSections(secData);
        setBooths(boothData);
        setObstacles(extraData.obstacles || []);
        setServices(extraData.services || []);
        setActivities(extraData.activities || []);
        setCommercialExtra(comExtraData || null);
        setCp33Samples(samplesData || null);
        setBoothPromos(promosData || null);
        setThemeAliases(aliasesData || null);
        setLoading(false);
      })
      .catch((err) => {
        if (cancelled) return;
        setLoadError(err?.message || '地图数据加载失败');
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const searchIndex = useMemo(
    () => buildSearchIndex(sections, booths, cp33Samples, boothPromos, themeAliases),
    [sections, booths, cp33Samples, boothPromos, themeAliases]
  );

  // Fetch live public CP33 venue notice & hall gate status (60s edge-cached, non-fatal offline)
  useEffect(() => {
    let cancelled = false;
    fetch('/api/venue-live')
      .then((r) => (r.ok ? r.json() : null))
      .then((data: LiveVenueNotice | null) => {
        if (!cancelled && data?.ok) {
          setVenueLive(data);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  // Debounced live full-exhibition CP33 works/freebies search (/api/search-works)
  useEffect(() => {
    const q = query.trim();
    if (tab !== 'search' || !q || q.length > 60) {
      liveSearchSeqRef.current += 1;
      setLiveSearchWorks([]);
      setLiveSearchTotal(0);
      setLiveSearchPage(1);
      setLiveSearchHasMore(false);
      setLiveSearchLoading(false);
      setLiveSearchLoadingMore(false);
      return;
    }

    const seq = ++liveSearchSeqRef.current;
    const ctrl = new AbortController();
    setLiveSearchLoading(true);
    setLiveSearchLoadingMore(false);
    setLiveSearchLoadMoreError(false);
    setLiveSearchPage(1);
    setLiveSearchHasMore(false);
    const timer = window.setTimeout(() => {
      fetch(
        `/api/search-works?q=${encodeURIComponent(q)}&page=1&pageSize=20&orderBy=${liveSearchOrderBy}`,
        { signal: ctrl.signal }
      )
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (seq !== liveSearchSeqRef.current) return;
          if (data?.ok && Array.isArray(data.works)) {
            setLiveSearchWorks(data.works);
            setLiveSearchTotal(Number(data.total || data.works.length));
            setLiveSearchPage(1);
            setLiveSearchHasMore(Boolean(data.hasMore));
          } else {
            setLiveSearchWorks([]);
            setLiveSearchTotal(0);
            setLiveSearchHasMore(false);
          }
        })
        .catch(() => {
          if (seq !== liveSearchSeqRef.current) return;
          setLiveSearchWorks([]);
          setLiveSearchTotal(0);
          setLiveSearchHasMore(false);
        })
        .finally(() => {
          if (seq === liveSearchSeqRef.current) setLiveSearchLoading(false);
        });
    }, 340);

    return () => {
      window.clearTimeout(timer);
      ctrl.abort();
    };
  }, [tab, query, liveSearchOrderBy]);

  const resolveLiveWorkBooth = useCallback(
    (w: LiveSearchWork): CompactBooth | undefined => {
      const raw = (w.boothCode || '').trim().toUpperCase();
      if (raw) {
        const direct = searchIndex.boothByCode.get(raw);
        if (direct) return direct;
        const tokens = raw.match(/CP[ABCGS]\d{2}|[壹贰叁肆伍陆捌][A-Z甲乙丙丁戊己庚辛壬癸]\d{1,3}|创\d{1,3}|游[A-Z]?\d{1,3}/g);
        if (tokens) {
          for (const tok of tokens) {
            const hit = searchIndex.boothByCode.get(tok);
            if (hit) return hit;
          }
        }
      }
      return w.circleId ? searchIndex.boothByCircle.get(w.circleId) : undefined;
    },
    [searchIndex]
  );

  const loadMoreLiveSearchWorks = useCallback(async () => {
    const q = query.trim();
    if (!q || liveSearchLoading || liveSearchLoadingMore || !liveSearchHasMore) return;
    const nextPage = liveSearchPage + 1;
    const seq = liveSearchSeqRef.current;
    setLiveSearchLoadingMore(true);
    setLiveSearchLoadMoreError(false);
    try {
      const resp = await fetch(
        `/api/search-works?q=${encodeURIComponent(q)}&page=${nextPage}&pageSize=20&orderBy=${liveSearchOrderBy}`
      );
      const data = resp.ok ? await resp.json() : null;
      if (seq !== liveSearchSeqRef.current) return;
      if (data?.ok && Array.isArray(data.works)) {
        setLiveSearchWorks((prev) => {
          const seen = new Set(prev.map((x) => x.id));
          const merged = [...prev];
          for (const item of data.works as LiveSearchWork[]) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setLiveSearchPage(nextPage);
        setLiveSearchHasMore(Boolean(data.hasMore));
      } else {
        setLiveSearchLoadMoreError(true);
      }
    } catch {
      if (seq === liveSearchSeqRef.current) setLiveSearchLoadMoreError(true);
    } finally {
      if (seq === liveSearchSeqRef.current) setLiveSearchLoadingMore(false);
    }
  }, [query, liveSearchLoading, liveSearchLoadingMore, liveSearchHasMore, liveSearchPage, liveSearchOrderBy]);
  const ipCatalog = useMemo(() => buildIpCatalog(sections, booths), [sections, booths]);
  const validIpIdSet = useMemo(() => new Set(ipCatalog.map((g) => g.id)), [ipCatalog]);

  const applyImportedPlan = (
    imported: DecodedPlan,
    mode: 'merge' | 'replace',
    sourceLabel = '备份数据'
  ) => {
    setEntryMode(imported.entryMode);
    setRouteStart(imported.routeStart || { kind: 'gate', entryMode: imported.entryMode });

    if (mode === 'replace') {
      setRouteStops(imported.stops);
      setSelectedIpIds(new Set(imported.selectedIpIds));
      setSelectedSectionIndices(new Set(imported.selectedSectionIndices));
    } else {
      if (imported.stops.length > 0) {
        setRouteStops((prev) => {
          const byCode = new Map(prev.map((s) => [s.boothCode, s]));
          for (const incoming of imported.stops) {
            const existing = byCode.get(incoming.boothCode);
            if (existing) {
              const mergedWorks = Array.from(
                new Set([...(existing.wantedWorks || []), ...(incoming.wantedWorks || [])])
              );
              byCode.set(incoming.boothCode, {
                ...existing,
                done: existing.done || incoming.done,
                ...(mergedWorks.length > 0 ? { wantedWorks: mergedWorks } : {}),
              });
            } else {
              byCode.set(incoming.boothCode, incoming);
            }
          }
          return Array.from(byCode.values());
        });
      }
      if (imported.selectedIpIds.length > 0) {
        setSelectedIpIds((prev) => {
          const next = new Set(prev);
          for (const id of imported.selectedIpIds) next.add(id);
          return next;
        });
      }
      if (imported.selectedSectionIndices.length > 0) {
        setSelectedSectionIndices((prev) => {
          const next = new Set(prev);
          for (const idx of imported.selectedSectionIndices) next.add(idx);
          return next;
        });
      }
    }

    const parts: string[] = [];
    if (imported.stops.length > 0) parts.push(`${imported.stops.length} 个逛展摊位`);
    const favCount = imported.selectedIpIds.length + imported.selectedSectionIndices.length;
    if (favCount > 0) parts.push(`${favCount} 项 IP/专区收藏`);
    const skipNote = imported.skippedBooths > 0 ? `（跳过 ${imported.skippedBooths} 条无效摊号）` : '';
    const actionLabel = mode === 'replace' ? '覆盖还原' : '合并导入';
    setSyncNotice(
      `已从${sourceLabel}${actionLabel}${parts.length > 0 ? parts.join('、') : '配置'}，并自动保存到本机！${skipNote}`
    );
  };

  // Auto-import cross-device #plan=... sync link on initial load AND live hashchange
  useEffect(() => {
    if (loading || sections.length === 0 || booths.length === 0) return;

    const tryImportCurrentHash = () => {
      if (!window.location.hash.startsWith('#plan=')) return;
      const imported = decodePlanHash(
        window.location.hash,
        searchIndex.boothByCode,
        sections,
        validIpIdSet
      );
      if (
        imported &&
        (imported.stops.length > 0 ||
          imported.selectedIpIds.length > 0 ||
          imported.selectedSectionIndices.length > 0)
      ) {
        applyImportedPlan(imported, 'merge', '同步链接');
        setTab(imported.stops.length > 0 ? 'route' : 'ips');
        setSidebarOpen(true);
        setMobilePane('panel');
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
    };

    tryImportCurrentHash();
    window.addEventListener('hashchange', tryImportCurrentHash);
    return () => window.removeEventListener('hashchange', tryImportCurrentHash);
  }, [loading, sections, booths, searchIndex.boothByCode, validIpIdSet]);

  const searchResults = useMemo(
    () => runSearch(query, sections, booths, searchIndex, hallFilter),
    [query, sections, booths, searchIndex, hallFilter]
  );

  // Merge matched sub-sections belonging to the same IP into a single clean IP card in Search
  const groupedSearchIps = useMemo(() => {
    const byIp = new Map<
      string,
      {
        ip: string;
        topScore: number;
        matchedReason: string;
        plain: string;
        totalCount: number;
        halls: HallKey[];
        jargonNames: string[];
        samples: SectionInfo['samples'];
        items: Array<{ index: number; section: SectionInfo }>;
      }
    >();
    const hallOrder: HallKey[] = ['壹', '贰', '叁', '肆', '伍', '陆', '捌'];

    for (const hit of searchResults.sections) {
      const ipKey = hit.section.ip || hit.section.raw || `__sec_${hit.index}`;
      let grp = byIp.get(ipKey);
      if (!grp) {
        grp = {
          ip: ipKey,
          topScore: hit.score,
          matchedReason: hit.matchedReason,
          plain: hit.section.plain,
          totalCount: 0,
          halls: [],
          jargonNames: [],
          samples: [],
          items: [],
        };
        byIp.set(ipKey, grp);
      } else if (isSyntheticSectionRaw(grp.items[0]?.section.raw || '') && !isSyntheticSectionRaw(hit.section.raw)) {
        grp.plain = hit.section.plain;
      }

      grp.totalCount += hit.section.count;
      grp.items.push({ index: hit.index, section: hit.section });

      if (!isSyntheticSectionRaw(hit.section.raw)) {
        const prefix = hit.section.raw.split('-')[0].trim();
        if (prefix && !ipKey.includes(prefix) && !grp.jargonNames.includes(prefix)) {
          grp.jargonNames.push(prefix);
        }
      }
      for (const h of hit.section.halls) {
        if (!grp.halls.includes(h)) grp.halls.push(h);
      }
      for (const smp of hit.section.samples) {
        if (grp.samples.length < 4 && !grp.samples.some((x) => x.id === smp.id)) {
          grp.samples.push(smp);
        }
      }
    }

    const list = Array.from(byIp.values());
    for (const grp of list) {
      grp.halls.sort((a, b) => hallOrder.indexOf(a) - hallOrder.indexOf(b));
      grp.items.sort((a, b) => {
        const aSyn = isSyntheticSectionRaw(a.section.raw) ? 1 : 0;
        const bSyn = isSyntheticSectionRaw(b.section.raw) ? 1 : 0;
        if (aSyn !== bSyn) return aSyn - bSyn;
        return b.section.count - a.section.count;
      });
    }
    list.sort((a, b) => b.topScore - a.topScore || b.totalCount - a.totalCount);
    return list;
  }, [searchResults.sections]);

  // Unified map highlight set: respects multi-select IP/section filter OR active search query
  const highlightBoothCodes = useMemo(() => {
    const set = new Set<string>();

    // Priority 1: Multi-select IP / Sub-section filters
    if (selectedIpIds.size > 0 || selectedSectionIndices.size > 0) {
      const activeSecSet = new Set<number>(selectedSectionIndices);
      for (const g of ipCatalog) {
        if (selectedIpIds.has(g.id)) {
          for (const s of g.sections) activeSecSet.add(s.index);
        }
      }
      for (const b of booths) {
        if (hallFilter !== 'ALL' && b.h !== hallFilter) continue;
        if (activeSecSet.has(b.si)) set.add(b.c);
      }
      return set;
    }

    // Priority 2: Free-text search query
    if (query.trim()) {
      const strongSecIndices = new Set(
        searchResults.sections.filter((s) => s.score >= 70).map((s) => s.index)
      );
      if (strongSecIndices.size > 0) {
        for (const b of booths) {
          if (strongSecIndices.has(b.si) && (hallFilter === 'ALL' || b.h === hallFilter)) {
            set.add(b.c);
          }
        }
      }
      for (const hit of searchResults.booths) {
        set.add(hit.booth.c);
      }
    }
    return set;
  }, [selectedIpIds, selectedSectionIndices, ipCatalog, query, booths, searchResults, hallFilter]);

  const searchBoothResetKey = `${query.trim()}|${hallFilter}`;
  const {
    items: sortedSearchBooths,
    liveHeat: boothHeatSnapshot,
    hasPendingReorder: hasSearchHeatReorder,
    applyLiveOrder: applySearchLiveHeatOrder,
  } = useStableHeatSortedBooths(
    searchResults.booths,
    getSearchHitBoothCode,
    searchBoothSortByHeat,
    searchBoothResetKey
  );

  useEffect(() => {
    setSearchBoothLimit(36);
  }, [query, hallFilter, searchBoothSortByHeat]);

  useEffect(() => {
    if (tab !== 'search' || !searchBoothSortByHeat || searchResults.booths.length === 0) return;
    return prefetchBoothHeats(
      searchResults.booths.map((x) => x.booth),
      searchResults.booths.length
    );
  }, [tab, searchBoothSortByHeat, searchResults.booths]);

  const plannedRoute = useMemo(
    () => planRoute(routeStops, entryMode, routeStart),
    [routeStops, entryMode, routeStart]
  );

  const findBoothByCodeInput = useCallback(
    (rawInput: string): CompactBooth | null => {
      const trimmed = rawInput.trim().toUpperCase().replace(/\s+/g, '');
      if (!trimmed) return null;
      const exact = searchIndex.boothByCode.get(trimmed);
      if (exact) return exact;
      // Support Chinese hall prefixes like 二馆K16 / 2.1馆K16 / 2馆K16
      const aliasMap: Record<string, HallKey> = {
        '1.1馆': '壹', '1.1H': '壹', '1馆': '壹', '一馆': '壹', '同人壹': '壹',
        '2.1馆': '贰', '2.1H': '贰', '2馆': '贰', '二馆': '贰', '同人贰': '贰',
        '3.1馆': '叁', '3.1H': '叁', '3馆': '叁', '三馆': '叁', '同人叁': '叁',
        '4.1馆': '肆', '4.1H': '肆', '4馆': '肆', '四馆': '肆', '同人肆': '肆',
        '5.1馆': '伍', '5.1H': '伍', '5馆': '伍', '五馆': '伍', '企业伍': '伍',
        '6.1馆': '陆', '6.1H': '陆', '6馆': '陆', '六馆': '陆', '企业陆': '陆',
        '8.1馆': '捌', '8.1H': '捌', '8馆': '捌', '八馆': '捌', '同人捌': '捌',
      };
      for (const [prefix, hk] of Object.entries(aliasMap)) {
        if (trimmed.startsWith(prefix)) {
          const rest = trimmed.slice(prefix.length);
          const candidate = searchIndex.boothByCode.get(`${hk}${rest}`);
          if (candidate) return candidate;
        }
      }
      // Fallback to top booth hit from runSearch
      const res = runSearch(rawInput, sections, booths, searchIndex, 'ALL');
      return res.booths[0]?.booth || null;
    },
    [searchIndex, sections, booths]
  );

  const setBoothAsRouteStart = useCallback((booth: CompactBooth) => {
    setRouteStart({
      kind: 'booth',
      boothCode: booth.c,
      hall: booth.h,
      x: booth.x + booth.w / 2,
      y: booth.y + booth.ht / 2,
      label: booth.sn || booth.cn || undefined,
    });
    setSyncNotice(
      `已将 ${booth.c}（${HALL_BY_KEY[booth.h].shortLabel}）设为出发起点，路线已自动重排！`
    );
  }, []);
  const routeBoothSet = useMemo(() => new Set(routeStops.map((s) => s.boothCode)), [routeStops]);
  const routeStopByCode = useMemo(
    () => new Map(routeStops.map((s) => [s.boothCode, s])),
    [routeStops]
  );

  // Ordered booth navigation queue for rapid Prev/Next booth jumping ([ / ] or inside WorkDetailModal)
  const navBoothList = useMemo(() => {
    let list: CompactBooth[];
    if (highlightBoothCodes.size > 0) {
      list = booths.filter((b) => highlightBoothCodes.has(b.c));
    } else {
      const targetHall = activeHall || selectedBooth?.h;
      list = targetHall ? booths.filter((b) => b.h === targetHall) : booths.slice();
    }
    return list.sort(compareBoothCode);
  }, [booths, highlightBoothCodes, activeHall, selectedBooth?.h]);

  const navBoothIndex = useMemo(() => {
    if (!selectedBooth) return -1;
    return navBoothList.findIndex((b) => b.c === selectedBooth.c);
  }, [navBoothList, selectedBooth]);

  const anyModalOpen =
    guidesOpen ||
    boothModalOpen ||
    Boolean(searchPreviewQueue) ||
    Boolean(coverGallery) ||
    cartOpen ||
    changelogOpen;

  const addBoothToRoute = useCallback(
    (booth: CompactBooth) => {
      setRouteStops((prev) => {
        if (prev.some((s) => s.boothCode === booth.c)) return prev;
        const sec = sections[booth.si];
        return [
          ...prev,
          {
            id: `${booth.c}-${Date.now()}`,
            boothCode: booth.c,
            hall: booth.h,
            shopName: booth.sn,
            circleName: booth.cn,
            sectionRaw: sec?.raw || '',
            sectionPlain: sec?.plain || '',
            ip: sec?.ip || sec?.raw || booth.c,
            x: booth.x + booth.w / 2,
            y: booth.y + booth.ht / 2,
            done: false,
          },
        ];
      });
    },
    [sections]
  );

  const toggleBoothInRoute = useCallback(
    (booth: CompactBooth) => {
      if (routeBoothSet.has(booth.c)) {
        setRouteStops((prev) => prev.filter((s) => s.boothCode !== booth.c));
      } else {
        addBoothToRoute(booth);
      }
    },
    [routeBoothSet, addBoothToRoute]
  );

  // Called from WorkDetailModal ("加入逛摊" / "记下这本" / shortcut B):
  // - If booth isn't in route yet -> adds booth + bookmarks workName
  // - If booth IS in route and workName isn't saved yet -> appends workName to wantedWorks
  // - If booth IS in route and workName IS already saved -> removes workName (or removes booth if it had no other saved works)
  const bookmarkWorkToRoute = useCallback(
    (booth: CompactBooth, workName?: string) => {
      const cleanName = (workName || '').trim();
      setRouteStops((prev) => {
        const idx = prev.findIndex((s) => s.boothCode === booth.c);
        if (idx < 0) {
          const sec = sections[booth.si];
          return [
            ...prev,
            {
              id: `${booth.c}-${Date.now()}`,
              boothCode: booth.c,
              hall: booth.h,
              shopName: booth.sn,
              circleName: booth.cn,
              sectionRaw: sec?.raw || '',
              sectionPlain: sec?.plain || '',
              ip: sec?.ip || sec?.raw || booth.c,
              x: booth.x + booth.w / 2,
              y: booth.y + booth.ht / 2,
              done: false,
              ...(cleanName ? { wantedWorks: [cleanName] } : {}),
            },
          ];
        }
        const existing = prev[idx];
        const list = existing.wantedWorks || [];
        if (cleanName && !list.includes(cleanName)) {
          const next = prev.slice();
          next[idx] = { ...existing, wantedWorks: [...list, cleanName] };
          return next;
        }
        if (cleanName && list.includes(cleanName)) {
          const remaining = list.filter((w) => w !== cleanName);
          if (remaining.length === 0) {
            return prev.filter((s) => s.boothCode !== booth.c);
          }
          const next = prev.slice();
          next[idx] = { ...existing, wantedWorks: remaining };
          return next;
        }
        return prev.filter((s) => s.boothCode !== booth.c);
      });
    },
    [sections]
  );

  const openBoothWorkPreview = useCallback(
    (booth: CompactBooth, works: LiveWork[], index: number) => {
      setSearchPreviewQueue({
        works,
        index,
        boothLabels: works.map(
          () => `${booth.c} · ${booth.sn || booth.cn || HALL_BY_KEY[booth.h].shortLabel}`
        ),
        booths: works.map(() => booth),
      });
    },
    []
  );

  const dismissVersionBanner = useCallback(() => {
    setShowVersionBanner(false);
    try {
      localStorage.setItem(APP_VERSION_STORAGE_KEY, APP_VERSION);
    } catch {}
  }, []);

  const updateCartEntryMeta = useCallback(
    (stopId: string, workName: string | undefined, patch: CartMetaPatch) => {
      setRouteStops((prev) =>
        prev.map((s) => {
          if (s.id !== stopId) return s;
          if (workName) {
            const nextMeta = { ...(s.workMeta || {}) };
            const cur = { ...(nextMeta[workName] || {}) };
            if (patch.status !== undefined) cur.status = patch.status;
            if (patch.price !== undefined) {
              if (patch.price === null) delete cur.price;
              else cur.price = patch.price;
            }
            if (patch.note !== undefined) {
              if (patch.note) cur.note = patch.note;
              else delete cur.note;
            }
            if (cur.price !== undefined || cur.status || cur.note) {
              nextMeta[workName] = cur;
            } else {
              delete nextMeta[workName];
            }

            // Keep stop-level done/status synced when all bookmarked works are finished
            let nextStatus = s.status || (s.done ? 'bought' : 'todo');
            const worksList = s.wantedWorks || [];
            if (worksList.length > 0) {
              const statuses = worksList.map((w) => nextMeta[w]?.status || 'todo');
              if (statuses.every((st) => st === 'bought')) nextStatus = 'bought';
              else if (statuses.every((st) => st === 'soldout')) nextStatus = 'soldout';
              else if (statuses.some((st) => st === 'todo')) nextStatus = 'todo';
            }

            return {
              ...s,
              done: nextStatus === 'bought',
              status: nextStatus,
              workMeta: Object.keys(nextMeta).length > 0 ? nextMeta : undefined,
            };
          }

          // Whole-booth stop update
          const nextStatus = patch.status ?? s.status ?? (s.done ? 'bought' : 'todo');
          const nextStop: RouteStop = {
            ...s,
            done: nextStatus === 'bought',
            status: nextStatus,
          };
          if (patch.price !== undefined) {
            if (patch.price === null) delete nextStop.budgetYuan;
            else nextStop.budgetYuan = patch.price;
          }
          if (patch.note !== undefined) {
            if (patch.note) nextStop.note = patch.note;
            else delete nextStop.note;
          }
          return nextStop;
        })
      );
    },
    []
  );

  const handleClearAllStops = useCallback(() => {
    setRouteStops((prev) => {
      if (prev.length > 0) setLastClearedStops(prev);
      return [];
    });
  }, []);

  const handleUndoClearStops = useCallback(() => {
    if (!lastClearedStops || lastClearedStops.length === 0) return;
    setRouteStops(lastClearedStops);
    setLastClearedStops(null);
  }, [lastClearedStops]);

  // Next unvisited/unsold stop for the One-Handed Live Field Guide Bar on the map
  const nextTodoStopIndex = useMemo(
    () =>
      plannedRoute.orderedStops.findIndex(
        (s) => (s.status || (s.done ? 'bought' : 'todo')) === 'todo'
      ),
    [plannedRoute.orderedStops]
  );
  const nextTodoStop = nextTodoStopIndex >= 0 ? plannedRoute.orderedStops[nextTodoStopIndex] : null;
  const nextTodoLeg = nextTodoStopIndex >= 0 ? plannedRoute.legs[nextTodoStopIndex] : null;

  const removeWantedWork = useCallback((stopId: string, workName: string) => {
    setRouteStops((prev) =>
      prev.map((s) => {
        if (s.id !== stopId || !s.wantedWorks) return s;
        const nextWorks = s.wantedWorks.filter((w) => w !== workName);
        if (nextWorks.length === 0) {
          const { wantedWorks: _drop, ...rest } = s;
          return rest;
        }
        return { ...s, wantedWorks: nextWorks };
      })
    );
  }, []);

  const totalBookmarkedWorks = useMemo(
    () => routeStops.reduce((n, s) => n + (s.wantedWorks?.length || 0), 0),
    [routeStops]
  );

  const addRepresentativeSectionStop = useCallback(
    (sec: SectionInfo) => {
      const si = sections.findIndex((s) => s.raw === sec.raw);
      if (si < 0) return;
      const inSec = booths.filter((b) => b.si === si);
      if (inSec.length === 0) return;
      const primaryHall = sec.halls[0] || inSec[0].h;
      const hallGroup = inSec.filter((b) => b.h === primaryHall);
      const mid = hallGroup[Math.floor(hallGroup.length / 2)] || inSec[0];
      addBoothToRoute(mid);
      setTab('route');
    },
    [sections, booths, addBoothToRoute]
  );

  const addIpCentroidToRoute = useCallback(
    (group: IpGroup) => {
      const secSet = new Set(group.sections.map((x) => x.index));
      const primaryHall =
        hallFilter !== 'ALL' && (group.hallCounts[hallFilter] || 0) > 0
          ? hallFilter
          : group.halls[0];
      const candidates = booths.filter(
        (b) => secSet.has(b.si) && (!primaryHall || b.h === primaryHall)
      );
      if (candidates.length === 0) return;
      const mid = candidates[Math.floor(candidates.length / 2)];
      addBoothToRoute(mid);
      setTab('route');
    },
    [booths, hallFilter, addBoothToRoute]
  );

  const toggleIpSelection = useCallback((ipId: string) => {
    setSelectedIpIds((prev) => {
      const next = new Set(prev);
      if (next.has(ipId)) next.delete(ipId);
      else next.add(ipId);
      return next;
    });
  }, []);

  const toggleSectionSelection = useCallback((si: number) => {
    setSelectedSectionIndices((prev) => {
      const next = new Set(prev);
      if (next.has(si)) next.delete(si);
      else next.add(si);
      return next;
    });
  }, []);

  const clearAllFilters = useCallback(() => {
    setSelectedIpIds(new Set());
    setSelectedSectionIndices(new Set());
    setQuery('');
    setHallFilter('ALL');
  }, []);

  const updateSearchQuery = useCallback((value: string) => {
    setQuery(value);
    setSelectedIpIds(new Set());
    setSelectedSectionIndices(new Set());
    setExpandedSearchIps(new Set());
    setSearchCardSubSec({});
  }, []);

  const locateBooth = useCallback((booth: CompactBooth) => {
    setSelectedBooth(booth);
    setActiveHall(booth.h);
    setMobilePane('map');
    setFocusRequest((prev) => ({ boothCode: booth.c, seq: (prev?.seq || 0) + 1 }));
  }, []);

  const advanceFieldStop = useCallback(
    (status: 'bought' | 'soldout') => {
      if (!nextTodoStop) return;
      updateCartEntryMeta(nextTodoStop.id, undefined, { status });
      const following = plannedRoute.orderedStops.find(
        (s, idx) =>
          idx > nextTodoStopIndex && (s.status || (s.done ? 'bought' : 'todo')) === 'todo'
      );
      if (following) {
        const b = searchIndex.boothByCode.get(following.boothCode.toUpperCase());
        if (b) locateBooth(b);
      }
    },
    [nextTodoStop, nextTodoStopIndex, plannedRoute.orderedStops, searchIndex.boothByCode, updateCartEntryMeta, locateBooth]
  );

  const goPrevNavBooth = useCallback(() => {
    if (navBoothIndex > 0) {
      locateBooth(navBoothList[navBoothIndex - 1]);
    }
  }, [navBoothIndex, navBoothList, locateBooth]);

  const goNextNavBooth = useCallback(() => {
    if (navBoothIndex >= 0 && navBoothIndex < navBoothList.length - 1) {
      locateBooth(navBoothList[navBoothIndex + 1]);
    }
  }, [navBoothIndex, navBoothList, locateBooth]);

  if (loading) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-50 text-slate-700 dark:bg-slate-900 dark:text-slate-200">
        <Loader2 className="h-8 w-8 animate-spin text-sky-600 dark:text-sky-400" />
        <div className="text-sm font-semibold">正在载入 CP33 10,745 个摊位与全部 IP 词典…</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-50 p-6 text-center text-rose-700 dark:bg-slate-900 dark:text-rose-300">
        <div className="text-base font-bold">地图数据加载失败</div>
        <div className="text-xs text-slate-500 dark:text-slate-400">{loadError}</div>
      </div>
    );
  }

  const hallList: Array<HallKey | 'ALL'> = ['ALL', '壹', '贰', '叁', '肆', '伍', '陆', '捌'];
  const activeFilterCount = selectedIpIds.size + selectedSectionIndices.size;

  const ThemeIcon = themePref === 'system' ? Monitor : themePref === 'light' ? Sun : Moon;
  const themeLabel = themePref === 'system' ? '自动' : themePref === 'light' ? '日间' : '暗黑';

  return (
    <div className="flex h-[100dvh] w-full flex-col bg-slate-50 text-slate-900 dark:bg-slate-900 dark:text-slate-100 transition-colors pt-[env(safe-area-inset-top)]">
      {/* Top Bar */}
      <header className="flex h-12 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
        <div className="flex items-center gap-2 min-w-0">
          {/* Tablet & PC Sidebar Collapse Toggle */}
          <button
            type="button"
            onClick={() => setSidebarOpen((v) => !v)}
            className="hidden md:inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:text-white"
            title={sidebarOpen ? '收起侧栏看大地图' : '展开侧栏'}
            aria-label={sidebarOpen ? '收起侧栏' : '展开侧栏'}
          >
            {sidebarOpen ? <PanelLeftClose className="h-4 w-4" /> : <PanelLeftOpen className="h-4 w-4" />}
          </button>

          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500 to-indigo-600 text-xs font-black text-white shadow-xs">
            CP
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 min-w-0">
              <h1 className="text-sm font-black tracking-tight text-slate-900 dark:text-white truncate">
                CP33 地理人教版<span className="hidden sm:inline font-bold text-slate-500 dark:text-slate-400">（CP33 人话导览地图）</span>
              </h1>
              <button
                type="button"
                onClick={() => {
                  dismissVersionBanner();
                  setChangelogOpen(true);
                }}
                className="shrink-0 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-mono font-bold text-sky-700 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300"
                title="查看当前版本号与最近更新内容"
              >
                {APP_VERSION}
              </button>
            </div>
            <p className="hidden lg:block text-[10px] text-slate-500 dark:text-slate-400 truncate">
              全量 {ipCatalog.length} 个 IP 多选筛摊 · 535 专区黑话翻译 · 虹桥枢纽路线规划 · 10,745 摊高清矢量图
            </p>
          </div>
        </div>

        {/* Right Controls */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isOffline && (
            <span
              className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-900 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200"
              title="当前离线，10,745 摊地图与已缓存路线/封面仍可离线使用"
            >
              <WifiOff className="h-3 w-3" />
              <span className="hidden sm:inline">离线可用</span>
            </span>
          )}

          {installPrompt && (
            <button
              type="button"
              onClick={async () => {
                try {
                  await installPrompt.prompt();
                  const choice = await installPrompt.userChoice;
                  if (choice.outcome === 'accepted') setInstallPrompt(null);
                } catch {
                  setInstallPrompt(null);
                }
              }}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1.5 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200"
              title="安装到主屏幕 / 桌面，展馆断网也能离线查摊"
            >
              <Download className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">安装App</span>
            </button>
          )}

          {highlightBoothCodes.size > 0 && (
            <button
              type="button"
              onClick={clearAllFilters}
              className="hidden sm:inline-flex items-center gap-1 rounded-full bg-amber-100 border border-amber-300 px-2.5 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-200 dark:bg-amber-400/20 dark:border-amber-400/40 dark:text-amber-300"
            >
              已高亮 {highlightBoothCodes.size} 摊
              <X className="h-3 w-3" />
            </button>
          )}

          {/* Quick Visual Shopping Cart Preview Button (mobile & desktop) */}
          <button
            type="button"
            onClick={() => setCartOpen(true)}
            className={`inline-flex items-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
              routeStops.length > 0
                ? 'border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
            }`}
            title="打开带封面图的逛摊购物车快速预览"
          >
            <ShoppingBag className="h-3.5 w-3.5" />
            <span className="hidden xs:inline sm:inline">购物车</span>
            <span>({totalBookmarkedWorks > 0 ? totalBookmarkedWorks : routeStops.length})</span>
          </button>

          {/* CP33 Original Comic Story Preview Hub Button */}
          {cp33Samples && cp33Samples.totalWorks > 0 && (
            <button
              type="button"
              onClick={() => setComicPreviewState({ open: true })}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2 py-1.5 text-[11px] font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
              title="打开 CP33 原创漫画剧情抢先看（226 部原创漫画完整条漫/翻页试阅）"
            >
              <BookOpen className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">漫画抢先看</span>
              <span className="text-[10px] opacity-80">({cp33Samples.totalWorks})</span>
            </button>
          )}

          {/* Official High-Res Guides Lightbox Button */}
          <button
            type="button"
            onClick={() => setGuidesOpen(true)}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-400"
            title="站内查看 CP33 官方高清导览大图（入场/离场/餐饮/接驳车）"
          >
            <ImageIcon className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">官方原图</span>
          </button>

          {/* Theme Switcher (Auto / Light / Dark) */}
          <button
            type="button"
            onClick={cyclePreference}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:border-sky-400"
            title="切换外观模式（自动跟随设备 / 日间 / 暗黑）"
          >
            <ThemeIcon className="h-3.5 w-3.5" />
            <span className="hidden xs:inline sm:inline">{themeLabel}</span>
          </button>

          {/* Desktop/iPad Route Shortcut */}
          <button
            type="button"
            onClick={() => {
              setTab('route');
              setSidebarOpen(true);
              setMobilePane('panel');
            }}
            className="hidden md:inline-flex items-center gap-1.5 rounded-lg border border-sky-200 bg-sky-50 px-2.5 py-1.5 text-xs font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-300"
          >
            <Route className="h-3.5 w-3.5" />
            路线({routeStops.length})
          </button>
        </div>
      </header>

      {/* New Version Live SW Refresh Banner */}
      {swUpdateAvailable && (
        <div className="flex items-center justify-between gap-2 bg-sky-600 px-3 sm:px-4 py-1.5 text-xs font-bold text-white shrink-0">
          <span className="truncate">发现新版 CP33 地理人教版已就绪，点击刷新立即生效</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-1 rounded-md bg-white px-2.5 py-1 text-[11px] font-black text-sky-700 hover:bg-sky-50"
            >
              <RefreshCw className="h-3 w-3" />
              立即刷新
            </button>
            <button
              type="button"
              onClick={() => setSwUpdateAvailable(false)}
              className="rounded p-0.5 hover:bg-sky-700"
              aria-label="稍后刷新"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Version Update What's New Banner (shown once per new release) */}
      {showVersionBanner && !swUpdateAvailable && (
        <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50 px-3 sm:px-4 py-1.5 text-[11px] font-semibold text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/40 dark:text-amber-100 shrink-0">
          <span className="truncate">
            ✨ 已更新至 <strong>{APP_VERSION}</strong>：{APP_CHANGELOG[0].summary}
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                dismissVersionBanner();
                setChangelogOpen(true);
              }}
              className="rounded-md border border-amber-300 bg-white px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-slate-800 dark:text-amber-200"
            >
              看更新
            </button>
            <button
              type="button"
              onClick={dismissVersionBanner}
              className="rounded p-0.5 text-amber-700 hover:bg-amber-200/60 dark:text-amber-300"
              aria-label="关闭更新提示"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      )}

      {/* Undo Clear Route Banner */}
      {lastClearedStops && lastClearedStops.length > 0 && (
        <div className="flex items-center justify-between gap-2 bg-slate-900 px-3 sm:px-4 py-2 text-xs font-bold text-white dark:bg-slate-800 shrink-0">
          <span>已清空 {lastClearedStops.length} 个逛展摊位，误操作了？</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleUndoClearStops}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-500 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-emerald-400"
            >
              <RotateCcw className="h-3 w-3" />
              撤销恢复
            </button>
            <button
              type="button"
              onClick={() => setLastClearedStops(null)}
              className="rounded p-0.5 hover:bg-slate-700"
              aria-label="关闭撤销提示"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Sync Import Toast Banner */}
      {syncNotice && (
        <div className="flex items-center justify-between gap-2 bg-emerald-600 px-4 py-2 text-xs font-bold text-white shrink-0">
          <span>{syncNotice}</span>
          <button
            type="button"
            onClick={() => setSyncNotice(null)}
            className="rounded p-0.5 hover:bg-emerald-700"
            aria-label="关闭提示"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Main Responsive Workspace */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Left Explorer Panel (Phone: full width when mobilePane==='panel'; iPad: 350px collapsible; PC: 430px collapsible) */}
        <aside
          className={`${
            mobilePane === 'panel' ? 'flex' : 'hidden'
          } ${
            sidebarOpen ? 'md:flex' : 'md:hidden'
          } w-full md:w-[350px] lg:w-[410px] xl:w-[440px] shrink-0 flex-col border-r border-slate-200 bg-slate-50 dark:border-slate-800 dark:bg-slate-900 min-h-0`}
        >
          {/* 5 Clean Feature Tabs */}
          <nav className="grid grid-cols-5 gap-1 border-b border-slate-200 bg-white p-1.5 shrink-0 dark:border-slate-800 dark:bg-slate-900/90">
            {[
              { id: 'ips', label: activeFilterCount > 0 ? `全IP(${activeFilterCount})` : '全量IP', icon: Filter },
              { id: 'search', label: '搜刊/摊', icon: Search },
              { id: 'route', label: `路线(${routeStops.length})`, icon: Route },
              { id: 'jargon', label: '黑话词典', icon: Sparkles },
              { id: 'activities', label: '集章邮票', icon: Gift },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as SidebarTab)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[10px] sm:text-[11px] font-bold transition ${
                    active
                      ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                      : 'text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span className="truncate max-w-full px-0.5">{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Tab Body */}
          <div className="flex-1 overflow-y-auto px-3 pt-3 min-h-0">
            {tab === 'ips' && (
              <IpFilterExplorer
                catalog={ipCatalog}
                sections={sections}
                booths={booths}
                commercialExtra={commercialExtra}
                cp33Samples={cp33Samples}
                boothPromos={boothPromos}
                hallFilter={hallFilter}
                selectedIpIds={selectedIpIds}
                selectedSectionIndices={selectedSectionIndices}
                routeBoothSet={routeBoothSet}
                onChangeHallFilter={setHallFilter}
                onToggleIp={toggleIpSelection}
                onToggleSection={toggleSectionSelection}
                onClearSelection={clearAllFilters}
                onLocateBooth={locateBooth}
                onOpenWorkPreview={openBoothWorkPreview}
                onToggleBoothInRoute={toggleBoothInRoute}
                onOpenMapWithFilter={(targetHall) => {
                  setActiveHall(targetHall);
                  setMobilePane('map');
                }}
                onAddIpCentroidToRoute={addIpCentroidToRoute}
                onOpenCoverGallery={(title, list, subtitle) =>
                  setCoverGallery({ title, booths: list, subtitle })
                }
              />
            )}

            {tab === 'search' && (
              <div className="space-y-3 pb-8">
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={query}
                    onChange={(e) => updateSearchQuery(e.target.value)}
                    placeholder="搜真实IP、黑话、刊物名、摊名、社团或 8馆辛78..."
                    className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-9 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-white dark:placeholder:text-slate-500"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => updateSearchQuery('')}
                      className="absolute right-2.5 top-2 rounded p-0.5 text-slate-400 hover:text-slate-800 dark:hover:text-white"
                      aria-label="清空搜索"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  )}
                </div>

                {/* Hall Filter Row */}
                <div className="flex items-center gap-1 overflow-x-auto pb-0.5">
                  {hallList.map((hk) => {
                    const active = hallFilter === hk;
                    return (
                      <button
                        key={hk}
                        type="button"
                        onClick={() => setHallFilter(hk)}
                        className={`shrink-0 rounded-lg px-2.5 py-1 text-[11px] font-semibold transition border ${
                          active
                            ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500/25 dark:text-sky-200'
                            : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-300'
                        }`}
                      >
                        {hk === 'ALL' ? '全馆' : `${HALL_BY_KEY[hk].shortLabel}(${hk})`}
                      </button>
                    );
                  })}
                </div>

                {!query.trim() ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                        <span>热门 IP 快捷搜索</span>
                        <button
                          type="button"
                          onClick={() => setTab('ips')}
                          className="text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
                        >
                          查看全部 {ipCatalog.length} 个 IP →
                        </button>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_IP_CHIPS.map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => updateSearchQuery(chip.query)}
                            className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:border-sky-500 hover:text-sky-700 transition dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:border-sky-400"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
                        7 大展馆速览（点击进入高清矢量精图）
                      </div>
                      <div className="space-y-1.5">
                        {(['壹', '贰', '叁', '肆', '伍', '陆', '捌'] as HallKey[]).map((hk) => {
                          const hm = HALL_BY_KEY[hk];
                          return (
                            <button
                              key={hk}
                              type="button"
                              onClick={() => {
                                setActiveHall(hk);
                                setMobilePane('map');
                              }}
                              className="w-full text-left rounded-xl border border-slate-200 bg-white p-2.5 hover:border-sky-400 transition flex items-start justify-between gap-2 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/65"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-black text-slate-900 dark:text-white">{hm.fullLabel}</span>
                                  <span className="rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-slate-700 dark:text-sky-300">
                                    {hm.wing}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400">{hm.highlights}</div>
                              </div>
                              <Compass className="h-4 w-4 shrink-0 text-slate-400 mt-0.5" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* 1. Matched IP Groups (merged by IP so e.g. 咒术回战 / 银魂 appear as 1 clean card) */}
                    {groupedSearchIps.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-sky-700 dark:text-sky-300">
                          <span>匹配 IP（{groupedSearchIps.length}）</span>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveHall(null);
                              setMobilePane('map');
                            }}
                            className="text-[11px] text-amber-700 hover:underline dark:text-amber-300"
                          >
                            在四叶草全图看分布 →
                          </button>
                        </div>

                        {groupedSearchIps.slice(0, 12).map((grp, cardIdx) => {
                          const isExpanded = cardIdx === 0 || expandedSearchIps.has(grp.ip);
                          const activeSubSec = searchCardSubSec[grp.ip] ?? 'ALL';
                          const activeSecIndices =
                            activeSubSec === 'ALL'
                              ? new Set(grp.items.map((x) => x.index))
                              : new Set([activeSubSec]);
                          const allGroupBooths = booths
                            .filter((b) => activeSecIndices.has(b.si) && (hallFilter === 'ALL' || b.h === hallFilter))
                            .sort(compareBoothCode);
                          const primarySection = grp.items[0].section;
                          return (
                          <div
                            key={grp.ip}
                            className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/70"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span className="text-sm font-bold text-slate-900 dark:text-white">{grp.ip}</span>
                                  <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300">
                                    {grp.matchedReason}
                                  </span>
                                </div>
                                <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-snug mt-0.5">
                                  {grp.plain}
                                </div>
                                {grp.jargonNames.length > 0 && (
                                  <div className="text-[10px] text-amber-700 dark:text-amber-300/85 mt-0.5">
                                    官方黑话：{grp.jargonNames.join(' / ')}
                                  </div>
                                )}
                              </div>
                              <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                                共 {grp.totalCount} 摊
                              </span>
                            </div>

                            {grp.items.length > 1 && (
                              <div className="flex flex-wrap gap-1">
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSearchCardSubSec((prev) => ({ ...prev, [grp.ip]: 'ALL' }))
                                  }
                                  className={`rounded-md px-2 py-0.5 text-[10px] font-bold border transition ${
                                    activeSubSec === 'ALL'
                                      ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                                      : 'border-slate-200 bg-slate-50 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                  }`}
                                >
                                  全部({grp.totalCount})
                                </button>
                                {grp.items.map(({ index, section }) => (
                                  <button
                                    key={index}
                                    type="button"
                                    onClick={() => {
                                      setSearchCardSubSec((prev) => ({ ...prev, [grp.ip]: index }));
                                      setExpandedSearchIps((prev) => new Set(prev).add(grp.ip));
                                    }}
                                    className={`rounded-md px-2 py-0.5 text-[10px] font-semibold border transition max-w-[160px] truncate ${
                                      activeSubSec === index
                                        ? 'border-sky-600 bg-sky-50 text-sky-800 dark:border-sky-400 dark:bg-sky-950/60 dark:text-sky-200'
                                        : 'border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                                    }`}
                                    title={section.plain}
                                  >
                                    {formatSubSectionLabel(section)}({section.count})
                                  </button>
                                ))}
                              </div>
                            )}

                            {grp.samples.length > 0 && (
                              <div className="rounded-lg bg-slate-50 p-2 space-y-1 border border-slate-200/80 dark:bg-slate-900/60 dark:border-slate-700/80">
                                <div className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                  <BookOpen className="h-3 w-3 text-emerald-600 dark:text-emerald-400" />
                                  代表刊物（点按直接站内看大图与简介）：
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {grp.samples.slice(0, 4).map((w, smpIdx) => (
                                    <button
                                      key={w.id}
                                      type="button"
                                      onClick={() => {
                                        const list = grp.samples.slice(0, 4);
                                        setSearchPreviewQueue({
                                          works: list.map((item) => ({
                                            id: item.id,
                                            name: item.name,
                                            type: item.type,
                                            theme: item.theme || grp.ip,
                                            tags: item.tag ? item.tag.split('|').filter(Boolean) : [],
                                            intro: '',
                                            cover: '',
                                            saleStatus: null,
                                            authors: [],
                                            cppUrl: `https://www.allcpp.cn/d/${item.id}.do`,
                                          })),
                                          index: smpIdx,
                                          boothLabels: list.map((item) => {
                                            const b = searchIndex.boothByCircle.get(item.circleId);
                                            return b ? `${b.c} · ${b.sn || HALL_BY_KEY[b.h].shortLabel}` : undefined;
                                          }),
                                          booths: list.map((item) => searchIndex.boothByCircle.get(item.circleId)),
                                        });
                                      }}
                                      className="rounded bg-white border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-700 hover:border-sky-400 hover:text-sky-700 truncate max-w-[180px] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                      title={`${w.name} (${w.type})`}
                                    >
                                      {w.type ? `[${w.type}] ` : ''}
                                      {w.name}
                                    </button>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="flex flex-wrap items-center gap-1.5">
                              {cardIdx > 0 && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setExpandedSearchIps((prev) => {
                                      const next = new Set(prev);
                                      if (next.has(grp.ip)) next.delete(grp.ip);
                                      else next.add(grp.ip);
                                      return next;
                                    });
                                  }}
                                  className="inline-flex items-center gap-0.5 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                                >
                                  {isExpanded ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                                  {isExpanded ? '收起摊位' : `展开 ${allGroupBooths.length} 摊`}
                                </button>
                              )}
                              {grp.halls.map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => {
                                    setHallFilter('ALL');
                                    setSelectedSectionIndices(new Set(activeSecIndices));
                                    setSelectedIpIds(new Set());
                                    setActiveHall(h);
                                    setMobilePane('map');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 px-2 py-1 text-[11px] font-semibold text-slate-800 hover:bg-sky-600 hover:text-white transition dark:bg-slate-700 dark:text-slate-100 dark:hover:bg-sky-500 dark:hover:text-slate-950"
                                >
                                  <MapPin className="h-3 w-3" />
                                  进 {HALL_BY_KEY[h].shortLabel}({h})
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => {
                                  setCoverGallery({
                                    title: grp.ip,
                                    booths: allGroupBooths,
                                  });
                                }}
                                className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                              >
                                <LayoutGrid className="h-3 w-3" />
                                全屏拼图 ({allGroupBooths.length}摊)
                              </button>
                              <button
                                type="button"
                                onClick={() => addRepresentativeSectionStop(primarySection)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300"
                              >
                                <Plus className="h-3 w-3" />
                                加专区进路线
                              </button>
                            </div>

                            {/* Inline Expanded Booth Cover Grid / Ordered List right inside this IP card (auto-open for #1 match) */}
                            {isExpanded && allGroupBooths.length > 0 && (
                              <div className="border-t border-slate-200/80 pt-2 space-y-1.5 dark:border-slate-700/80">
                                <div className="flex items-center justify-between gap-2">
                                  <span className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                                    该坑摊位（显示前 {Math.min(18, allGroupBooths.length)} / 共 {allGroupBooths.length} 摊 · 按摊号顺序）：
                                  </span>
                                  <div className="inline-flex rounded-md border border-slate-200 bg-white overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                                    <button
                                      type="button"
                                      onClick={() => setSearchBoothViewMode('grid')}
                                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold ${
                                        searchBoothViewMode === 'grid'
                                          ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                                          : 'text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      <LayoutGrid className="h-2.5 w-2.5" />
                                      首图
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setSearchBoothViewMode('list')}
                                      className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 text-[10px] font-bold ${
                                        searchBoothViewMode === 'list'
                                          ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                                          : 'text-slate-600 dark:text-slate-300'
                                      }`}
                                    >
                                      <List className="h-2.5 w-2.5" />
                                      列表
                                    </button>
                                  </div>
                                </div>
                                <div className="max-h-[300px] overflow-y-auto pr-0.5 space-y-1.5">
                                  {searchBoothViewMode === 'grid' ? (
                                    <BoothCoverGrid
                                      booths={allGroupBooths.slice(0, 18)}
                                      sections={sections}
                                      commercialExtra={commercialExtra}
                                      cp33Samples={cp33Samples}
                                      boothPromos={boothPromos}
                                      routeBoothSet={routeBoothSet}
                                      heatSnapshot={boothHeatSnapshot}
                                      layout="sidebar"
                                      showInlineRotateBar
                                      onOpenBooth={locateBooth}
                                      onOpenWorkPreview={openBoothWorkPreview}
                                      onToggleRoute={toggleBoothInRoute}
                                    />
                                  ) : (
                                    allGroupBooths.slice(0, 18).map((b) => {
                                      const added = routeBoothSet.has(b.c);
                                      return (
                                        <div
                                          key={b.c}
                                          className="flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50/80 px-2 py-1.5 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900/60"
                                        >
                                          <button
                                            type="button"
                                            onClick={() => locateBooth(b)}
                                            className="min-w-0 flex-1 text-left"
                                          >
                                            <div className="flex items-center gap-1.5">
                                              <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-black text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                                                {b.c}
                                              </span>
                                              <span className="text-[11px] font-bold text-slate-900 dark:text-white truncate">
                                                {b.sn || b.cn || b.c}
                                              </span>
                                            </div>
                                            <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                              {HALL_BY_KEY[b.h].shortLabel}
                                              {b.cn && b.cn !== b.sn ? ` · 社团:${b.cn}` : ''}
                                            </div>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => toggleBoothInRoute(b)}
                                            className={`shrink-0 rounded-md px-2 py-1 text-[10px] font-bold ${
                                              added
                                                ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                                                : 'bg-white border border-slate-200 text-slate-700 hover:bg-sky-600 hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                                            }`}
                                          >
                                            {added ? '已加' : '+路线'}
                                          </button>
                                        </div>
                                      );
                                    })
                                  )}
                                  {allGroupBooths.length > 18 && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setCoverGallery({
                                          title: grp.ip,
                                          booths: allGroupBooths,
                                        })
                                      }
                                      className="w-full rounded-lg border border-amber-300 bg-amber-50 py-1.5 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                                    >
                                      在全屏大宫格浏览全部 {allGroupBooths.length} 摊拼图 →
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}
                          </div>
                          );
                        })}
                      </div>
                    )}

                    {/* 2. Matched Sampled Publications & CP33 Original Comic Previews */}
                    {searchResults.works.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-xs font-bold text-emerald-700 dark:text-emerald-300">
                            匹配代表刊物 / 原创漫画试阅（{searchResults.works.length}，点击直接阅读）
                          </div>
                          {cp33Samples && searchResults.works.some((w) => w.isComicSample) && (
                            <button
                              type="button"
                              onClick={() =>
                                setComicPreviewState({
                                  open: true,
                                  initialQuery:
                                    /^(原创|创摊|原创漫画|抢先看|剧情试阅|漫画试阅)$/.test(query.trim())
                                      ? ''
                                      : query.trim(),
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2 py-1 text-[10px] font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
                            >
                              <BookOpen className="h-3 w-3" />
                              打开漫画抢先看连读 →
                            </button>
                          )}
                        </div>
                        <div className="space-y-1.5">
                          {searchResults.works.slice(0, 15).map((w, workIdx) => (
                            <div
                              key={w.id}
                              className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 hover:border-emerald-400 transition shadow-xs dark:border-slate-700/80 dark:bg-slate-800/65"
                            >
                              <button
                                type="button"
                                onClick={() => {
                                  if (w.isComicSample && cp33Samples) {
                                    setComicPreviewState({ open: true, comicId: w.id });
                                    return;
                                  }
                                  const list = searchResults.works.slice(0, 15);
                                  setSearchPreviewQueue({
                                    works: list.map((item) => ({
                                      id: item.id,
                                      worksId: item.worksId,
                                      name: item.name,
                                      type: item.type,
                                      theme: item.theme || item.section.ip,
                                      tags: item.tag ? item.tag.split('|').filter(Boolean) : [],
                                      intro: item.intro || '',
                                      cover: item.cover || '',
                                      samplePics: item.samplePics,
                                      saleStatus: null,
                                      authors: item.author ? [item.author] : [],
                                      cppUrl: `https://www.allcpp.cn/d/${item.id}.do`,
                                      confirmedCp33: item.isComicSample ? true : undefined,
                                    })),
                                    index: workIdx,
                                    boothLabels: list.map((item) =>
                                      item.booth
                                        ? `${item.booth.c} · ${item.booth.sn || HALL_BY_KEY[item.booth.h].shortLabel}`
                                        : undefined
                                    ),
                                    booths: list.map((item) => item.booth),
                                  });
                                }}
                                className="min-w-0 flex-1 text-left space-y-1"
                              >
                                <div className="flex items-start justify-between gap-2">
                                  <span className="text-xs font-bold text-slate-900 dark:text-white">{w.name}</span>
                                  {w.type && (
                                    <span
                                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                                        w.isComicSample
                                          ? 'bg-cyan-100 text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300'
                                          : 'bg-indigo-100 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300'
                                      }`}
                                    >
                                      {w.type}
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                                  {w.booth && (
                                    <span className="font-bold text-rose-700 dark:text-rose-300">
                                      {w.booth.c} ({HALL_BY_KEY[w.booth.h].shortLabel})
                                    </span>
                                  )}
                                  {w.author && (
                                    <span className="text-cyan-700 dark:text-cyan-300">作者：{w.author}</span>
                                  )}
                                  <span className="text-emerald-700 dark:text-emerald-300/90">
                                    {w.isComicSample ? `分类：${w.theme}` : `原作：${w.theme || w.section.ip}`}
                                  </span>
                                  {w.booth?.sn && <span className="truncate">摊名：{w.booth.sn}</span>}
                                </div>
                              </button>
                              {w.booth && (
                                <button
                                  type="button"
                                  onClick={() => locateBooth(w.booth!)}
                                  className="shrink-0 rounded-lg bg-slate-100 px-2 py-1.5 text-[11px] font-bold text-sky-700 hover:bg-sky-600 hover:text-white dark:bg-slate-700 dark:text-sky-300"
                                  title="定位到摊位"
                                >
                                  定位
                                </button>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 3. Matched Individual Booths (auto waterfall + optional heat sort, with Cover Grid + Fullscreen Gallery) */}
                    {sortedSearchBooths.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="text-xs font-bold text-rose-700 dark:text-rose-300">
                            匹配具体铺位（共 {sortedSearchBooths.length} 摊 · {searchBoothSortByHeat ? '按热度↓' : '按摊号'}）
                          </div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <button
                              type="button"
                              onClick={() => setSearchBoothSortByHeat((v) => !v)}
                              className={`inline-flex items-center gap-0.5 rounded-lg border px-2 py-0.5 text-[10px] font-bold transition ${
                                searchBoothSortByHeat
                                  ? 'border-amber-400 bg-amber-50 text-amber-900 dark:border-amber-500/50 dark:bg-amber-500/20 dark:text-amber-200'
                                  : 'border-slate-200 bg-white text-slate-600 hover:border-amber-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                              }`}
                              title="切换按 CPP 刊物热度从高到低排序（浏览中保持顺序锁定不跳动）"
                            >
                              <Flame className={`h-3 w-3 ${searchBoothSortByHeat ? 'fill-amber-500 text-amber-500' : ''}`} />
                              {searchBoothSortByHeat ? '热度↓' : '按热度'}
                            </button>
                            {searchBoothSortByHeat && hasSearchHeatReorder && (
                              <button
                                type="button"
                                onClick={applySearchLiveHeatOrder}
                                className="inline-flex items-center gap-0.5 rounded-lg border border-sky-400 bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-800 hover:bg-sky-100 active:scale-95 transition dark:border-sky-400/60 dark:bg-sky-500/20 dark:text-sky-200"
                                title="已拉取到新的实时热度，点击按最新热度重新排序"
                              >
                                <RefreshCw className="h-2.5 w-2.5" />
                                有更新·重排
                              </button>
                            )}
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                              <button
                                type="button"
                                onClick={() => setSearchBoothViewMode('grid')}
                                className={`inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-bold ${
                                  searchBoothViewMode === 'grid'
                                    ? 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
                                    : 'text-slate-600 dark:text-slate-300'
                                }`}
                              >
                                <LayoutGrid className="h-3 w-3" />
                                宫格
                              </button>
                              <button
                                type="button"
                                onClick={() => setSearchBoothViewMode('list')}
                                className={`inline-flex items-center gap-0.5 px-2 py-0.5 text-[10px] font-bold ${
                                  searchBoothViewMode === 'list'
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
                              onClick={() =>
                                setCoverGallery({
                                  title: `搜索「${query.trim()}」`,
                                  booths: searchResults.booths.map((x) => x.booth),
                                })
                              }
                              className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                            >
                              <Maximize2 className="h-3 w-3" />
                              大宫格
                            </button>
                          </div>
                        </div>

                        {searchBoothViewMode === 'grid' ? (
                          <BoothCoverGrid
                            booths={sortedSearchBooths.slice(0, searchBoothLimit).map((x) => x.booth)}
                            sections={sections}
                            commercialExtra={commercialExtra}
                            cp33Samples={cp33Samples}
                            boothPromos={boothPromos}
                            routeBoothSet={routeBoothSet}
                            heatSnapshot={boothHeatSnapshot}
                            layout="sidebar"
                            showInlineRotateBar
                            onOpenBooth={locateBooth}
                            onOpenWorkPreview={openBoothWorkPreview}
                            onToggleRoute={toggleBoothInRoute}
                          />
                        ) : (
                          <div className="space-y-1.5">
                            {sortedSearchBooths.slice(0, searchBoothLimit).map(({ booth, section }) => {
                              const added = routeBoothSet.has(booth.c);
                              const heat = boothHeatSnapshot[booth.c.toUpperCase()];
                              return (
                                <div
                                  key={booth.c}
                                  className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2.5 hover:border-sky-400 transition shadow-xs dark:border-slate-700/80 dark:bg-slate-800/70"
                                >
                                  <button
                                    type="button"
                                    onClick={() => locateBooth(booth)}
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
                                    <div className="mt-0.5 text-[11px] font-medium text-sky-700 dark:text-sky-300/90 truncate">
                                      {section.ip}
                                    </div>
                                    <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                                      {translateBoothCode(booth.c, booth.h)}
                                    </div>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => toggleBoothInRoute(booth)}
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
                        )}
                        <InfiniteScrollSentinel
                          hasMore={sortedSearchBooths.length > searchBoothLimit}
                          itemCount={Math.min(searchBoothLimit, sortedSearchBooths.length)}
                          onLoadMore={() => setSearchBoothLimit((n) => n + 36)}
                          label={`下滑自动加载更多摊位（已显示 ${Math.min(searchBoothLimit, sortedSearchBooths.length)} / ${sortedSearchBooths.length} 摊）`}
                        />
                      </div>
                    )}

                    {/* 4. Live Full-Exhibition CP33 Works & Freebies Search (/api/search-works) */}
                    {(liveSearchLoading || liveSearchWorks.length > 0) && (
                      <div className="space-y-2 pt-1 border-t border-slate-200 dark:border-slate-800">
                        <div className="flex items-center justify-between gap-2 flex-wrap">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-violet-700 dark:text-violet-300">
                            <Sparkles className="h-3.5 w-3.5" />
                            <span>
                              全展 CP33 实时搜刊 / 无料
                              {liveSearchTotal > 0 ? `（共 ${liveSearchTotal.toLocaleString()} 件）` : ''}
                            </span>
                            {liveSearchLoading && <Loader2 className="h-3 w-3 animate-spin" />}
                          </div>
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white overflow-hidden text-[10px] font-bold dark:border-slate-700 dark:bg-slate-800">
                            <button
                              type="button"
                              onClick={() => setLiveSearchOrderBy(0)}
                              className={`px-2 py-1 ${
                                liveSearchOrderBy === 0
                                  ? 'bg-violet-600 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              默认
                            </button>
                            <button
                              type="button"
                              onClick={() => setLiveSearchOrderBy(1)}
                              className={`px-2 py-1 ${
                                liveSearchOrderBy === 1
                                  ? 'bg-violet-600 text-white'
                                  : 'text-slate-600 dark:text-slate-300'
                              }`}
                            >
                              按热度
                            </button>
                          </div>
                        </div>

                        {liveSearchWorks.length > 0 && (
                          <div className="space-y-1.5">
                            {liveSearchWorks
                              .filter((w) => {
                                if (hallFilter === 'ALL') return true;
                                const b = resolveLiveWorkBooth(w);
                                return b ? b.h === hallFilter : true;
                              })
                              .map((w, idx, filteredList) => {
                                const matchedBooth = resolveLiveWorkBooth(w);
                                const isSaved = Boolean(
                                  matchedBooth &&
                                    routeStopByCode.get(matchedBooth.c)?.wantedWorks?.includes(w.name)
                                );
                                return (
                                  <div
                                    key={w.id}
                                    className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 hover:border-violet-400 transition shadow-xs dark:border-slate-700/80 dark:bg-slate-800/65"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setSearchPreviewQueue({
                                          works: filteredList.map((item) => ({
                                            id: item.id,
                                            name: item.name,
                                            type: item.type,
                                            theme: item.theme,
                                            tags: item.tags,
                                            intro: '',
                                            cover: item.cover,
                                            saleStatus: item.sellStatus,
                                            authors: item.authors,
                                            cppUrl: item.cppUrl,
                                            confirmedCp33: true,
                                            source: 'event' as const,
                                          })),
                                          index: idx,
                                          boothLabels: filteredList.map((item) => {
                                            const b = resolveLiveWorkBooth(item);
                                            return b
                                              ? `${b.c} · ${b.sn || HALL_BY_KEY[b.h].shortLabel}`
                                              : item.boothCode || item.circleName || undefined;
                                          }),
                                          booths: filteredList.map((item) => resolveLiveWorkBooth(item)),
                                        });
                                      }}
                                      className="flex items-center gap-2 min-w-0 flex-1 text-left"
                                    >
                                      {w.cover ? (
                                        <img
                                          src={optimizeCoverThumb(w.cover)}
                                          alt={w.name}
                                          loading="lazy"
                                          className="h-12 w-10 shrink-0 rounded-lg object-cover bg-slate-100 dark:bg-slate-800"
                                        />
                                      ) : (
                                        <div className="flex h-12 w-10 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-400 dark:bg-slate-800">
                                          <BookOpen className="h-4 w-4" />
                                        </div>
                                      )}
                                      <div className="min-w-0 flex-1 space-y-0.5">
                                        <div className="flex items-start justify-between gap-1.5">
                                          <span className="text-xs font-bold text-slate-900 dark:text-white line-clamp-1">
                                            {w.name}
                                          </span>
                                          {w.sellStatusLabel && (
                                            <span className="shrink-0 rounded bg-emerald-100 px-1.5 py-0.5 text-[9px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                                              {w.sellStatusLabel}
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-slate-500 dark:text-slate-400">
                                          {(matchedBooth?.c || w.boothCode) && (
                                            <span className="font-mono font-black text-rose-700 dark:text-rose-300">
                                              {matchedBooth?.c || w.boothCode}
                                            </span>
                                          )}
                                          {w.hotCount > 0 && (
                                            <span className="inline-flex items-center gap-0.5 font-bold text-amber-600 dark:text-amber-300">
                                              <Flame className="h-2.5 w-2.5" />
                                              {w.hotCount}
                                            </span>
                                          )}
                                          {w.type && <span>{w.type}</span>}
                                          {w.circleName && <span className="truncate">社团：{w.circleName}</span>}
                                        </div>
                                      </div>
                                    </button>
                                    {matchedBooth && (
                                      <div className="flex shrink-0 flex-col gap-1">
                                        <button
                                          type="button"
                                          onClick={() => locateBooth(matchedBooth)}
                                          className="rounded-lg bg-slate-100 px-2 py-1 text-[10px] font-bold text-sky-700 hover:bg-sky-600 hover:text-white dark:bg-slate-700 dark:text-sky-300"
                                        >
                                          定位
                                        </button>
                                        <button
                                          type="button"
                                          onClick={() => bookmarkWorkToRoute(matchedBooth, w.name)}
                                          className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                                            isSaved
                                              ? 'bg-emerald-600 text-white'
                                              : 'bg-amber-100 text-amber-900 hover:bg-amber-200 dark:bg-amber-500/20 dark:text-amber-200'
                                          }`}
                                        >
                                          {isSaved ? '已记' : '+收藏'}
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            <InfiniteScrollSentinel
                              hasMore={liveSearchHasMore && !liveSearchLoading}
                              itemCount={liveSearchWorks.length}
                              loading={liveSearchLoadingMore}
                              pauseAuto={liveSearchLoadMoreError}
                              onLoadMore={loadMoreLiveSearchWorks}
                              label={
                                liveSearchLoadMoreError
                                  ? '加载失败，点此重试加载更多 CP33 展品'
                                  : `下滑自动加载更多 CP33 展品（已显示 ${liveSearchWorks.length} / ${liveSearchTotal.toLocaleString()}）`
                              }
                            />
                          </div>
                        )}
                      </div>
                    )}

                    {searchResults.sections.length === 0 &&
                      searchResults.booths.length === 0 &&
                      searchResults.works.length === 0 &&
                      !liveSearchLoading &&
                      liveSearchWorks.length === 0 && (
                        <div className="rounded-xl border border-slate-200 bg-white p-5 text-center text-xs text-slate-500 space-y-1 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-400">
                          <div className="font-semibold text-slate-800 dark:text-slate-200">没有找到「{query}」</div>
                          <div>试试切到「全量 IP」按分类浏览，或切回「全馆」筛选。</div>
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {tab === 'route' && (
              <RoutePanel
                entryMode={entryMode}
                routeStart={routeStart}
                arrivalOrigin={arrivalOrigin}
                plannedRoute={plannedRoute}
                selectedIpIds={selectedIpIds}
                selectedSectionIndices={selectedSectionIndices}
                onChangeEntryMode={handleChangeEntryMode}
                onChangeRouteStart={handleChangeRouteStart}
                onChangeArrivalOrigin={setArrivalOrigin}
                onFindBoothByCode={findBoothByCodeInput}
                onToggleDone={(id) =>
                  setRouteStops((prev) =>
                    prev.map((s) => {
                      if (s.id !== id) return s;
                      const nextDone = !s.done;
                      return { ...s, done: nextDone, status: nextDone ? 'bought' : 'todo' };
                    })
                  )
                }
                onRemoveStop={(id) =>
                  setRouteStops((prev) => prev.filter((s) => s.id !== id))
                }
                onRemoveWantedWork={removeWantedWork}
                onClearAll={handleClearAllStops}
                onLocateStop={(stop) => {
                  const b = searchIndex.boothByCode.get(stop.boothCode.toUpperCase());
                  if (b) locateBooth(b);
                }}
                onOpenCart={() => setCartOpen(true)}
                onShowOverview={() => {
                  setActiveHall(null);
                  setMobilePane('map');
                }}
                onParseImport={(text) =>
                  parseBackupInput(text, searchIndex.boothByCode, sections, validIpIdSet)
                }
                onApplyImport={(data, mode, sourceLabel) =>
                  applyImportedPlan(data, mode, sourceLabel)
                }
              />
            )}

            {tab === 'jargon' && (
              <JargonGlossary
                sections={sections}
                onPickSection={(sec, idx) => {
                  setHallFilter('ALL');
                  setSelectedSectionIndices(new Set([idx]));
                  setSelectedIpIds(new Set());
                  setActiveHall(sec.halls.length === 1 ? sec.halls[0] : null);
                  setMobilePane('map');
                }}
              />
            )}

            {tab === 'activities' && (
              <ActivitiesPanel
                activities={activities}
                commercialExtra={commercialExtra}
                cp33Samples={cp33Samples}
                boothByCode={searchIndex.boothByCode}
                onLocateBooth={locateBooth}
                onAddBoothToRoute={addBoothToRoute}
                onOpenComicPreview={() => setComicPreviewState({ open: true })}
              />
            )}
          </div>
        </aside>

        {/* Right Interactive Map Stage */}
        <main
          className={`${
            mobilePane === 'map' ? 'flex' : 'hidden'
          } md:flex relative flex-1 min-w-0 min-h-0 flex-col bg-[#eef3f9] dark:bg-slate-900`}
        >
          {/* Live Official CPP Venue Broadcast & Hall Gate Status */}
          {venueLive && !venueNoticeDismissed && (venueLive.notice || Object.values(venueLive.gates || {}).some((v) => v === false)) && (
            <div className="flex items-center justify-between gap-2 border-b border-amber-200 bg-amber-50/95 px-3 py-1 text-[11px] text-amber-950 dark:border-amber-500/30 dark:bg-amber-950/60 dark:text-amber-100 shrink-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <Megaphone className="h-3.5 w-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
                <span className="font-bold shrink-0">CPP场馆广播：</span>
                <span className="truncate">{venueLive.notice}</span>
                {Object.entries(venueLive.gates || {})
                  .filter(([, open]) => open === false)
                  .map(([hall]) => (
                    <span
                      key={hall}
                      className="shrink-0 rounded bg-rose-600 px-1.5 py-0.5 text-[10px] font-bold text-white"
                    >
                      {hall}馆暂闭
                    </span>
                  ))}
              </div>
              <button
                type="button"
                onClick={() => setVenueNoticeDismissed(true)}
                className="shrink-0 rounded p-0.5 text-amber-700 hover:bg-amber-200/70 dark:text-amber-300 dark:hover:bg-amber-500/20"
                aria-label="关闭场馆广播"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
          {activeHall === null ? (
            <CloverMap
              booths={booths}
              highlightBoothCodes={highlightBoothCodes}
              selectedBooth={selectedBooth}
              entryMode={entryMode}
              routeStart={routeStart}
              plannedRoute={plannedRoute}
              theme={resolvedTheme}
              detailOpen={Boolean(selectedBooth)}
              keyboardEnabled={!anyModalOpen}
              onSelectHall={(h) => setActiveHall(h)}
              onChangeRouteStart={handleChangeRouteStart}
            />
          ) : (
            <HallCanvasMap
              hall={activeHall}
              booths={booths}
              sections={sections}
              obstacles={obstacles}
              services={services}
              highlightBoothCodes={highlightBoothCodes}
              selectedBooth={selectedBooth}
              plannedRoute={plannedRoute}
              focusRequest={focusRequest}
              theme={resolvedTheme}
              detailOpen={Boolean(selectedBooth)}
              keyboardEnabled={!anyModalOpen}
              onSelectBooth={(b) => setSelectedBooth(b)}
              onBackToOverview={() => setActiveHall(null)}
              onSwitchHall={(h) => setActiveHall(h)}
            />
          )}

          {/* One-Handed Live Field Guide Bar: Check off current stop & jump straight to next stop */}
          {nextTodoStop && !selectedBooth && (
            <div className="pointer-events-none absolute bottom-3 left-2 right-2 z-20 flex justify-center">
              <div className="pointer-events-auto flex max-w-xl w-full items-center gap-2 rounded-2xl border border-slate-200/90 bg-white/95 px-3 py-2 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/95">
                <button
                  type="button"
                  onClick={() => {
                    const b = searchIndex.boothByCode.get(nextTodoStop.boothCode.toUpperCase());
                    if (b) locateBooth(b);
                  }}
                  className="min-w-0 flex-1 text-left"
                  title="点击直达地图定位该摊位"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-0.5 rounded-md bg-sky-600 px-1.5 py-0.5 text-[10px] font-black text-white dark:bg-sky-500 dark:text-slate-950">
                      <Navigation className="h-2.5 w-2.5" />
                      第 {nextTodoStopIndex + 1}/{plannedRoute.orderedStops.length} 站
                    </span>
                    <span className="font-black text-xs text-rose-700 dark:text-rose-300">
                      {nextTodoStop.boothCode}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                      {nextTodoStop.shopName || nextTodoStop.circleName || nextTodoStop.ip}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate">
                    {HALL_BY_KEY[nextTodoStop.hall].shortLabel}
                    {nextTodoLeg ? ` · 约 ${nextTodoLeg.distanceMeters}m (${nextTodoLeg.minutes}分)` : ''}
                    {nextTodoStop.wantedWorks && nextTodoStop.wantedWorks.length > 0
                      ? ` · 想买:${nextTodoStop.wantedWorks[0]}`
                      : ''}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => advanceFieldStop('soldout')}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-2.5 text-[11px] font-bold text-slate-700 hover:border-amber-400 hover:text-amber-800 active:scale-95 transition dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  title="标记该摊已切/买不到并跳到下一站"
                >
                  <Ban className="h-3.5 w-3.5" />
                  切了
                </button>
                <button
                  type="button"
                  onClick={() => advanceFieldStop('bought')}
                  className="inline-flex h-9 shrink-0 items-center gap-1 rounded-xl bg-emerald-600 px-3 text-xs font-black text-white hover:bg-emerald-700 active:scale-95 transition shadow-xs dark:bg-emerald-500 dark:text-slate-950"
                  title="标记已买并自动定位到下一站"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  打卡下站
                </button>
              </div>
            </div>
          )}

          {/* Selected Booth Detail Sheet */}
          {selectedBooth && (
            <BoothDetailSheet
              booth={selectedBooth}
              section={sections[selectedBooth.si]}
              activities={activities}
              commercialExtra={commercialExtra}
              boothSamples={cp33Samples?.byBooth?.[selectedBooth.c]}
              boothPromos={boothPromos?.byBooth?.[selectedBooth.c]}
              inRoute={routeBoothSet.has(selectedBooth.c)}
              isRouteStart={
                routeStart.kind === 'booth' && routeStart.boothCode === selectedBooth.c
              }
              wantedWorks={routeStopByCode.get(selectedBooth.c)?.wantedWorks || []}
              boothIndex={navBoothIndex}
              totalBooths={navBoothList.length}
              hasPrevBooth={navBoothIndex > 0}
              hasNextBooth={navBoothIndex >= 0 && navBoothIndex < navBoothList.length - 1}
              suspendShortcuts={
                comicPreviewState.open ||
                cartOpen ||
                guidesOpen ||
                changelogOpen ||
                Boolean(searchPreviewQueue)
              }
              onPrevBooth={goPrevNavBooth}
              onNextBooth={goNextNavBooth}
              onModalOpenChange={setBoothModalOpen}
              onClose={() => setSelectedBooth(null)}
              onToggleRoute={toggleBoothInRoute}
              onSetAsRouteStart={setBoothAsRouteStart}
              onBookmarkWorkToRoute={bookmarkWorkToRoute}
              onLocateOnMap={locateBooth}
              onFilterSection={(si) => {
                setHallFilter('ALL');
                setSelectedSectionIndices(new Set([si]));
                setSelectedIpIds(new Set());
              }}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (safe-area aware, comfortable thumb reach on phones) */}
      <nav className="grid grid-cols-4 border-t border-slate-200 bg-white/95 backdrop-blur md:hidden shrink-0 dark:border-slate-800 dark:bg-slate-900/95 pb-[env(safe-area-inset-bottom)]">
        <button
          type="button"
          onClick={() => {
            setTab('ips');
            setMobilePane('panel');
          }}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold ${
            mobilePane === 'panel' && tab === 'ips'
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Filter className="h-4 w-4" />
          <span>全量IP</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('search');
            setMobilePane('panel');
          }}
          className={`flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold ${
            mobilePane === 'panel' && tab !== 'ips' && tab !== 'route'
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Search className="h-4 w-4" />
          <span>搜刊/黑话</span>
        </button>

        <button
          type="button"
          onClick={() => setMobilePane('map')}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold ${
            mobilePane === 'map'
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <MapIcon className="h-4 w-4" />
          <span>地图</span>
          {highlightBoothCodes.size > 0 && (
            <span className="absolute top-1 right-4 rounded-full bg-amber-500 px-1.5 text-[9px] font-black text-white">
              {highlightBoothCodes.size > 999 ? '999+' : highlightBoothCodes.size}
            </span>
          )}
        </button>

        <button
          type="button"
          onClick={() => {
            setTab('route');
            setMobilePane('panel');
          }}
          className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[11px] font-bold ${
            mobilePane === 'panel' && tab === 'route'
              ? 'text-sky-600 dark:text-sky-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Route className="h-4 w-4" />
          <span>路线({routeStops.length})</span>
        </button>
      </nav>
      {/* In-app Modals: Official High-Res Guides, Cover Grid Gallery & Search Work Queue Preview */}
      {guidesOpen && <OfficialGuidesModal onClose={() => setGuidesOpen(false)} />}
      {coverGallery && (
        <BoothCoverGalleryModal
          title={coverGallery.title}
          subtitle={coverGallery.subtitle}
          booths={coverGallery.booths}
          sections={sections}
          commercialExtra={commercialExtra}
          cp33Samples={cp33Samples}
          boothPromos={boothPromos}
          routeBoothSet={routeBoothSet}
          onOpenBooth={locateBooth}
          onOpenWorkPreview={openBoothWorkPreview}
          onToggleRoute={toggleBoothInRoute}
          onClose={() => setCoverGallery(null)}
        />
      )}
      {cartOpen && (
        <CartPreviewModal
          plannedRoute={plannedRoute}
          boothByCode={searchIndex.boothByCode}
          onOpenWorkPreview={(booth, works, index) => {
            setSearchPreviewQueue({
              works,
              index,
              boothLabels: works.map(
                () => `${booth.c} · ${booth.sn || booth.cn || HALL_BY_KEY[booth.h].shortLabel}`
              ),
              booths: works.map(() => booth),
            });
          }}
          onLocateStop={(stop) => {
            const b = searchIndex.boothByCode.get(stop.boothCode.toUpperCase());
            if (b) locateBooth(b);
          }}
          onUpdateEntryMeta={updateCartEntryMeta}
          onRemoveStop={(id) =>
            setRouteStops((prev) => prev.filter((s) => s.id !== id))
          }
          onRemoveWantedWork={removeWantedWork}
          onOpenRoutePanel={() => {
            setTab('route');
            setSidebarOpen(true);
            setMobilePane('panel');
          }}
          onClose={() => setCartOpen(false)}
        />
      )}
      {changelogOpen && (
        <div
          className="fixed inset-0 z-[110] flex items-center justify-center bg-slate-950/75 p-4 backdrop-blur-sm"
          role="dialog"
          aria-modal="true"
          aria-label="版本更新说明"
          onClick={(e) => {
            if (e.target === e.currentTarget) setChangelogOpen(false);
          }}
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-4 shadow-2xl space-y-3 dark:border-slate-700 dark:bg-slate-900">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 pb-2.5 dark:border-slate-800">
              <div className="flex items-center gap-2">
                <span className="rounded-lg bg-sky-600 px-2 py-0.5 text-xs font-mono font-black text-white dark:bg-sky-500 dark:text-slate-950">
                  {APP_VERSION}
                </span>
                <h2 className="text-sm font-black text-slate-900 dark:text-white">
                  CP33 地理人教版 · 更新日志
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setChangelogOpen(false)}
                className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-2.5 text-xs font-bold text-slate-800 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
              >
                <X className="h-4 w-4" />
                关闭
              </button>
            </div>
            <div className="space-y-3 max-h-[65dvh] overflow-y-auto pr-1">
              {APP_CHANGELOG.map((rel) => (
                <div
                  key={rel.version}
                  className="rounded-xl border border-slate-200 bg-slate-50 p-3 space-y-1.5 dark:border-slate-700/80 dark:bg-slate-800/60"
                >
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[11px] font-mono font-black text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                      {rel.version}
                    </span>
                    <span className="text-xs font-bold text-slate-900 dark:text-white">
                      {rel.summary}
                    </span>
                  </div>
                  <ul className="space-y-1 text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed list-disc pl-4">
                    {rel.bullets.map((b, i) => (
                      <li key={i}>{b}</li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
      {comicPreviewState.open && cp33Samples && (
        <ComicPreviewModal
          samplesData={cp33Samples}
          boothByCode={searchIndex.boothByCode}
          routeBoothSet={routeBoothSet}
          routeStopByCode={routeStopByCode}
          initialComicId={comicPreviewState.comicId ?? null}
          initialQuery={comicPreviewState.initialQuery || ''}
          onLocateBooth={locateBooth}
          onBookmarkWorkToRoute={bookmarkWorkToRoute}
          onClose={() => setComicPreviewState({ open: false })}
        />
      )}
      {searchPreviewQueue && (() => {
        const curBooth = searchPreviewQueue.booths[searchPreviewQueue.index];
        return (
          <WorkDetailModal
            work={searchPreviewQueue.works[searchPreviewQueue.index] || null}
            worksList={searchPreviewQueue.works}
            currentWorkIndex={searchPreviewQueue.index}
            onSelectWorkIndex={(idx) =>
              setSearchPreviewQueue((prev) => (prev ? { ...prev, index: idx } : null))
            }
            boothLabel={searchPreviewQueue.boothLabels[searchPreviewQueue.index]}
            inRoute={curBooth ? routeBoothSet.has(curBooth.c) : false}
            wantedWorks={curBooth ? routeStopByCode.get(curBooth.c)?.wantedWorks || [] : []}
            onBookmarkToRoute={
              curBooth ? (workName) => bookmarkWorkToRoute(curBooth, workName) : undefined
            }
            onClose={() => setSearchPreviewQueue(null)}
          />
        );
      })()}
    </div>
  );
}
