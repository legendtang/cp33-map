import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Gamepad2,
  LocateFixed,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import type { CompactBooth, HallKey, ObstacleRect, PlannedRoute, SectionInfo, ServicePoint } from '../types';
import type { ResolvedTheme } from '../lib/theme';
import { CANVAS_H, CANVAS_W, getBoothRow, HALL_BY_KEY } from '../lib/venue';
import { findDirectionalBooth, findNearestBoothToPoint, type NavDirection } from '../lib/spatialNav';

interface HallCanvasMapProps {
  hall: HallKey;
  booths: CompactBooth[];
  sections: SectionInfo[];
  obstacles: ObstacleRect[];
  services: ServicePoint[];
  highlightBoothCodes: Set<string>;
  selectedBooth: CompactBooth | null;
  plannedRoute: PlannedRoute;
  focusRequest: { boothCode: string; seq: number } | null;
  theme: ResolvedTheme;
  detailOpen: boolean;
  keyboardEnabled: boolean;
  onSelectBooth: (booth: CompactBooth) => void;
  onBackToOverview: () => void;
  onSwitchHall: (hall: HallKey) => void;
}

interface ViewState {
  scale: number;
  offsetX: number;
  offsetY: number;
}

export const HallCanvasMap: React.FC<HallCanvasMapProps> = ({
  hall,
  booths,
  sections,
  obstacles,
  services,
  highlightBoothCodes,
  selectedBooth,
  plannedRoute,
  focusRequest,
  theme,
  detailOpen,
  keyboardEnabled,
  onSelectBooth,
  onBackToOverview,
  onSwitchHall,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<ViewState>({ scale: 0.3, offsetX: 0, offsetY: 0 });
  const [showDpad, setShowDpad] = useState(false);
  const dragRef = useRef({
    active: false,
    moved: false,
    startX: 0,
    startY: 0,
    origOffsetX: 0,
    origOffsetY: 0,
    pinchDist: 0,
    origScale: 1,
  });

  const hallMeta = HALL_BY_KEY[hall];
  const isDark = theme === 'dark';

  const hallBooths = useMemo(() => booths.filter((b) => b.h === hall), [booths, hall]);
  const hallObstacles = useMemo(() => obstacles.filter((o) => o.h === hall), [obstacles, hall]);
  const hallServices = useMemo(() => services.filter((s) => s.h === hall), [services, hall]);

  const bounds = useMemo(() => {
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (const b of hallBooths) {
      if (b.x < minX) minX = b.x;
      if (b.y < minY) minY = b.y;
      if (b.x + b.w > maxX) maxX = b.x + b.w;
      if (b.y + b.ht > maxY) maxY = b.y + b.ht;
    }
    if (!Number.isFinite(minX)) {
      return { minX: 800, minY: 320, maxX: 3550, maxY: 1600 };
    }
    return {
      minX: Math.max(0, minX - 110),
      minY: Math.max(0, minY - 120),
      maxX: Math.min(CANVAS_W, maxX + 110),
      maxY: Math.min(CANVAS_H, maxY + 120),
    };
  }, [hallBooths]);

  const rowLabels = useMemo(() => {
    const agg = new Map<string, { sumX: number; minY: number; count: number }>();
    for (const b of hallBooths) {
      const r = getBoothRow(b.c);
      if (!r) continue;
      const cur = agg.get(r) || { sumX: 0, minY: Infinity, count: 0 };
      cur.sumX += b.x + b.w / 2;
      cur.minY = Math.min(cur.minY, b.y);
      cur.count += 1;
      agg.set(r, cur);
    }
    return Array.from(agg.entries()).map(([row, v]) => ({
      row,
      x: v.sumX / v.count,
      y: v.minY - 14,
    }));
  }, [hallBooths]);

  const hallStops = useMemo(
    () =>
      plannedRoute.orderedStops
        .map((s, globalIdx) => ({ ...s, globalIdx: globalIdx + 1 }))
        .filter((s) => s.hall === hall),
    [plannedRoute, hall]
  );

  const fitView = useCallback(
    (w = size.w, h = size.h) => {
      const bw = bounds.maxX - bounds.minX;
      const bh = bounds.maxY - bounds.minY;
      const scale = Math.min((w - 32) / bw, (h - 86) / bh);
      const offsetX = (w - bw * scale) / 2 - bounds.minX * scale;
      const offsetY = (h - bh * scale) / 2 - bounds.minY * scale + 16;
      setView({ scale, offsetX, offsetY });
    },
    [bounds, size.w, size.h]
  );

  const centerOnPoint = useCallback(
    (wx: number, wy: number, targetScale?: number) => {
      setView((prev) => {
        const s = targetScale ?? Math.max(prev.scale, 1.35);
        return {
          scale: s,
          offsetX: size.w / 2 - wx * s,
          offsetY: size.h / 2 - wy * s,
        };
      });
    },
    [size.w, size.h]
  );

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const obs = new ResizeObserver((entries) => {
      const r = entries[0]?.contentRect;
      if (r && r.width > 0 && r.height > 0) {
        setSize({ w: Math.round(r.width), h: Math.round(r.height) });
      }
    });
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  useEffect(() => {
    fitView(size.w, size.h);
  }, [hall, bounds, size.w, size.h, fitView]);

  useEffect(() => {
    if (!focusRequest) return;
    const b = hallBooths.find((x) => x.c === focusRequest.boothCode);
    if (b) {
      centerOnPoint(b.x + b.w / 2, b.y + b.ht / 2, 1.85);
    }
  }, [focusRequest, hallBooths, centerOnPoint]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    canvas.width = Math.round(size.w * dpr);
    canvas.height = Math.round(size.h * dpr);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.save();
    ctx.scale(dpr, dpr);

    // Theme-adaptive Canvas palette
    const bgCanvas = isDark ? '#0f172a' : '#eef3f9';
    const floorFill = isDark ? '#1e293b' : '#ffffff';
    const floorStroke = isDark ? '#475569' : '#cbd5e1';
    const gridColor = isDark ? 'rgba(148, 163, 184, 0.08)' : 'rgba(100, 116, 139, 0.1)';
    const dimBoothFill = isDark ? '#334155' : '#cbd5e1';
    const matchBoothFill = isDark ? '#facc15' : '#f59e0b';
    const matchBoothStroke = isDark ? '#fef08a' : '#92400e';
    const boothBorderDefault = isDark ? 'rgba(15, 23, 42, 0.72)' : 'rgba(255, 255, 255, 0.85)';
    const rowBg = isDark ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.82)';
    const rowInk = '#f8fafc';

    ctx.fillStyle = bgCanvas;
    ctx.fillRect(0, 0, size.w, size.h);

    ctx.translate(view.offsetX, view.offsetY);
    ctx.scale(view.scale, view.scale);

    // Hall floor outline
    ctx.beginPath();
    hallMeta.outlineLocal.forEach(([x, y], i) => {
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = floorFill;
    ctx.fill();
    ctx.strokeStyle = floorStroke;
    ctx.lineWidth = Math.max(2, 3 / view.scale);
    ctx.stroke();

    // Subtle aisle grid
    ctx.strokeStyle = gridColor;
    ctx.lineWidth = 1 / view.scale;
    for (let gx = 900; gx <= 3500; gx += 100) {
      ctx.beginPath();
      ctx.moveTo(gx, 340);
      ctx.lineTo(gx, 1584);
      ctx.stroke();
    }

    // Gateway entrance marker
    const gw = hallMeta.gatewayLocal;
    ctx.fillStyle = isDark ? 'rgba(34, 197, 94, 0.22)' : 'rgba(22, 163, 74, 0.16)';
    ctx.beginPath();
    ctx.arc(gw.x, gw.y, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = isDark ? '#4ade80' : '#15803d';
    ctx.font = `bold ${Math.max(12, 14 / view.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('馆间出入口', gw.x, gw.y + 4);

    // Obstacles
    for (const o of hallObstacles) {
      ctx.fillStyle = o.name
        ? isDark
          ? 'rgba(139, 92, 246, 0.28)'
          : 'rgba(124, 58, 237, 0.14)'
        : isDark
        ? 'rgba(100, 116, 139, 0.4)'
        : 'rgba(148, 163, 184, 0.35)';
      ctx.strokeStyle = o.name ? '#7c3aed' : isDark ? '#64748b' : '#94a3b8';
      ctx.lineWidth = 1.2 / view.scale;
      ctx.fillRect(o.x, o.y, o.w, o.ht);
      ctx.strokeRect(o.x, o.y, o.w, o.ht);
      if (o.name) {
        ctx.fillStyle = isDark ? '#ddd6fe' : '#5b21b6';
        ctx.font = `bold ${Math.min(26, Math.max(11, 13 / view.scale))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(o.name, o.x + o.w / 2, o.y + o.ht / 2);
      }
    }

    // Service points
    for (const s of hallServices) {
      const isInfo = s.name.includes('咨询');
      ctx.fillStyle = isInfo
        ? isDark
          ? 'rgba(245, 158, 11, 0.26)'
          : 'rgba(245, 158, 11, 0.18)'
        : isDark
        ? 'rgba(56, 189, 248, 0.2)'
        : 'rgba(14, 165, 233, 0.15)';
      ctx.strokeStyle = isInfo ? '#d97706' : '#0284c7';
      ctx.lineWidth = 1.2 / view.scale;
      ctx.fillRect(s.x, s.y, s.w, s.ht);
      ctx.strokeRect(s.x, s.y, s.w, s.ht);
      ctx.fillStyle = isInfo ? (isDark ? '#fde68a' : '#92400e') : isDark ? '#bae6fd' : '#0369a1';
      ctx.font = `bold ${Math.min(24, Math.max(10, 12 / view.scale))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isInfo ? '咨询台' : 'WC 洗手间', s.x + s.w / 2, s.y + s.ht / 2);
    }

    // Draw all booths
    const hasFilter = highlightBoothCodes.size > 0;
    const showCodeText = view.scale >= 1.15;
    const showShopText = view.scale >= 2.2;

    for (const b of hallBooths) {
      const sec = sections[b.si];
      const isMatch = highlightBoothCodes.has(b.c);
      const isSelected = selectedBooth?.c === b.c;

      let fill = sec?.color || '#0ea5e9';
      let alpha = isDark ? 0.78 : 0.85;
      if (hasFilter && !isMatch && !isSelected) {
        fill = dimBoothFill;
        alpha = isDark ? 0.32 : 0.42;
      } else if (isMatch) {
        fill = matchBoothFill;
        alpha = 0.98;
      }
      if (isSelected) {
        fill = '#e11d48';
        alpha = 1;
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fillRect(b.x, b.y, b.w, b.ht);

      ctx.globalAlpha = 1;
      if (isSelected || isMatch || view.scale >= 0.7) {
        ctx.strokeStyle = isSelected ? '#ffffff' : isMatch ? matchBoothStroke : boothBorderDefault;
        ctx.lineWidth = isSelected ? 2.6 / view.scale : isMatch ? 1.5 / view.scale : 0.75 / view.scale;
        ctx.strokeRect(b.x, b.y, b.w, b.ht);
      }

      if (showCodeText && (isMatch || isSelected || !hasFilter)) {
        const minSide = Math.min(b.w, b.ht);
        const fontSize = Math.min(minSide * 0.62, 7.5);
        if (fontSize * view.scale >= 7.5) {
          ctx.fillStyle = isSelected ? '#ffffff' : isMatch ? '#0f172a' : '#0f172a';
          ctx.font = `bold ${fontSize}px sans-serif`;
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          const shortCode = b.c.replace(/^[壹贰叁肆伍陆捌]/, '');
          ctx.fillText(shortCode, b.x + b.w / 2, b.y + b.ht / 2 - (showShopText ? fontSize * 0.45 : 0));
          if (showShopText && b.sn) {
            ctx.font = `${fontSize * 0.72}px sans-serif`;
            ctx.fillText(b.sn.slice(0, 6), b.x + b.w / 2, b.y + b.ht / 2 + fontSize * 0.55);
          }
        }
      }
    }

    // Row headers
    if (view.scale >= 0.26) {
      const fSize = Math.min(34, Math.max(11, 15 / view.scale));
      ctx.font = `800 ${fSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const rl of rowLabels) {
        ctx.fillStyle = rowBg;
        const tw = ctx.measureText(rl.row).width + fSize * 0.8;
        ctx.fillRect(rl.x - tw / 2, rl.y - fSize * 1.15, tw, fSize * 1.25);
        ctx.fillStyle = rowInk;
        ctx.fillText(rl.row, rl.x, rl.y);
      }
    }

    // Route lines inside this hall (anchor from custom booth start when starting inside this hall)
    const customStartInHall =
      plannedRoute.startPoint.kind === 'booth' && plannedRoute.startPoint.hall === hall
        ? { x: plannedRoute.startPoint.x, y: plannedRoute.startPoint.y }
        : null;

    if (hallStops.length > 0) {
      const startPt =
        customStartInHall && plannedRoute.hallSequence[0] === hall ? customStartInHall : gw;
      ctx.beginPath();
      ctx.moveTo(startPt.x, startPt.y);
      for (const s of hallStops) {
        ctx.lineTo(s.x, s.y);
      }
      ctx.strokeStyle = isDark ? '#38bdf8' : '#0284c7';
      ctx.lineWidth = Math.max(3, 5 / view.scale);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.setLineDash([12 / view.scale, 8 / view.scale]);
      ctx.stroke();
      ctx.setLineDash([]);

      for (const s of hallStops) {
        const r = Math.max(10, 14 / view.scale);
        ctx.beginPath();
        ctx.arc(s.x, s.y, r, 0, Math.PI * 2);
        ctx.fillStyle = s.done ? '#059669' : '#0284c7';
        ctx.fill();
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 2.5 / view.scale;
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.font = `900 ${r * 1.15}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(String(s.globalIdx), s.x, s.y + 0.5);
      }
    }

    // Custom in-hall booth start beacon
    if (customStartInHall) {
      const r = Math.max(12, 16 / view.scale);
      ctx.beginPath();
      ctx.arc(customStartInHall.x, customStartInHall.y, r * 1.55, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(22, 163, 74, 0.25)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(customStartInHall.x, customStartInHall.y, r, 0, Math.PI * 2);
      ctx.fillStyle = '#15803d';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5 / view.scale;
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.font = `900 ${r * 1.05}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('起', customStartInHall.x, customStartInHall.y + 0.5);
    }

    // Selected booth ring
    if (selectedBooth && selectedBooth.h === hall) {
      const cx = selectedBooth.x + selectedBooth.w / 2;
      const cy = selectedBooth.y + selectedBooth.ht / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(16, 20 / view.scale), 0, Math.PI * 2);
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 3 / view.scale;
      ctx.stroke();
    }

    ctx.restore();
  }, [size, view, hall, hallMeta, hallBooths, hallObstacles, hallServices, sections, highlightBoothCodes, selectedBooth, rowLabels, hallStops, plannedRoute, isDark]);

  const zoomAt = useCallback(
    (factor: number, cx?: number, cy?: number) => {
      setView((prev) => {
        const nextScale = Math.max(0.18, Math.min(6, prev.scale * factor));
        const px = cx ?? size.w / 2;
        const py = cy ?? size.h / 2;
        const wx = (px - prev.offsetX) / prev.scale;
        const wy = (py - prev.offsetY) / prev.scale;
        return {
          scale: nextScale,
          offsetX: px - wx * nextScale,
          offsetY: py - wy * nextScale,
        };
      });
    },
    [size.w, size.h]
  );

  const hitTestBooth = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = (sx - view.offsetX) / view.scale;
      const wy = (sy - view.offsetY) / view.scale;
      const pad = Math.max(4, 10 / view.scale);
      for (const b of hallBooths) {
        if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.ht) {
          return b;
        }
      }
      let best: CompactBooth | null = null;
      let bestD = pad;
      for (const b of hallBooths) {
        const dx = Math.max(b.x - wx, 0, wx - (b.x + b.w));
        const dy = Math.max(b.y - wy, 0, wy - (b.y + b.ht));
        const d = Math.hypot(dx, dy);
        if (d < bestD) {
          bestD = d;
          best = b;
        }
      }
      return best;
    },
    [hallBooths, view]
  );

  // Native non-passive wheel & Safari gesture listeners:
  // prevents MacBook trackpad pinch-to-zoom from zooming the entire browser webpage!
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;

    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rect = el.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      if (e.ctrlKey) {
        // Trackpad pinch-to-zoom (Chrome/Edge/Firefox on macOS/Windows) or Ctrl+wheel
        const clamped = Math.max(-80, Math.min(80, e.deltaY));
        const factor = Math.exp(-clamped * 0.012);
        zoomAt(factor, px, py);
      } else if (Math.abs(e.deltaX) > 0) {
        // Trackpad two-finger diagonal/horizontal pan
        setView((prev) => ({
          ...prev,
          offsetX: prev.offsetX - e.deltaX,
          offsetY: prev.offsetY - e.deltaY,
        }));
      } else {
        // Vertical mouse wheel or two-finger vertical zoom
        const clamped = Math.max(-120, Math.min(120, e.deltaY));
        const factor = Math.exp(-clamped * 0.0026);
        zoomAt(factor, px, py);
      }
    };

    let gestureBaseScale = 1;
    const onGestureStart = (e: Event) => {
      e.preventDefault();
      gestureBaseScale = 1;
    };
    const onGestureChange = (e: Event) => {
      e.preventDefault();
      const ge = e as Event & { scale?: number; clientX?: number; clientY?: number };
      if (typeof ge.scale === 'number' && ge.scale > 0) {
        const factor = ge.scale / gestureBaseScale;
        gestureBaseScale = ge.scale;
        const rect = el.getBoundingClientRect();
        const px = typeof ge.clientX === 'number' ? ge.clientX - rect.left : rect.width / 2;
        const py = typeof ge.clientY === 'number' ? ge.clientY - rect.top : rect.height / 2;
        zoomAt(factor, px, py);
      }
    };
    const onGestureEnd = (e: Event) => {
      e.preventDefault();
    };

    el.addEventListener('wheel', onWheelNative, { passive: false });
    el.addEventListener('gesturestart', onGestureStart, { passive: false });
    el.addEventListener('gesturechange', onGestureChange, { passive: false });
    el.addEventListener('gestureend', onGestureEnd, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheelNative);
      el.removeEventListener('gesturestart', onGestureStart);
      el.removeEventListener('gesturechange', onGestureChange);
      el.removeEventListener('gestureend', onGestureEnd);
    };
  }, [zoomAt]);

  // Step spatial booth focus by direction (Arrow keys on PC, D-Pad on mobile/iPad)
  const stepBoothDirection = useCallback(
    (dir: NavDirection) => {
      if (hallBooths.length === 0) return;

      let target: CompactBooth | null = null;
      if (selectedBooth && selectedBooth.h === hall) {
        target = findDirectionalBooth(selectedBooth, hallBooths, dir);
      } else {
        // Nothing selected in this hall yet: focus closest booth to viewport center
        // (preferring highlighted booths if any match in this hall)
        const vcx = (size.w / 2 - view.offsetX) / view.scale;
        const vcy = (size.h / 2 - view.offsetY) / view.scale;
        const highlightedInHall =
          highlightBoothCodes.size > 0
            ? hallBooths.filter((b) => highlightBoothCodes.has(b.c))
            : [];
        const pool = highlightedInHall.length > 0 ? highlightedInHall : hallBooths;
        target = findNearestBoothToPoint(pool, vcx, vcy);
      }

      if (!target) return;
      onSelectBooth(target);

      // Keep newly focused booth comfortably inside the visible viewport
      const wx = target.x + target.w / 2;
      const wy = target.y + target.ht / 2;
      setView((prev) => {
        const nextScale = Math.max(prev.scale, 1.15);
        const sx = wx * nextScale + prev.offsetX;
        const sy = wy * nextScale + prev.offsetY;
        const padX = Math.min(140, size.w * 0.22);
        const padY = Math.min(140, size.h * 0.22);
        const rightMargin = detailOpen && size.w >= 1024 ? 430 : 0;
        const visibleW = Math.max(200, size.w - rightMargin);
        const needsCenter =
          nextScale !== prev.scale ||
          sx < padX ||
          sx > visibleW - padX ||
          sy < padY ||
          sy > size.h - padY;
        if (!needsCenter) return prev;
        return {
          scale: nextScale,
          offsetX: visibleW / 2 - wx * nextScale,
          offsetY: size.h / 2 - wy * nextScale,
        };
      });
    },
    [hallBooths, selectedBooth, hall, size.w, size.h, view.offsetX, view.offsetY, view.scale, highlightBoothCodes, onSelectBooth, detailOpen]
  );

  // Keyboard navigation for single-hall map:
  // Arrow keys -> spatial booth-to-booth focus navigation!
  // Shift + Arrow or WASD -> camera pan; +/- -> zoom; 0 -> fit view
  useEffect(() => {
    if (!keyboardEnabled) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      // Arrow keys without Shift = spatial booth focus stepping
      if (!e.shiftKey) {
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          stepBoothDirection('up');
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          stepBoothDirection('down');
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          stepBoothDirection('left');
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          stepBoothDirection('right');
          return;
        }
      }

      const step = e.shiftKey ? 200 : 110;
      switch (e.key) {
        case 'ArrowUp':
        case 'w':
        case 'W':
          e.preventDefault();
          setView((p) => ({ ...p, offsetY: p.offsetY + step }));
          break;
        case 'ArrowDown':
        case 's':
        case 'S':
          e.preventDefault();
          setView((p) => ({ ...p, offsetY: p.offsetY - step }));
          break;
        case 'ArrowLeft':
        case 'a':
        case 'A':
          e.preventDefault();
          setView((p) => ({ ...p, offsetX: p.offsetX + step }));
          break;
        case 'ArrowRight':
        case 'd':
        case 'D':
          e.preventDefault();
          setView((p) => ({ ...p, offsetX: p.offsetX - step }));
          break;
        case '+':
        case '=':
          e.preventDefault();
          zoomAt(1.25);
          break;
        case '-':
        case '_':
          e.preventDefault();
          zoomAt(1 / 1.25);
          break;
        case '0':
          e.preventDefault();
          fitView();
          break;
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keyboardEnabled, stepBoothDirection, zoomAt, fitView]);

  const handleMouseDown = (e: React.MouseEvent) => {
    dragRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origOffsetX: view.offsetX,
      origOffsetY: view.offsetY,
      pinchDist: 0,
      origScale: view.scale,
    };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!dragRef.current.active) return;
    const dx = e.clientX - dragRef.current.startX;
    const dy = e.clientY - dragRef.current.startY;
    if (Math.hypot(dx, dy) > 4) dragRef.current.moved = true;
    setView((prev) => ({
      ...prev,
      offsetX: dragRef.current.origOffsetX + dx,
      offsetY: dragRef.current.origOffsetY + dy,
    }));
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    const wasMoved = dragRef.current.moved;
    dragRef.current.active = false;
    if (!wasMoved) {
      const hit = hitTestBooth(e.clientX, e.clientY);
      if (hit) onSelectBooth(hit);
    }
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      const t = e.touches[0];
      dragRef.current = {
        active: true,
        moved: false,
        startX: t.clientX,
        startY: t.clientY,
        origOffsetX: view.offsetX,
        origOffsetY: view.offsetY,
        pinchDist: 0,
        origScale: view.scale,
      };
    } else if (e.touches.length === 2) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      dragRef.current = {
        active: true,
        moved: true,
        startX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        startY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        origOffsetX: view.offsetX,
        origOffsetY: view.offsetY,
        pinchDist: d,
        origScale: view.scale,
      };
    }
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (!dragRef.current.active) return;
    if (e.touches.length === 1 && dragRef.current.pinchDist === 0) {
      const t = e.touches[0];
      const dx = t.clientX - dragRef.current.startX;
      const dy = t.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 6) dragRef.current.moved = true;
      setView((prev) => ({
        ...prev,
        offsetX: dragRef.current.origOffsetX + dx,
        offsetY: dragRef.current.origOffsetY + dy,
      }));
    } else if (e.touches.length === 2 && dragRef.current.pinchDist > 0) {
      const d = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return;
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2 - rect.left;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2 - rect.top;
      const nextScale = Math.max(0.18, Math.min(6, dragRef.current.origScale * (d / dragRef.current.pinchDist)));
      const wx = (dragRef.current.startX - rect.left - dragRef.current.origOffsetX) / dragRef.current.origScale;
      const wy = (dragRef.current.startY - rect.top - dragRef.current.origOffsetY) / dragRef.current.origScale;
      setView({
        scale: nextScale,
        offsetX: midX - wx * nextScale,
        offsetY: midY - wy * nextScale,
      });
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (!dragRef.current.moved && e.changedTouches.length === 1) {
      const t = e.changedTouches[0];
      const hit = hitTestBooth(t.clientX, t.clientY);
      if (hit) onSelectBooth(hit);
    }
    dragRef.current.active = false;
  };

  const hallOrder: HallKey[] = ['壹', '贰', '叁', '肆', '伍', '陆', '捌'];

  return (
    <div
      ref={containerRef}
      className="relative h-full w-full overflow-hidden bg-[#eef3f9] dark:bg-slate-900 touch-none select-none transition-colors"
    >
      {/* Top Hall Switch Bar */}
      <div className="absolute left-3 right-3 top-3 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
        <button
          type="button"
          onClick={onBackToOverview}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white/95 px-3 py-1.5 text-xs font-bold text-slate-800 shadow-sm hover:border-sky-500 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-100 dark:hover:border-sky-400"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          四叶草全图
        </button>

        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-300/90 bg-white/95 p-1 shadow-sm backdrop-blur overflow-x-auto max-w-full dark:border-slate-700/80 dark:bg-slate-800/95">
          {hallOrder.map((hk) => {
            const hm = HALL_BY_KEY[hk];
            const active = hk === hall;
            return (
              <button
                key={hk}
                type="button"
                onClick={() => onSwitchHall(hk)}
                className={`rounded-lg px-2 py-1 text-xs font-bold whitespace-nowrap transition ${
                  active
                    ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-700 dark:hover:text-white'
                }`}
              >
                {hm.shortLabel}
                <span className="ml-0.5 opacity-75">{hk}</span>
              </button>
            );
          })}
        </div>
      </div>

      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h }}
        className="block cursor-grab active:cursor-grabbing"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={() => {
          dragRef.current.active = false;
        }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      />

      {/* Zoom Controls: top-right on phone/iPad (clear of bottom sheet), shifts left on PC when right detail sheet is open */}
      <div
        className={`absolute top-16 right-3 lg:top-auto lg:bottom-16 z-20 flex flex-col gap-1.5 transition-[right] duration-200 ${
          detailOpen ? 'lg:right-[430px]' : 'lg:right-3'
        }`}
      >
        <button
          type="button"
          onClick={() => zoomAt(1.35)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white/95 text-slate-700 shadow-md hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200 dark:hover:border-sky-400"
          title="放大"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomAt(1 / 1.35)}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white/95 text-slate-700 shadow-md hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200 dark:hover:border-sky-400"
          title="缩小"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => fitView()}
          className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-300 bg-white/95 text-slate-700 shadow-md hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200 dark:hover:border-sky-400"
          title="适配全馆"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        {selectedBooth && selectedBooth.h === hall && (
          <button
            type="button"
            onClick={() => centerOnPoint(selectedBooth.x + selectedBooth.w / 2, selectedBooth.y + selectedBooth.ht / 2, 2.0)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-rose-400 bg-rose-600 text-white shadow-md hover:bg-rose-700"
            title="定位到已选摊位"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setShowDpad((v) => !v)}
          className={`flex h-10 w-10 items-center justify-center rounded-xl border shadow-md transition ${
            showDpad
              ? 'border-sky-500 bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
              : 'border-slate-300 bg-white/95 text-slate-700 hover:border-sky-500 hover:text-sky-600 dark:border-slate-700 dark:bg-slate-800/95 dark:text-slate-200'
          }`}
          title="单手十字方向切摊器（手机/iPad 触控友好）"
          aria-label="切换悬浮十字切摊器"
          aria-pressed={showDpad}
        >
          <Gamepad2 className="h-4 w-4" />
        </button>
      </div>

      {/* Floating Thumb D-Pad for Mobile / iPad one-handed spatial booth stepping (top-left on mobile clear of bottom sheet) */}
      {showDpad && (
        <div
          className="absolute top-16 left-3 lg:top-auto lg:bottom-14 z-20 rounded-2xl border border-slate-300/90 bg-white/92 p-2 shadow-xl backdrop-blur dark:border-slate-700 dark:bg-slate-900/92"
          aria-label="方向切摊控制器"
        >
          <div className="grid grid-cols-3 gap-1 w-[132px]">
            <div />
            <button
              type="button"
              onClick={() => stepBoothDirection('up')}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800 active:bg-sky-600 active:text-white dark:bg-slate-800 dark:text-slate-100"
              aria-label="向上切相邻摊位"
            >
              <ArrowUp className="h-4 w-4" />
            </button>
            <div />
            <button
              type="button"
              onClick={() => stepBoothDirection('left')}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800 active:bg-sky-600 active:text-white dark:bg-slate-800 dark:text-slate-100"
              aria-label="向左跨过道切摊位"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => stepBoothDirection('up')}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-sky-600 text-[10px] font-black text-white dark:bg-sky-500 dark:text-slate-950"
              title="选中最近摊位"
            >
              {selectedBooth?.h === hall ? selectedBooth.c.replace(/^[壹贰叁肆伍陆捌]/, '').slice(0, 4) : '选摊'}
            </button>
            <button
              type="button"
              onClick={() => stepBoothDirection('right')}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800 active:bg-sky-600 active:text-white dark:bg-slate-800 dark:text-slate-100"
              aria-label="向右跨过道切摊位"
            >
              <ArrowRight className="h-4 w-4" />
            </button>
            <div />
            <button
              type="button"
              onClick={() => stepBoothDirection('down')}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-800 active:bg-sky-600 active:text-white dark:bg-slate-800 dark:text-slate-100"
              aria-label="向下切相邻摊位"
            >
              <ArrowDown className="h-4 w-4" />
            </button>
            <div />
          </div>
          <div className="mt-1 text-center text-[9px] text-slate-500 dark:text-slate-400">
            单手切邻摊 · 不误触
          </div>
        </div>
      )}

      {/* Bottom Legend Bar */}
      <div
        className={`pointer-events-none absolute bottom-3 left-3 right-3 z-10 flex flex-wrap items-center gap-2 rounded-xl border border-slate-300/90 bg-white/92 px-3 py-1.5 text-[11px] text-slate-700 shadow-sm backdrop-blur dark:border-slate-700/80 dark:bg-slate-800/92 dark:text-slate-200 transition-[right] duration-200 ${
          detailOpen ? 'lg:right-[484px]' : 'lg:right-16'
        }`}
      >
        <span className="font-bold text-slate-900 dark:text-white">{hallMeta.fullLabel}</span>
        <span className="text-slate-500 dark:text-slate-400 truncate">{hallBooths.length} 摊 · {hallMeta.highlights}</span>
        <span className="ml-auto hidden xl:inline text-[10px] text-slate-400 shrink-0">
          ↑↓←→ 逐摊切焦点 · Enter 预览 · WASD 平移 · +/- 缩放 · [/] 筛摊连跳
        </span>
      </div>
    </div>
  );
};
