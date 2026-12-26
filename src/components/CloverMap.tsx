import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Compass, Maximize2, Minus, Plus, X } from 'lucide-react';
import type { CompactBooth, EntryTicketMode, HallKey, PlannedRoute, RouteStartPoint } from '../types';
import type { ResolvedTheme } from '../lib/theme';
import {
  CLOVER_CENTER,
  ENTRY_PRESETS,
  HALL_7_POLYGON_GLOBAL,
  HALLS,
  hallToGlobal,
  PLAZA_RADIUS,
} from '../lib/venue';
import { findDirectionalHall } from '../lib/spatialNav';

interface CloverMapProps {
  booths: CompactBooth[];
  highlightBoothCodes: Set<string>;
  selectedBooth: CompactBooth | null;
  entryMode: EntryTicketMode;
  routeStart: RouteStartPoint;
  plannedRoute: PlannedRoute;
  theme: ResolvedTheme;
  detailOpen: boolean;
  keyboardEnabled: boolean;
  onSelectHall: (hall: HallKey) => void;
  onChangeRouteStart: (start: RouteStartPoint) => void;
}

const LIGHT_HALL_STYLES: Record<HallKey, { fill: string; stroke: string; title: string; sub: string }> = {
  壹: { fill: '#dbeafe', stroke: '#3b82f6', title: '#0f172a', sub: '#1e3a8a' },
  贰: { fill: '#e0f2fe', stroke: '#0284c7', title: '#0f172a', sub: '#0c4a6e' },
  叁: { fill: '#fef3c7', stroke: '#d97706', title: '#0f172a', sub: '#78350f' },
  肆: { fill: '#ffedd5', stroke: '#ea580c', title: '#0f172a', sub: '#7c2d12' },
  伍: { fill: '#ffe4e6', stroke: '#e11d48', title: '#0f172a', sub: '#881337' },
  陆: { fill: '#fce7f3', stroke: '#db2777', title: '#0f172a', sub: '#831843' },
  捌: { fill: '#d1fae5', stroke: '#059669', title: '#0f172a', sub: '#064e3b' },
};

const DARK_HALL_STYLES: Record<HallKey, { fill: string; stroke: string; title: string; sub: string }> = {
  壹: { fill: '#1e3a5f', stroke: '#60a5fa', title: '#f8fafc', sub: '#bae6fd' },
  贰: { fill: '#173854', stroke: '#38bdf8', title: '#f8fafc', sub: '#bae6fd' },
  叁: { fill: '#45351a', stroke: '#fbbf24', title: '#f8fafc', sub: '#fde68a' },
  肆: { fill: '#4a2f18', stroke: '#fb923c', title: '#f8fafc', sub: '#fed7aa' },
  伍: { fill: '#4c1f2b', stroke: '#fb7185', title: '#f8fafc', sub: '#fecdd3' },
  陆: { fill: '#4a1d35', stroke: '#f472b6', title: '#f8fafc', sub: '#fbcfe8' },
  捌: { fill: '#173e30', stroke: '#34d399', title: '#f8fafc', sub: '#a7f3d0' },
};

