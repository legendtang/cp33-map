import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, LocateFixed, Maximize2, Minus, Plus } from 'lucide-react';
import type { CompactBooth, HallKey, ObstacleRect, PlannedRoute, SectionInfo, ServicePoint } from '../types';
import { CANVAS_H, CANVAS_W, getBoothRow, HALL_BY_KEY } from '../lib/venue';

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
  onSelectBooth,
  onBackToOverview,
  onSwitchHall,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState<ViewState>({ scale: 0.3, offsetX: 0, offsetY: 0 });
  const dragRef = useRef<{
    active: boolean;
    moved: boolean;
    startX: number;
    startY: number;
    origOffsetX: number;
    origOffsetY: number;
    pinchDist: number;
    origScale: number;
  }>({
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

  const hallBooths = useMemo(() => booths.filter((b) => b.h === hall), [booths, hall]);
  const hallObstacles = useMemo(() => obstacles.filter((o) => o.h === hall), [obstacles, hall]);
  const hallServices = useMemo(() => services.filter((s) => s.h === hall), [services, hall]);

  // Compute bounding box of hall content for crisp auto-fit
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

  // Compute row centroids (e.g. A, B, 甲, 乙, 创) for clean readable aisle headers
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
      const scale = Math.min((w - 32) / bw, (h - 72) / bh);
      const offsetX = (w - bw * scale) / 2 - bounds.minX * scale;
      const offsetY = (h - bh * scale) / 2 - bounds.minY * scale + 12;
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

  // Observe container resize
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

  // Reset view when hall changes
  useEffect(() => {
    fitView(size.w, size.h);
  }, [hall, bounds, size.w, size.h, fitView]);

  // Focus on requested booth
  useEffect(() => {
    if (!focusRequest) return;
    const b = hallBooths.find((x) => x.c === focusRequest.boothCode);
    if (b) {
      centerOnPoint(b.x + b.w / 2, b.y + b.ht / 2, 1.8);
    }
  }, [focusRequest, hallBooths, centerOnPoint]);

  // Render Canvas at full devicePixelRatio sharpness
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

    // Background
    ctx.fillStyle = '#080f1e';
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
    ctx.fillStyle = '#0f172a';
    ctx.fill();
    ctx.strokeStyle = '#334155';
    ctx.lineWidth = Math.max(2, 3 / view.scale);
    ctx.stroke();

    // Subtle aisle grid
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
    ctx.lineWidth = 1 / view.scale;
    for (let gx = 900; gx <= 3500; gx += 100) {
      ctx.beginPath();
      ctx.moveTo(gx, 340);
      ctx.lineTo(gx, 1584);
      ctx.stroke();
    }

    // Gateway entrance marker inside hall
    const gw = hallMeta.gatewayLocal;
    ctx.fillStyle = 'rgba(34, 197, 94, 0.2)';
    ctx.beginPath();
    ctx.arc(gw.x, gw.y, 44, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#4ade80';
    ctx.font = `bold ${Math.max(12, 14 / view.scale)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText('馆间出入口', gw.x, gw.y + 4);

    // Obstacles (pillars, changing rooms, cloakroom, galleries)
    for (const o of hallObstacles) {
      ctx.fillStyle = o.name ? 'rgba(139, 92, 246, 0.25)' : 'rgba(71, 85, 105, 0.42)';
      ctx.strokeStyle = o.name ? '#a78bfa' : '#475569';
      ctx.lineWidth = 1.2 / view.scale;
      ctx.fillRect(o.x, o.y, o.w, o.ht);
      ctx.strokeRect(o.x, o.y, o.w, o.ht);
      if (o.name) {
        ctx.fillStyle = '#ddd6fe';
        ctx.font = `bold ${Math.min(26, Math.max(11, 13 / view.scale))}px sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(o.name, o.x + o.w / 2, o.y + o.ht / 2);
      }
    }

    // Service points (toilets, info desks)
    for (const s of hallServices) {
      const isInfo = s.name.includes('咨询');
      ctx.fillStyle = isInfo ? 'rgba(245, 158, 11, 0.25)' : 'rgba(56, 189, 248, 0.18)';
      ctx.strokeStyle = isInfo ? '#f59e0b' : '#38bdf8';
      ctx.lineWidth = 1.2 / view.scale;
      ctx.fillRect(s.x, s.y, s.w, s.ht);
      ctx.strokeRect(s.x, s.y, s.w, s.ht);
      ctx.fillStyle = isInfo ? '#fde68a' : '#bae6fd';
      ctx.font = `bold ${Math.min(24, Math.max(10, 12 / view.scale))}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(isInfo ? '咨询台' : 'WC 洗手间', s.x + s.w / 2, s.y + s.ht / 2);
    }

    // Draw all booths!
    const hasFilter = highlightBoothCodes.size > 0;
    const showCodeText = view.scale >= 1.15;
    const showShopText = view.scale >= 2.2;

    for (const b of hallBooths) {
      const sec = sections[b.si];
      const isMatch = highlightBoothCodes.has(b.c);
      const isSelected = selectedBooth?.c === b.c;

      let fill = sec?.color || '#38bdf8';
      let alpha = 0.72;
      if (hasFilter && !isMatch && !isSelected) {
        fill = '#334155';
        alpha = 0.28;
      } else if (isMatch) {
        fill = '#facc15';
        alpha = 0.96;
      }
      if (isSelected) {
        fill = '#f43f5e';
        alpha = 1;
      }

      ctx.globalAlpha = alpha;
      ctx.fillStyle = fill;
      ctx.fillRect(b.x, b.y, b.w, b.ht);

      ctx.globalAlpha = 1;
      if (isSelected || isMatch || view.scale >= 0.7) {
        ctx.strokeStyle = isSelected ? '#ffffff' : isMatch ? '#fef08a' : 'rgba(15, 23, 42, 0.75)';
        ctx.lineWidth = isSelected ? 2.5 / view.scale : isMatch ? 1.5 / view.scale : 0.7 / view.scale;
        ctx.strokeRect(b.x, b.y, b.w, b.ht);
      }

      if (showCodeText && (isMatch || isSelected || !hasFilter)) {
        const minSide = Math.min(b.w, b.ht);
        const fontSize = Math.min(minSide * 0.62, 7.5);
        if (fontSize * view.scale >= 7.5) {
          ctx.fillStyle = isMatch ? '#0f172a' : '#f8fafc';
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

    // Row headers (A, B, ..., 甲, 乙, 辛, 创)
    if (view.scale >= 0.26) {
      const fSize = Math.min(34, Math.max(11, 15 / view.scale));
      ctx.font = `800 ${fSize}px sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      for (const rl of rowLabels) {
        ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
        const tw = ctx.measureText(rl.row).width + fSize * 0.8;
        ctx.fillRect(rl.x - tw / 2, rl.y - fSize * 1.15, tw, fSize * 1.25);
        ctx.fillStyle = '#e2e8f0';
        ctx.fillText(rl.row, rl.x, rl.y);
      }
    }

    // Route lines inside this hall
    if (hallStops.length > 0) {
      ctx.beginPath();
      ctx.moveTo(gw.x, gw.y);
      for (const s of hallStops) {
        ctx.lineTo(s.x, s.y);
      }
      ctx.strokeStyle = '#38bdf8';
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
        ctx.fillStyle = s.done ? '#10b981' : '#0284c7';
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

    // Selected booth pulsing ring
    if (selectedBooth && selectedBooth.h === hall) {
      const cx = selectedBooth.x + selectedBooth.w / 2;
      const cy = selectedBooth.y + selectedBooth.ht / 2;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.max(16, 20 / view.scale), 0, Math.PI * 2);
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 3 / view.scale;
      ctx.stroke();
    }

    ctx.restore();
  }, [size, view, hall, hallMeta, hallBooths, hallObstacles, hallServices, sections, highlightBoothCodes, selectedBooth, rowLabels, hallStops]);

  const zoomAt = useCallback((factor: number, cx?: number, cy?: number) => {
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
  }, [size.w, size.h]);

  const hitTestBooth = useCallback(
    (clientX: number, clientY: number) => {
      const rect = canvasRef.current?.getBoundingClientRect();
      if (!rect) return null;
      const sx = clientX - rect.left;
      const sy = clientY - rect.top;
      const wx = (sx - view.offsetX) / view.scale;
      const wy = (sy - view.offsetY) / view.scale;
      const pad = Math.max(3, 8 / view.scale);
      // Direct hit first
      for (const b of hallBooths) {
        if (wx >= b.x && wx <= b.x + b.w && wy >= b.y && wy <= b.y + b.ht) {
          return b;
        }
      }
      // Slight touch tolerance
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

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault();
    const rect = canvasRef.current?.getBoundingClientRect();
    if (!rect) return;
    const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
    zoomAt(factor, e.clientX - rect.left, e.clientY - rect.top);
  };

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
    <div ref={containerRef} className="relative h-full w-full overflow-hidden bg-[#080f1e] touch-none select-none">
      {/* Top Hall Switch Bar */}
      <div className="absolute left-3 right-3 top-3 z-10 flex flex-wrap items-center gap-1.5 pointer-events-none">
        <button
          type="button"
          onClick={onBackToOverview}
          className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-900/95 px-2.5 py-1.5 text-xs font-semibold text-slate-100 shadow hover:border-sky-400 hover:text-sky-300"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          四叶草全图
        </button>

        <div className="pointer-events-auto flex items-center gap-1 rounded-lg border border-slate-700/80 bg-slate-900/90 p-1 shadow backdrop-blur overflow-x-auto max-w-full">
          {hallOrder.map((hk) => {
            const hm = HALL_BY_KEY[hk];
            const active = hk === hall;
            return (
              <button
                key={hk}
                type="button"
                onClick={() => onSwitchHall(hk)}
                className={`rounded-md px-2 py-1 text-xs font-semibold whitespace-nowrap transition ${
                  active
                    ? 'bg-sky-500 text-slate-950 shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                {hm.shortLabel}
                <span className="ml-0.5 opacity-75">{hk}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Interactive HiDPI Canvas */}
      <canvas
        ref={canvasRef}
        style={{ width: size.w, height: size.h }}
        className="block cursor-grab active:cursor-grabbing"
        onWheel={handleWheel}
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

      {/* Right Zoom Controls */}
      <div className="absolute bottom-14 right-3 z-10 flex flex-col gap-1.5">
        <button
          type="button"
          onClick={() => zoomAt(1.35)}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/90 text-slate-200 shadow hover:border-sky-400 hover:text-sky-300"
          title="放大"
        >
          <Plus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => zoomAt(1 / 1.35)}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/90 text-slate-200 shadow hover:border-sky-400 hover:text-sky-300"
          title="缩小"
        >
          <Minus className="h-4 w-4" />
        </button>
        <button
          type="button"
          onClick={() => fitView()}
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700 bg-slate-900/90 text-slate-200 shadow hover:border-sky-400 hover:text-sky-300"
          title="适配全馆"
        >
          <Maximize2 className="h-4 w-4" />
        </button>
        {selectedBooth && selectedBooth.h === hall && (
          <button
            type="button"
            onClick={() => centerOnPoint(selectedBooth.x + selectedBooth.w / 2, selectedBooth.y + selectedBooth.ht / 2, 2.0)}
            className="flex h-9 w-9 items-center justify-center rounded-lg border border-rose-500/70 bg-rose-950/90 text-rose-200 shadow hover:bg-rose-900"
            title="定位到已选摊位"
          >
            <LocateFixed className="h-4 w-4" />
          </button>
        )}
      </div>

      {/* Bottom Legend Bar */}
      <div className="pointer-events-none absolute bottom-3 left-3 right-14 z-10 flex flex-wrap items-center gap-3 rounded-lg border border-slate-800 bg-slate-900/88 px-3 py-1.5 text-[11px] text-slate-300 backdrop-blur">
        <span className="font-semibold text-white">{hallMeta.fullLabel}</span>
        <span className="text-slate-400">{hallBooths.length} 摊 · {hallMeta.highlights}</span>
        <span className="ml-auto hidden sm:inline text-slate-400">滚轮/双指缩放 · 点击任意摊位看黑话翻译与真实刊物</span>
      </div>
    </div>
  );
};
