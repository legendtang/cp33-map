import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Compass,
  Gift,
  Layers,
  Loader2,
  Map as MapIcon,
  MapPin,
  Plus,
  Route,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import type {
  ActivityItem,
  CompactBooth,
  EntryTicketMode,
  HallKey,
  ObstacleRect,
  RouteStop,
  SectionInfo,
  ServicePoint,
} from './types';
import { buildSearchIndex, QUICK_IP_CHIPS, runSearch } from './lib/jargon';
import { HALL_BY_KEY, translateBoothCode } from './lib/venue';
import { planRoute } from './lib/routing';
import { CloverMap } from './components/CloverMap';
import { HallCanvasMap } from './components/HallCanvasMap';
import { BoothDetailSheet } from './components/BoothDetailSheet';
import { RoutePanel } from './components/RoutePanel';
import { JargonGlossary } from './components/JargonGlossary';
import { ActivitiesPanel } from './components/ActivitiesPanel';

type SidebarTab = 'search' | 'route' | 'jargon' | 'activities';

const STORAGE_STOPS_KEY = 'cp33_route_stops_v1';
const STORAGE_ENTRY_KEY = 'cp33_entry_mode_v1';

export default function App() {
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sections, setSections] = useState<SectionInfo[]>([]);
  const [booths, setBooths] = useState<CompactBooth[]>([]);
  const [obstacles, setObstacles] = useState<ObstacleRect[]>([]);
  const [services, setServices] = useState<ServicePoint[]>([]);
  const [activities, setActivities] = useState<ActivityItem[]>([]);

  const [tab, setTab] = useState<SidebarTab>('search');
  const [mobilePane, setMobilePane] = useState<'panel' | 'map'>('panel');
  const [query, setQuery] = useState('');
  const [hallFilter, setHallFilter] = useState<HallKey | 'ALL'>('ALL');
  const [activeHall, setActiveHall] = useState<HallKey | null>(null);
  const [selectedBooth, setSelectedBooth] = useState<CompactBooth | null>(null);
  const [focusRequest, setFocusRequest] = useState<{ boothCode: string; seq: number } | null>(null);
  const [activeSectionRaw, setActiveSectionRaw] = useState<string | null>(null);

  const [entryMode, setEntryMode] = useState<EntryTicketMode>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_ENTRY_KEY);
      if (saved === 'regular' || saved === 'vip' || saved === 'coser') return saved;
    } catch {}
    return 'regular';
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
      localStorage.setItem(STORAGE_STOPS_KEY, JSON.stringify(routeStops));
    } catch {}
  }, [routeStops]);

  // Load static CP33 datasets in parallel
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
    ])
      .then(([secData, boothData, extraData]) => {
        if (cancelled) return;
        setSections(secData);
        setBooths(boothData);
        setObstacles(extraData.obstacles || []);
        setServices(extraData.services || []);
        setActivities(extraData.activities || []);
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

  const searchIndex = useMemo(() => buildSearchIndex(sections, booths), [sections, booths]);

  const searchResults = useMemo(
    () => runSearch(query, sections, booths, searchIndex, hallFilter),
    [query, sections, booths, searchIndex, hallFilter]
  );

  // Determine which booths to highlight on both cloverleaf and single-hall maps
  const highlightBoothCodes = useMemo(() => {
    const set = new Set<string>();
    if (activeSectionRaw !== null) {
      const si = sections.findIndex((s) => s.raw === activeSectionRaw);
      if (si >= 0) {
        for (const b of booths) {
          if (b.si === si) set.add(b.c);
        }
        return set;
      }
    }
    if (query.trim()) {
      // Include all booths from strongly matched sections + direct booth matches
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
  }, [activeSectionRaw, query, sections, booths, searchResults, hallFilter]);

  const plannedRoute = useMemo(() => planRoute(routeStops, entryMode), [routeStops, entryMode]);

  const routeBoothSet = useMemo(() => new Set(routeStops.map((s) => s.boothCode)), [routeStops]);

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

  const addRepresentativeSectionStop = useCallback(
    (sec: SectionInfo) => {
      const si = sections.findIndex((s) => s.raw === sec.raw);
      if (si < 0) return;
      const inSec = booths.filter((b) => b.si === si);
      if (inSec.length === 0) return;
      // Pick the centroid-most booth in the primary hall so the user lands right in the middle of that IP zone
      const primaryHall = sec.halls[0] || inSec[0].h;
      const hallGroup = inSec.filter((b) => b.h === primaryHall);
      const mid = hallGroup[Math.floor(hallGroup.length / 2)] || inSec[0];
      addBoothToRoute(mid);
      setTab('route');
    },
    [sections, booths, addBoothToRoute]
  );

  const locateBooth = useCallback((booth: CompactBooth) => {
    setSelectedBooth(booth);
    setActiveHall(booth.h);
    setMobilePane('map');
    setFocusRequest((prev) => ({ boothCode: booth.c, seq: (prev?.seq || 0) + 1 }));
  }, []);

  const focusSectionOnMap = useCallback((sec: SectionInfo) => {
    setActiveSectionRaw(sec.raw);
    setQuery(sec.raw || sec.ip);
    if (sec.halls.length === 1) {
      setActiveHall(sec.halls[0]);
    } else {
      setActiveHall(null);
    }
    setMobilePane('map');
  }, []);

  if (loading) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-950 text-slate-200">
        <Loader2 className="h-8 w-8 animate-spin text-sky-400" />
        <div className="text-sm font-semibold">正在载入 CP33 10,745 个摊位与 535 个黑话词典…</div>
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center gap-2 bg-slate-950 p-6 text-center text-rose-300">
        <div className="text-base font-bold">地图数据加载失败</div>
        <div className="text-xs text-slate-400">{loadError}</div>
      </div>
    );
  }

  const hallList: Array<HallKey | 'ALL'> = ['ALL', '壹', '贰', '叁', '肆', '伍', '陆', '捌'];

  return (
    <div className="flex h-full w-full flex-col bg-slate-950 text-slate-100">
      {/* Top Compact Header */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-slate-800 bg-slate-900/95 px-3">
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-sky-400 to-indigo-500 text-xs font-black text-slate-950">
            CP
          </div>
          <div className="min-w-0">
            <h1 className="text-sm font-black tracking-tight text-white truncate">
              CP33 人话导览地图
            </h1>
            <p className="hidden sm:block text-[10px] text-slate-400 truncate">
              黑话秒懂 · IP搜刊搜摊 · 虹桥枢纽直达路线 · 10,745 摊高清矢量图
            </p>
          </div>
        </div>

        {/* Mobile View Switcher */}
        <div className="flex items-center gap-1 md:hidden">
          <button
            type="button"
            onClick={() => setMobilePane('panel')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
              mobilePane === 'panel' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <Search className="h-3.5 w-3.5" />
            搜索/路线
          </button>
          <button
            type="button"
            onClick={() => setMobilePane('map')}
            className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-bold ${
              mobilePane === 'map' ? 'bg-sky-500 text-slate-950' : 'bg-slate-800 text-slate-300'
            }`}
          >
            <MapIcon className="h-3.5 w-3.5" />
            地图
            {highlightBoothCodes.size > 0 && (
              <span className="rounded-full bg-amber-400 px-1 text-[10px] text-slate-950">
                {highlightBoothCodes.size}
              </span>
            )}
          </button>
        </div>

        {/* Desktop Quick Status */}
        <div className="hidden md:flex items-center gap-2 text-xs">
          {highlightBoothCodes.size > 0 && (
            <button
              type="button"
              onClick={() => {
                setQuery('');
                setActiveSectionRaw(null);
              }}
              className="inline-flex items-center gap-1 rounded-full bg-amber-400/20 border border-amber-400/40 px-2.5 py-1 text-[11px] font-semibold text-amber-300 hover:bg-amber-400/30"
            >
              地图高亮 {highlightBoothCodes.size} 摊
              <X className="h-3 w-3" />
            </button>
          )}
          <button
            type="button"
            onClick={() => setTab('route')}
            className="inline-flex items-center gap-1.5 rounded-full border border-sky-500/40 bg-sky-500/15 px-3 py-1 text-xs font-bold text-sky-300 hover:bg-sky-500/25"
          >
            <Route className="h-3.5 w-3.5" />
            虹桥入场路线（{routeStops.length}站）
          </button>
        </div>
      </header>

      {/* Main Split Workspace */}
      <div className="relative flex flex-1 min-h-0 overflow-hidden">
        {/* Left Control / Search / Route / Jargon Panel */}
        <aside
          className={`${
            mobilePane === 'panel' ? 'flex' : 'hidden'
          } md:flex w-full md:w-[430px] shrink-0 flex-col border-r border-slate-800 bg-slate-950 min-h-0`}
        >
          {/* 4 Main Tabs */}
          <nav className="grid grid-cols-4 gap-1 border-b border-slate-800 bg-slate-900/70 p-1.5 shrink-0">
            {[
              { id: 'search', label: '搜IP/摊/刊', icon: Search },
              { id: 'route', label: `路线(${routeStops.length})`, icon: Route },
              { id: 'jargon', label: '黑话翻译', icon: Sparkles },
              { id: 'activities', label: '集章/邮票', icon: Gift },
            ].map((item) => {
              const Icon = item.icon;
              const active = tab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id as SidebarTab)}
                  className={`flex flex-col items-center justify-center gap-0.5 rounded-lg py-1.5 text-[11px] font-bold transition ${
                    active
                      ? 'bg-sky-500 text-slate-950 shadow-sm'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-slate-100'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Tab Content Area */}
          <div className="flex-1 overflow-y-auto px-3 pt-3 min-h-0">
            {tab === 'search' && (
              <div className="space-y-3 pb-6">
                {/* Search Input */}
                <div className="relative">
                  <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => {
                      setQuery(e.target.value);
                      setActiveSectionRaw(null);
                    }}
                    placeholder="搜真实IP(明日方舟/崩铁/鬼灭)、黑话、刊物、摊位(如8馆辛78)..."
                    className="w-full rounded-xl border border-slate-700 bg-slate-900 pl-9 pr-9 py-2 text-xs text-white placeholder:text-slate-500 focus:border-sky-400 focus:outline-none"
                  />
                  {query && (
                    <button
                      type="button"
                      onClick={() => {
                        setQuery('');
                        setActiveSectionRaw(null);
                      }}
                      className="absolute right-2.5 top-2 rounded p-0.5 text-slate-400 hover:text-white"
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
                        className={`shrink-0 rounded-lg px-2 py-1 text-[11px] font-semibold transition ${
                          active
                            ? 'bg-sky-500/25 border border-sky-400 text-sky-200'
                            : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        {hk === 'ALL' ? '全馆' : `${HALL_BY_KEY[hk].shortLabel}(${hk})`}
                      </button>
                    );
                  })}
                </div>

                {/* Empty query state: Hot IP chips + Quick Hall Cards */}
                {!query.trim() ? (
                  <div className="space-y-4">
                    <div className="space-y-2">
                      <div className="flex items-center justify-between text-xs font-bold text-slate-300">
                        <span>热门 IP 一键直达（已自动翻译官方黑话）</span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {QUICK_IP_CHIPS.map((chip) => (
                          <button
                            key={chip.label}
                            type="button"
                            onClick={() => {
                              setQuery(chip.query);
                              setActiveSectionRaw(null);
                            }}
                            className="rounded-lg border border-slate-800 bg-slate-900 px-2.5 py-1.5 text-xs font-medium text-slate-200 hover:border-sky-400 hover:text-sky-300 transition"
                          >
                            {chip.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* 7 Halls Plain-Chinese Directory */}
                    <div className="space-y-2">
                      <div className="text-xs font-bold text-slate-300 flex items-center gap-1.5">
                        <Layers className="h-3.5 w-3.5 text-sky-400" />
                        7 大展馆一眼看懂（点展馆直接看高清矢量图）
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
                              className="w-full text-left rounded-xl border border-slate-800 bg-slate-900/70 p-2.5 hover:border-sky-500/60 transition flex items-start justify-between gap-2"
                            >
                              <div className="min-w-0">
                                <div className="flex items-center gap-2">
                                  <span className="text-xs font-black text-white">{hm.fullLabel}</span>
                                  <span className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-300">
                                    {hm.wing}
                                  </span>
                                </div>
                                <div className="mt-0.5 text-[11px] text-slate-400">{hm.highlights}</div>
                              </div>
                              <Compass className="h-4 w-4 shrink-0 text-slate-500 mt-0.5" />
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* 1. Matched IP / Sections */}
                    {searchResults.sections.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-xs font-bold text-sky-300">
                          <span>匹配 IP / 专区（{searchResults.sections.length}）</span>
                          <button
                            type="button"
                            onClick={() => {
                              setActiveHall(null);
                              setMobilePane('map');
                            }}
                            className="text-[11px] text-amber-300 hover:underline"
                          >
                            在四叶草全图查看分布 →
                          </button>
                        </div>

                        {searchResults.sections.slice(0, 12).map(({ section }) => (
                          <div
                            key={section.raw || '__empty__'}
                            className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2"
                          >
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <div className="text-sm font-bold text-white">{section.ip}</div>
                                <div className="text-[11px] text-slate-300 leading-snug mt-0.5">
                                  {section.plain}
                                </div>
                                {section.raw && (
                                  <div className="text-[10px] text-amber-300/80 mt-0.5 font-mono">
                                    官方原黑话：{section.raw}
                                  </div>
                                )}
                              </div>
                              <span className="shrink-0 rounded-full bg-sky-500/20 px-2 py-0.5 text-[11px] font-bold text-sky-300">
                                {section.count} 摊
                              </span>
                            </div>

                            {/* Sample real publications in this section */}
                            {section.samples.length > 0 && (
                              <div className="rounded-lg bg-slate-950/70 p-2 space-y-1 border border-slate-800/80">
                                <div className="text-[10px] font-semibold text-slate-400 flex items-center gap-1">
                                  <BookOpen className="h-3 w-3 text-emerald-400" />
                                  本区实测代表刊物/制品（点下方摊位可查全摊清单）：
                                </div>
                                <div className="flex flex-wrap gap-1">
                                  {section.samples.slice(0, 4).map((w) => (
                                    <button
                                      key={w.id}
                                      type="button"
                                      onClick={() => {
                                        const b = searchIndex.boothByCircle.get(w.circleId);
                                        if (b) locateBooth(b);
                                      }}
                                      className="rounded bg-slate-800 px-1.5 py-0.5 text-[10px] text-slate-200 hover:bg-sky-500/20 hover:text-sky-200 truncate max-w-[180px]"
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
                              {section.halls.map((h) => (
                                <button
                                  key={h}
                                  type="button"
                                  onClick={() => {
                                    setActiveSectionRaw(section.raw);
                                    setActiveHall(h);
                                    setMobilePane('map');
                                  }}
                                  className="inline-flex items-center gap-1 rounded-lg bg-slate-800 px-2 py-1 text-[11px] font-semibold text-slate-100 hover:bg-sky-500 hover:text-slate-950 transition"
                                >
                                  <MapPin className="h-3 w-3" />
                                  进 {HALL_BY_KEY[h].shortLabel}({h}) 看精图
                                </button>
                              ))}
                              <button
                                type="button"
                                onClick={() => addRepresentativeSectionStop(section)}
                                className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-2 py-1 text-[11px] font-semibold text-emerald-300 hover:bg-emerald-500/25"
                              >
                                <Plus className="h-3 w-3" />
                                加专区中心进路线
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* 2. Matched Sampled Publications */}
                    {searchResults.works.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-bold text-emerald-300">
                          匹配代表刊物 / 制品（{searchResults.works.length}）
                        </div>
                        <div className="space-y-1.5">
                          {searchResults.works.slice(0, 15).map((w) => (
                            <button
                              key={w.id}
                              type="button"
                              onClick={() => w.booth && locateBooth(w.booth)}
                              className="w-full text-left rounded-xl border border-slate-800 bg-slate-950/75 p-2.5 hover:border-emerald-500/50 transition space-y-1"
                            >
                              <div className="flex items-start justify-between gap-2">
                                <span className="text-xs font-bold text-white">{w.name}</span>
                                {w.type && (
                                  <span className="shrink-0 rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] text-indigo-300">
                                    {w.type}
                                  </span>
                                )}
                              </div>
                              <div className="flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                                {w.booth && (
                                  <span className="font-bold text-rose-300">
                                    {w.booth.c} ({HALL_BY_KEY[w.booth.h].shortLabel})
                                  </span>
                                )}
                                <span className="text-emerald-300/90">原作：{w.theme || w.section.ip}</span>
                                {w.booth?.sn && <span className="truncate">摊名：{w.booth.sn}</span>}
                              </div>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 3. Matched Individual Booths */}
                    {searchResults.booths.length > 0 && (
                      <div className="space-y-2">
                        <div className="text-xs font-bold text-rose-300">
                          匹配具体铺位（展示前 {Math.min(60, searchResults.booths.length)} 摊，点击看完整刊物）
                        </div>
                        <div className="space-y-1.5">
                          {searchResults.booths.slice(0, 60).map(({ booth, section }) => {
                            const added = routeBoothSet.has(booth.c);
                            return (
                              <div
                                key={booth.c}
                                className="flex items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/75 p-2.5 hover:border-sky-500/50 transition"
                              >
                                <button
                                  type="button"
                                  onClick={() => locateBooth(booth)}
                                  className="min-w-0 flex-1 text-left"
                                >
                                  <div className="flex items-center gap-1.5">
                                    <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-xs font-black text-rose-300">
                                      {booth.c}
                                    </span>
                                    <span className="text-xs font-bold text-white truncate">
                                      {booth.sn || booth.cn || booth.c}
                                    </span>
                                  </div>
                                  <div className="mt-0.5 text-[11px] text-sky-300/90 truncate">
                                    {section.ip}
                                  </div>
                                  <div className="text-[10px] text-slate-400 truncate">
                                    {translateBoothCode(booth.c, booth.h)}
                                  </div>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => toggleBoothInRoute(booth)}
                                  className={`shrink-0 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                                    added
                                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40'
                                      : 'bg-slate-800 text-slate-200 hover:bg-sky-500 hover:text-slate-950'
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

                    {searchResults.sections.length === 0 &&
                      searchResults.booths.length === 0 &&
                      searchResults.works.length === 0 && (
                        <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-5 text-center text-xs text-slate-400 space-y-1">
                          <div className="font-semibold text-slate-200">没有找到「{query}」</div>
                          <div>试试搜索原作中文简称（如 崩铁、方舟、鬼灭）、英文名，或切到「全馆」筛选。</div>
                        </div>
                      )}
                  </div>
                )}
              </div>
            )}

            {tab === 'route' && (
              <RoutePanel
                entryMode={entryMode}
                plannedRoute={plannedRoute}
                onChangeEntryMode={setEntryMode}
                onToggleDone={(id) =>
                  setRouteStops((prev) =>
                    prev.map((s) => (s.id === id ? { ...s, done: !s.done } : s))
                  )
                }
                onRemoveStop={(id) =>
                  setRouteStops((prev) => prev.filter((s) => s.id !== id))
                }
                onClearAll={() => setRouteStops([])}
                onLocateStop={(stop) => {
                  const b = searchIndex.boothByCode.get(stop.boothCode.toUpperCase());
                  if (b) locateBooth(b);
                }}
                onShowOverview={() => {
                  setActiveHall(null);
                  setMobilePane('map');
                }}
              />
            )}

            {tab === 'jargon' && (
              <JargonGlossary sections={sections} onPickSection={focusSectionOnMap} />
            )}

            {tab === 'activities' && (
              <ActivitiesPanel
                activities={activities}
                boothByCode={searchIndex.boothByCode}
                onLocateBooth={locateBooth}
                onAddBoothToRoute={addBoothToRoute}
              />
            )}
          </div>
        </aside>

        {/* Right Interactive Map Stage */}
        <main
          className={`${
            mobilePane === 'map' ? 'flex' : 'hidden'
          } md:flex relative flex-1 min-w-0 min-h-0 flex-col bg-[#080f1e]`}
        >
          {activeHall === null ? (
            <CloverMap
              booths={booths}
              highlightBoothCodes={highlightBoothCodes}
              selectedBooth={selectedBooth}
              entryMode={entryMode}
              plannedRoute={plannedRoute}
              onSelectHall={(h) => setActiveHall(h)}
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
              onSelectBooth={(b) => setSelectedBooth(b)}
              onBackToOverview={() => setActiveHall(null)}
              onSwitchHall={(h) => setActiveHall(h)}
            />
          )}

          {/* Selected Booth Detail Sheet */}
          {selectedBooth && (
            <BoothDetailSheet
              booth={selectedBooth}
              section={sections[selectedBooth.si]}
              activities={activities}
              inRoute={routeBoothSet.has(selectedBooth.c)}
              onClose={() => setSelectedBooth(null)}
              onToggleRoute={toggleBoothInRoute}
              onLocateOnMap={locateBooth}
              onFilterSection={(raw) => {
                setActiveSectionRaw(raw);
                setQuery(raw);
              }}
            />
          )}
        </main>
      </div>
    </div>
  );
}