export const CloverMap: React.FC<CloverMapProps> = ({
  booths,
  highlightBoothCodes,
  selectedBooth,
  entryMode,
  routeStart,
  plannedRoute,
  theme,
  detailOpen,
  keyboardEnabled,
  onSelectHall,
  onChangeRouteStart,
}) => {
  const stageRef = useRef<HTMLDivElement>(null);
  const [cam, setCam] = useState({ scale: 1, tx: 0, ty: 0 });
  const [focusedHall, setFocusedHall] = useState<HallKey | null>(null);
  const dragRef = useRef({ active: false, moved: false, startX: 0, startY: 0, origTx: 0, origTy: 0 });

  const zoomStage = useCallback((factor: number) => {
    setCam((prev) => {
      const nextScale = Math.max(0.85, Math.min(3.5, prev.scale * factor));
      if (nextScale <= 1.02 && factor < 1) return { scale: 1, tx: 0, ty: 0 };
      const ratio = nextScale / prev.scale;
      return {
        scale: nextScale,
        tx: prev.tx * ratio,
        ty: prev.ty * ratio,
      };
    });
  }, []);

  // Native non-passive wheel & Safari gesture handlers so trackpad pinch zooms the clover map, NOT the whole webpage
  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.ctrlKey) {
        const clamped = Math.max(-80, Math.min(80, e.deltaY));
        zoomStage(Math.exp(-clamped * 0.012));
      } else if (Math.abs(e.deltaX) > 0) {
        setCam((prev) => ({ ...prev, tx: prev.tx - e.deltaX, ty: prev.ty - e.deltaY }));
      } else {
        const clamped = Math.max(-120, Math.min(120, e.deltaY));
        zoomStage(Math.exp(-clamped * 0.0025));
      }
    };

    let gestureBase = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureBase = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale?: number };
      if (typeof ge.scale === 'number' && ge.scale > 0) {
        zoomStage(ge.scale / gestureBase);
        gestureBase = ge.scale;
      }
    };
    const onGestureEnd = (e: Event) => e.preventDefault();

    el.addEventListener('wheel', onWheel, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    el.addEventListener('gestureend', onGestureEnd, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
    };
  }, [zoomStage]);

  // Keyboard spatial hall focus (Arrow keys + Enter) and WASD / Shift+Arrow camera pan
  useEffect(() => {
    if (!keyboardEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Arrow keys without Shift = step focus across the 7 exhibition halls spatially!
      if (!e.shiftKey) {
        if (e.key === 'ArrowUp' || e.key === 'ArrowDown' || e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const dir =
            e.key === 'ArrowUp'
              ? 'up'
              : e.key === 'ArrowDown'
              ? 'down'
              : e.key === 'ArrowLeft'
              ? 'left'
              : 'right';
          setFocusedHall((prev) => {
            if (!prev) return selectedBooth?.h || '壹';
            return findDirectionalHall(prev, dir);
          });
          return;
        }
        if (e.key === 'Enter' && focusedHall && !detailOpen) {
          e.preventDefault();
          onSelectHall(focusedHall);
          return;
        }
      }

      const step = e.shiftKey ? 180 : 90;
      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          e.preventDefault();
          setCam((p) => ({ ...p, ty: p.ty + step }));
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          setCam((p) => ({ ...p, ty: p.ty - step }));
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          setCam((p) => ({ ...p, tx: p.tx + step }));
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          setCam((p) => ({ ...p, tx: p.tx - step }));
          break;
        case '+':
        case '=':
          e.preventDefault();
          zoomStage(1.25);
          break;
        case '-':
        case '_':
          e.preventDefault();
          zoomStage(1 / 1.25);
          break;
        case '0':
          e.preventDefault();
          setCam({ scale: 1, tx: 0, ty: 0 });
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keyboardEnabled, zoomStage, focusedHall, selectedBooth?.h, detailOpen, onSelectHall]);

  const activeGateMode: EntryTicketMode | null = routeStart.kind === 'gate' ? routeStart.entryMode : null;
  const isDark = theme === 'dark';

  const palette = isDark
    ? {
        stageBg: 'bg-slate-900',
        dotGrid: 'rgba(148,163,184,0.22)',
        roadFill: '#1e293b',
        roadStroke: '#334155',
        roadText: '#cbd5e1',
        plazaFill: '#1e293b',
        plazaStroke: '#475569',
        plazaRing: '#334155',
        plazaTitle: '#f1f5f9',
        plazaSub: '#cbd5e1',
        hall7Fill: '#1e293b',
        hall7Text: '#e2e8f0',
        hall7Sub: '#7dd3fc',
        metroFill: '#112a22',
        metroStroke: '#22c55e',
        metroTitle: '#4ade80',
        metroText: '#e2e8f0',
        metroSub: '#86efac',
        hubFill: '#172a4a',
        hubStroke: '#38bdf8',
        hubTitle: '#ffffff',
        hubAccent: '#fde047',
        hubSub: '#bae6fd',
        secBadgeFill: '#1e293b',
        secBadgeTextVip: '#bef264',
        secBadgeTextCoser: '#fde68a',
        routeStroke: '#38bdf8',
        dotFill: '#facc15',
        dotStroke: '#0f172a',
        badgeBg: '#facc15',
        badgeText: '#0f172a',
      }
    : {
        stageBg: 'bg-[#eef3f9]',
        dotGrid: 'rgba(100,116,139,0.22)',
        roadFill: '#ffffff',
        roadStroke: '#cbd5e1',
        roadText: '#475569',
        plazaFill: '#ffffff',
        plazaStroke: '#94a3b8',
        plazaRing: '#cbd5e1',
        plazaTitle: '#0f172a',
        plazaSub: '#475569',
        hall7Fill: '#e2e8f0',
        hall7Text: '#1e293b',
        hall7Sub: '#0369a1',
        metroFill: '#ecfdf5',
        metroStroke: '#16a34a',
        metroTitle: '#15803d',
        metroText: '#0f172a',
        metroSub: '#166534',
        hubFill: '#eff6ff',
        hubStroke: '#0284c7',
        hubTitle: '#0f172a',
        hubAccent: '#0369a1',
        hubSub: '#334155',
        secBadgeFill: '#ffffff',
        secBadgeTextVip: '#3f6212',
        secBadgeTextCoser: '#b45309',
        routeStroke: '#0284c7',
        dotFill: '#d97706',
        dotStroke: '#ffffff',
        badgeBg: '#0f172a',
        badgeText: '#fde047',
      };

  const hallPalette = isDark ? DARK_HALL_STYLES : LIGHT_HALL_STYLES;

  const { hallMatchCount, matchDots } = useMemo(() => {
    const counts: Partial<Record<HallKey, number>> = {};
    const dots: Array<{ x: number; y: number; code: string }> = [];
    if (highlightBoothCodes.size === 0) {
      return { hallMatchCount: counts, matchDots: dots };
    }
    const stride = highlightBoothCodes.size > 400 ? Math.ceil(highlightBoothCodes.size / 360) : 1;
    let seen = 0;
    for (const b of booths) {
      if (highlightBoothCodes.has(b.c)) {
        counts[b.h] = (counts[b.h] || 0) + 1;
        if (seen % stride === 0) {
          const g = hallToGlobal(b.h, { x: b.x + b.w / 2, y: b.y + b.ht / 2 });
          dots.push({ x: g.x, y: g.y, code: b.c });
        }
        seen++;
      }
    }
    return { hallMatchCount: counts, matchDots: dots };
  }, [booths, highlightBoothCodes]);

  const selectedGlobal = useMemo(() => {
    if (!selectedBooth) return null;
    return hallToGlobal(selectedBooth.h, {
      x: selectedBooth.x + selectedBooth.w / 2,
      y: selectedBooth.y + selectedBooth.ht / 2,
    });
  }, [selectedBooth]);

  return (
    <div
      ref={stageRef}
      className={`relative h-full w-full overflow-hidden ${palette.stageBg} touch-none select-none flex items-center justify-center transition-colors cursor-grab active:cursor-grabbing`}
      onMouseDown={(e) => {
        dragRef.current = {
          active: true,
          moved: false,
          startX: e.clientX,
          startY: e.clientY,
          origTx: cam.tx,
          origTy: cam.ty,
        };
      }}
      onMouseMove={(e) => {
        if (!dragRef.current.active) return;
        const dx = e.clientX - dragRef.current.startX;
        const dy = e.clientY - dragRef.current.startY;
        if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
        setCam((prev) => ({ ...prev, tx: dragRef.current.origTx + dx, ty: dragRef.current.origTy + dy }));
      }}
      onMouseUp={() => {
        dragRef.current.active = false;
      }}
      onMouseLeave={() => {
        dragRef.current.active = false;
      }}
    >
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: `radial-gradient(circle at 1px 1px, ${palette.dotGrid} 1px, transparent 0)`,
          backgroundSize: '26px 26px',
        }}
      />

      <svg
        viewBox="-650 -520 10500 10100"
        className="h-full w-full max-h-full max-w-full"
        style={{
          transform: `translate3d(${cam.tx}px, ${cam.ty}px, 0) scale(${cam.scale})`,
          transformOrigin: 'center center',
        }}
        role="img"
        aria-label="CP33 国家会展中心四叶草全馆总览地图"
      >
        <defs>
          <filter id="route-shadow" x="-25%" y="-25%" width="150%" height="150%">
            <feDropShadow dx="0" dy="18" stdDeviation="24" floodColor="#0284c7" floodOpacity="0.35" />
          </filter>
        </defs>

        {/* North: Songze Ave */}
        <rect x="1200" y="-360" width="6600" height="320" rx="50" fill={palette.roadFill} stroke={palette.roadStroke} strokeWidth="18" />
        <text x="4500" y="-145" textAnchor="middle" fill={palette.roadText} fontSize="195" fontWeight="700">
          北 · 崧泽大道 / 北广场（VIP网约车下客点 · 16:00起接驳车）
        </text>

        {/* South: Yinggang East Rd */}
        <rect x="1200" y="9050" width="6600" height="320" rx="50" fill={palette.roadFill} stroke={palette.roadStroke} strokeWidth="18" />
        <text x="4500" y="9265" textAnchor="middle" fill={palette.roadText} fontSize="195" fontWeight="700">
          南 · 盈港东路（常服普票网约车推荐下客点 → 7.1馆入口）
        </text>

        {/* West: Metro Line 2 */}
        <g transform="translate(-480, 3950)">
          <rect x="0" y="0" width="1280" height="1120" rx="90" fill={palette.metroFill} stroke={palette.metroStroke} strokeWidth="28" />
          <text x="640" y="340" textAnchor="middle" fill={palette.metroTitle} fontSize="195" fontWeight="800">
            地铁 2 号线
          </text>
          <text x="640" y="590" textAnchor="middle" fill={palette.metroText} fontSize="170" fontWeight="700">
            国家会展中心站
          </text>
          <text x="640" y="820" textAnchor="middle" fill={palette.metroSub} fontSize="145" fontWeight="600">
            5/6号口 · 1站回虹桥站
          </text>
          <text x="640" y="1020" textAnchor="middle" fill={palette.roadText} fontSize="135">
            西出口(15:00前) / P2接驳车
          </text>
        </g>

        {/* East: Hongqiao Hub */}
        <g transform="translate(8150, 3680)">
          <rect x="0" y="0" width="1520" height="1640" rx="110" fill={palette.hubFill} stroke={palette.hubStroke} strokeWidth="32" />
          <text x="760" y="340" textAnchor="middle" fill={palette.hubAccent} fontSize="175" fontWeight="700">
            东 · 涞港路方向
          </text>
          <text x="760" y="670" textAnchor="middle" fill={palette.hubTitle} fontSize="235" fontWeight="900">
            虹桥枢纽
          </text>
          <text x="760" y="950" textAnchor="middle" fill={palette.hubAccent} fontSize="175" fontWeight="800">
            虹桥火车站 / 天地商圈
          </text>
          <text x="760" y="1210" textAnchor="middle" fill={palette.hubSub} fontSize="145">
            步行天桥约 800m–1.5km
          </text>
          <text x="760" y="1430" textAnchor="middle" fill={palette.hubStroke} fontSize="140" fontWeight="700">
            15:00后1/8馆东出口直通商圈
          </text>
          <text x="760" y="1590" textAnchor="middle" fill={palette.roadText} fontSize="130">
            (COSER普票由东登录厅直入)
          </text>
        </g>

        {/* Central Plaza */}
        <circle
          cx={CLOVER_CENTER}
          cy={CLOVER_CENTER}
          r={PLAZA_RADIUS + 260}
          fill="none"
          stroke={palette.plazaRing}
          strokeWidth="105"
          strokeDasharray="160 90"
        />
        <circle
          cx={CLOVER_CENTER}
          cy={CLOVER_CENTER}
          r={PLAZA_RADIUS}
          fill={palette.plazaFill}
          stroke={palette.plazaStroke}
          strokeWidth="28"
        />
        <text x={CLOVER_CENTER} y={CLOVER_CENTER - 140} textAnchor="middle" fill={palette.plazaTitle} fontSize="280" fontWeight="800">
          中央广场
        </text>
        <text x={CLOVER_CENTER} y={CLOVER_CENTER + 170} textAnchor="middle" fill={palette.plazaSub} fontSize="165">
          餐饮商业区 · 顺丰寄件
        </text>
        <text x={CLOVER_CENTER} y={CLOVER_CENTER + 400} textAnchor="middle" fill={isDark ? '#fb923c' : '#c2410c'} fontSize="155" fontWeight="700">
          免费红糖姜茶派发点
        </text>

        {/* 7.1H Regular Ticket Entry Buffer (clickable to switch to regular ticket start) */}
        <g
          onClick={() => {
            if (!dragRef.current.moved) onChangeRouteStart({ kind: 'gate', entryMode: 'regular' });
          }}
          className="cursor-pointer hover:opacity-95"
        >
          <polygon
            points={HALL_7_POLYGON_GLOBAL.map((p) => `${p.x},${p.y}`).join(' ')}
            fill={palette.hall7Fill}
            stroke={activeGateMode === 'regular' ? '#16a34a' : palette.plazaStroke}
            strokeWidth={activeGateMode === 'regular' ? 56 : 24}
            strokeDasharray="100 60"
          />
          <g transform="translate(5920, 6860)">
            <text x="0" y="-120" textAnchor="middle" fill={palette.hall7Text} fontSize="265" fontWeight="800">
              7.1馆（安检缓冲区）
            </text>
            <text x="0" y="160" textAnchor="middle" fill={palette.hall7Sub} fontSize="175" fontWeight="700">
              常服普票唯一入口 · 点击设为起点
            </text>
          </g>
        </g>

        {/* 7 Exhibition Halls */}
        {HALLS.map((hall) => {
          const hs = hallPalette[hall.key];
          const pts = hall.outlineLocal
            .map(([lx, ly]) => hallToGlobal(hall.key, { x: lx, y: ly }))
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ');
          const matchCnt = hallMatchCount[hall.key] || 0;
          const inRoute = plannedRoute.hallSequence.includes(hall.key);
          const isFocused = focusedHall === hall.key;

          return (
            <g
              key={hall.key}
              onClick={() => {
                if (!dragRef.current.moved) onSelectHall(hall.key);
              }}
              className="cursor-pointer transition-opacity hover:opacity-95"
            >
              <polygon
                points={pts}
                fill={hs.fill}
                stroke={isFocused ? '#e11d48' : matchCnt > 0 ? '#d97706' : inRoute ? '#10b981' : hs.stroke}
                strokeWidth={isFocused ? 76 : matchCnt > 0 ? 54 : inRoute ? 44 : 28}
                fillOpacity={highlightBoothCodes.size > 0 && matchCnt === 0 && !isFocused ? (isDark ? 0.32 : 0.45) : 0.96}
              />

              <g transform={`translate(${hall.center.x}, ${hall.center.y})`}>
                <text x="0" y="-170" textAnchor="middle" fill={hs.title} fontSize="310" fontWeight="900">
                  {hall.shortLabel}
                </text>
                <text x="0" y="110" textAnchor="middle" fill={hs.sub} fontSize="200" fontWeight="800">
                  {hall.role === '企业馆' ? `企业${hall.key}` : `同人${hall.key}`}
                </text>
                <text x="0" y="360" textAnchor="middle" fill={hs.sub} fontSize="148" fontWeight="600">
                  {hall.key === '壹' && '创摊/方舟/凹凸/P5'}
                  {hall.key === '贰' && '鬼灭/银魂/火影/PJSK'}
                  {hall.key === '叁' && '全职/燕云/盗笔/深空'}
                  {hall.key === '肆' && '欧美/F1/HP/代号鸢'}
                  {hall.key === '伍' && '企业展台 · 更衣室'}
                  {hall.key === '陆' && '企业展台 · 寄包/摄影'}
                  {hall.key === '捌' && '米哈游/第五/FGO/刀乱'}
                </text>

                {matchCnt > 0 && (
                  <g transform="translate(0, -540)">
                    <rect x="-470" y="-170" width="940" height="295" rx="148" fill={palette.badgeBg} />
                    <text x="0" y="25" textAnchor="middle" fill={palette.badgeText} fontSize="195" fontWeight="900">
                      命中 {matchCnt} 摊
                    </text>
                  </g>
                )}
                {isFocused && (
                  <g transform="translate(0, 620)">
                    <rect x="-560" y="-130" width="1120" height="230" rx="115" fill="#e11d48" />
                    <text x="0" y="30" textAnchor="middle" fill="#ffffff" fontSize="165" fontWeight="900">
                      按 Enter 进 {hall.shortLabel}
                    </text>
                  </g>
                )}
              </g>
            </g>
          );
        })}

        {/* Search / IP Filter Highlight Dots */}
        {matchDots.map((d) => (
          <circle
            key={d.code}
            cx={d.x}
            cy={d.y}
            r="72"
            fill={palette.dotFill}
            fillOpacity="0.92"
            stroke={palette.dotStroke}
            strokeWidth="22"
          />
        ))}

        {/* Planned Route Polylines */}
        {plannedRoute.legs.map((leg, i) => (
          <polyline
            key={`leg-${i}`}
            points={leg.globalPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke={palette.routeStroke}
            strokeWidth="76"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={leg.sameHall ? undefined : '140 90'}
            filter="url(#route-shadow)"
          />
        ))}

        {/* Route Stop Number Badges */}
        {plannedRoute.orderedStops.map((stop, idx) => {
          const g = hallToGlobal(stop.hall, { x: stop.x, y: stop.y });
          return (
            <g
              key={stop.id}
              transform={`translate(${g.x}, ${g.y})`}
              onClick={() => onSelectHall(stop.hall)}
              className="cursor-pointer"
            >
              <circle r="185" fill={stop.done ? '#059669' : '#0284c7'} stroke="#ffffff" strokeWidth="38" />
              <text x="0" y="72" textAnchor="middle" fill="#ffffff" fontSize="215" fontWeight="900">
                {idx + 1}
              </text>
            </g>
          );
        })}

        {/* Selected Booth Beacon */}
        {selectedGlobal && (
          <g transform={`translate(${selectedGlobal.x}, ${selectedGlobal.y})`}>
            <circle r="265" fill="none" stroke="#e11d48" strokeWidth="46" strokeOpacity="0.55" />
            <circle r="135" fill="#e11d48" stroke="#ffffff" strokeWidth="38" />
          </g>
        )}

        {/* Active Route Start Point Marker (Ticket Gate OR In-Venue Hall/Booth) */}
        <g transform={`translate(${plannedRoute.startGlobalPoint.x}, ${plannedRoute.startGlobalPoint.y})`}>
          <circle r="300" fill="#16a34a" fillOpacity="0.22" />
          <circle r="170" fill="#15803d" stroke="#ffffff" strokeWidth="38" />
          <text x="0" y="65" textAnchor="middle" fill="#ffffff" fontSize="190" fontWeight="900">
            起
          </text>
          <g transform="translate(0, -345)">
            <rect x="-820" y="-155" width="1640" height="275" rx="138" fill="#15803d" stroke="#bbf7d0" strokeWidth="22" />
            <text x="0" y="30" textAnchor="middle" fill="#ffffff" fontSize="168" fontWeight="800">
              当前起点：{plannedRoute.startLabel}
            </text>
          </g>
        </g>

        {/* Secondary Clickable Gate Labels (tap any gate directly on map to switch starting entrance!) */}
        {activeGateMode !== 'regular' && (
          <g
            transform="translate(5250, 6240)"
            onClick={() => {
              if (!dragRef.current.moved) onChangeRouteStart({ kind: 'gate', entryMode: 'regular' });
            }}
            className="cursor-pointer hover:opacity-90"
          >
            <rect x="-560" y="-120" width="1120" height="220" rx="110" fill={palette.secBadgeFill} stroke="#0284c7" strokeWidth="24" fillOpacity="0.96" />
            <text x="0" y="32" textAnchor="middle" fill={isDark ? '#7dd3fc' : '#0369a1'} fontSize="145" fontWeight="800">
              常服普票 (7.1馆) · 设为起点
            </text>
          </g>
        )}
        {activeGateMode !== 'vip' && (
          <g
            transform="translate(6700, 1750)"
            onClick={() => {
              if (!dragRef.current.moved) onChangeRouteStart({ kind: 'gate', entryMode: 'vip' });
            }}
            className="cursor-pointer hover:opacity-90"
          >
            <rect x="-560" y="-120" width="1120" height="220" rx="110" fill={palette.secBadgeFill} stroke="#65a30d" strokeWidth="24" fillOpacity="0.96" />
            <text x="0" y="32" textAnchor="middle" fill={palette.secBadgeTextVip} fontSize="145" fontWeight="800">
              VIP 入口 (1-2馆) · 设为起点
            </text>
          </g>
        )}
        {activeGateMode !== 'coser' && (
          <g
            transform="translate(7120, 4500)"
            onClick={() => {
              if (!dragRef.current.moved) onChangeRouteStart({ kind: 'gate', entryMode: 'coser' });
            }}
            className="cursor-pointer hover:opacity-90"
          >
            <rect x="-600" y="-120" width="1200" height="220" rx="110" fill={palette.secBadgeFill} stroke="#d97706" strokeWidth="24" fillOpacity="0.96" />
            <text x="0" y="32" textAnchor="middle" fill={palette.secBadgeTextCoser} fontSize="145" fontWeight="800">
              东登录厅 (COSER) · 设为起点
            </text>
          </g>
        )}
      </svg>

      {/* Top-Left Floating Quick Start-Point Switcher (1-tap switch between Regular / VIP / COSER gates right on the map) */}
      <div
        onMouseDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-1 max-w-[calc(100%-64px)] rounded-xl border border-slate-300/90 bg-white/95 p-1 shadow-md backdrop-blur dark:border-slate-700/90 dark:bg-slate-900/92"
      >
        <span className="inline-flex items-center gap-1 px-1.5 text-[11px] font-bold text-slate-600 dark:text-slate-300">
          <Compass className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
          <span className="hidden sm:inline">起点</span>
        </span>
        {(['regular', 'vip', 'coser'] as EntryTicketMode[]).map((m) => {
          const active = activeGateMode === m;
          const label =
            m === 'regular' ? '普票·7.1馆' : m === 'vip' ? 'VIP·1-2馆' : 'COS·东登录厅';
          return (
            <button
              key={m}
              type="button"
              onClick={() => onChangeRouteStart({ kind: 'gate', entryMode: m })}
              className={`rounded-lg px-2 py-1 text-[11px] font-bold transition ${
                active
                  ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800'
              }`}
              title={`切换起点为：${ENTRY_PRESETS[m].gateName}`}
            >
              {label}
            </button>
          );
        })}
        {routeStart.kind !== 'gate' && (
          <span className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2 py-1 text-[11px] font-bold text-white dark:bg-sky-500 dark:text-slate-950">
            <span>{plannedRoute.startLabel}</span>
            <button
              type="button"
              onClick={() => onChangeRouteStart({ kind: 'gate', entryMode })}
              className="rounded hover:bg-black/20 p-0.5"
              title="切回票种安检入口"
              aria-label="切回票种安检入口"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        )}
      </div>

      {/* Zoom controls for CloverMap (unobstructed when booth sheet is open) */}
      <div
        className={`absolute top-4 right-3 lg:top-auto lg:bottom-14 z-20 flex flex-col gap-1.5 transition-[right] duration-200 ${
          detailOpen ? 'lg:right-[430px]' : 'lg:right-3'
        }`}
      >
        <button
          type="button"
          onClick={() => zoomStage(1.28)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white/95 text-slate-700 shadow-md hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200"
          title="放大总图"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomStage(1 / 1.28)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white/95 text-slate-700 shadow-md hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200"
          title="缩小总图"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => setCam({ scale: 1, tx: 0, ty: 0 })}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white/95 text-slate-700 shadow-md hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200"
          title="重置总图视角"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
      </div>

      {/* Bottom floating tip bar */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-slate-300/90 bg-white/92 px-4 py-1.5 text-xs text-slate-700 shadow-md backdrop-blur dark:border-slate-700/80 dark:bg-slate-800/90 dark:text-slate-200 whitespace-nowrap max-w-[92%] truncate">
        <span className="font-bold text-sky-700 dark:text-sky-300">↑↓←→</span> 选馆 · <span className="font-bold text-rose-600 dark:text-rose-400">Enter</span> 进精图 · WASD 平移 · +/- 缩放
      </div>
    </div>
  );
};
