import React, { useMemo } from 'react';
import type { CompactBooth, EntryTicketMode, HallKey, PlannedRoute } from '../types';
import {
  CLOVER_CENTER,
  CLOVER_SIZE,
  ENTRY_PRESETS,
  HALL_7_POLYGON_GLOBAL,
  HALLS,
  hallToGlobal,
  PLAZA_RADIUS,
} from '../lib/venue';

interface CloverMapProps {
  booths: CompactBooth[];
  highlightBoothCodes: Set<string>;
  selectedBooth: CompactBooth | null;
  entryMode: EntryTicketMode;
  plannedRoute: PlannedRoute;
  onSelectHall: (hall: HallKey) => void;
}

export const CloverMap: React.FC<CloverMapProps> = ({
  booths,
  highlightBoothCodes,
  selectedBooth,
  entryMode,
  plannedRoute,
  onSelectHall,
}) => {
  const entry = ENTRY_PRESETS[entryMode];

  // Count matched booths per hall & compute sampled heat dots for highlighting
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
    <div className="relative h-full w-full overflow-hidden bg-[#080f1e] select-none flex items-center justify-center">
      {/* Subtle blueprint grid background */}
      <div
        className="pointer-events-none absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            'radial-gradient(circle at 1px 1px, rgba(148,163,184,0.35) 1px, transparent 0)',
          backgroundSize: '28px 28px',
        }}
      />

      <svg
        viewBox="-650 -520 10500 10100"
        className="h-full w-full max-h-full max-w-full"
        role="img"
        aria-label="CP33 国家会展中心四叶草全馆总览地图"
      >
        <defs>
          <filter id="glow-sky" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="45" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <marker id="arrow-route" viewBox="0 0 10 10" refX="7" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
            <path d="M 0 1 L 10 5 L 0 9 z" fill="#38bdf8" />
          </marker>
        </defs>

        {/* Surrounding roads & landmark bands */}
        {/* North: Songze Ave + North Plaza */}
        <rect x="1200" y="-360" width="6600" height="320" rx="40" fill="#0f172a" stroke="#1e293b" strokeWidth="14" />
        <text x="4500" y="-145" textAnchor="middle" fill="#94a3b8" fontSize="200" fontWeight="700">
          北 · 崧泽大道 / 北广场（VIP网约车下客点 · 16:00起接驳车）
        </text>

        {/* South: Yinggang East Rd */}
        <rect x="1200" y="9050" width="6600" height="320" rx="40" fill="#0f172a" stroke="#1e293b" strokeWidth="14" />
        <text x="4500" y="9265" textAnchor="middle" fill="#94a3b8" fontSize="200" fontWeight="700">
          南 · 盈港东路（常服普票网约车推荐下客点 → 7.1馆入口）
        </text>

        {/* West: Zhuguang Rd + Metro Line 2 */}
        <g transform="translate(-480, 3950)">
          <rect x="0" y="0" width="1280" height="1120" rx="90" fill="#0c2a1e" stroke="#22c55e" strokeWidth="26" />
          <text x="640" y="340" textAnchor="middle" fill="#4ade80" fontSize="195" fontWeight="800">
            地铁 2 号线
          </text>
          <text x="640" y="590" textAnchor="middle" fill="#e2e8f0" fontSize="170" fontWeight="700">
            国家会展中心站
          </text>
          <text x="640" y="820" textAnchor="middle" fill="#86efac" fontSize="145">
            5/6号口 · 1站回虹桥站
          </text>
          <text x="640" y="1020" textAnchor="middle" fill="#94a3b8" fontSize="135">
            西出口(15:00前) / P2接驳车
          </text>
        </g>

        {/* East: Hongqiao Hub */}
        <g transform="translate(8150, 3680)">
          <rect x="0" y="0" width="1520" height="1640" rx="110" fill="#172554" stroke="#38bdf8" strokeWidth="32" />
          <text x="760" y="340" textAnchor="middle" fill="#7dd3fc" fontSize="175" fontWeight="700">
            东 · 涞港路方向
          </text>
          <text x="760" y="670" textAnchor="middle" fill="#ffffff" fontSize="230" fontWeight="900">
            虹桥枢纽
          </text>
          <text x="760" y="950" textAnchor="middle" fill="#fde047" fontSize="175" fontWeight="800">
            虹桥火车站 / 天地商圈
          </text>
          <text x="760" y="1210" textAnchor="middle" fill="#bae6fd" fontSize="145">
            步行天桥约 800m–1.5km
          </text>
          <text x="760" y="1430" textAnchor="middle" fill="#38bdf8" fontSize="140" fontWeight="700">
            15:00后1/8馆东出口直通商圈
          </text>
          <text x="760" y="1590" textAnchor="middle" fill="#94a3b8" fontSize="130">
            (COSER普票由东登录厅直入)
          </text>
        </g>

        {/* Central Plaza & connecting ring */}
        <circle
          cx={CLOVER_CENTER}
          cy={CLOVER_CENTER}
          r={PLAZA_RADIUS + 260}
          fill="none"
          stroke="#1e293b"
          strokeWidth="120"
          strokeDasharray="160 90"
        />
        <circle
          cx={CLOVER_CENTER}
          cy={CLOVER_CENTER}
          r={PLAZA_RADIUS}
          fill="#0f172a"
          stroke="#334155"
          strokeWidth="28"
        />
        <text x={CLOVER_CENTER} y={CLOVER_CENTER - 140} textAnchor="middle" fill="#e2e8f0" fontSize="280" fontWeight="800">
          中央广场
        </text>
        <text x={CLOVER_CENTER} y={CLOVER_CENTER + 170} textAnchor="middle" fill="#94a3b8" fontSize="165">
          餐饮商业区 · 顺丰寄件
        </text>
        <text x={CLOVER_CENTER} y={CLOVER_CENTER + 400} textAnchor="middle" fill="#fb923c" fontSize="155" fontWeight="600">
          免费红糖姜茶派发点
        </text>

        {/* 7.1H Regular Ticket Entry Buffer (non-booth hall) */}
        <polygon
          points={HALL_7_POLYGON_GLOBAL.map((p) => `${p.x},${p.y}`).join(' ')}
          fill="#1e293b"
          stroke={entryMode === 'regular' ? '#38bdf8' : '#475569'}
          strokeWidth={entryMode === 'regular' ? 46 : 24}
          strokeDasharray="100 60"
        />
        <g transform="translate(5920, 6860)">
          <text x="0" y="-120" textAnchor="middle" fill="#cbd5e1" fontSize="270" fontWeight="800">
            7.1馆（安检缓冲区）
          </text>
          <text x="0" y="160" textAnchor="middle" fill="#7dd3fc" fontSize="175" fontWeight="700">
            常服普票唯一入口 · 无摊位
          </text>
        </g>

        {/* 7 Exhibition Halls (clickable petals) */}
        {HALLS.map((hall) => {
          const pts = hall.outlineLocal
            .map(([lx, ly]) => hallToGlobal(hall.key, { x: lx, y: ly }))
            .map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`)
            .join(' ');
          const matchCnt = hallMatchCount[hall.key] || 0;
          const inRoute = plannedRoute.hallSequence.includes(hall.key);

          return (
            <g
              key={hall.key}
              onClick={() => onSelectHall(hall.key)}
              className="cursor-pointer transition-opacity hover:opacity-95"
            >
              <polygon
                points={pts}
                fill={hall.fill}
                stroke={matchCnt > 0 ? '#facc15' : inRoute ? '#34d399' : hall.stroke}
                strokeWidth={matchCnt > 0 ? 52 : inRoute ? 44 : 26}
                fillOpacity={highlightBoothCodes.size > 0 && matchCnt === 0 ? 0.35 : 0.92}
              />

              {/* Hall center readable title */}
              <g transform={`translate(${hall.center.x}, ${hall.center.y})`}>
                <text
                  x="0"
                  y="-170"
                  textAnchor="middle"
                  fill="#ffffff"
                  fontSize="310"
                  fontWeight="900"
                >
                  {hall.shortLabel}
                </text>
                <text
                  x="0"
                  y="110"
                  textAnchor="middle"
                  fill="#e2e8f0"
                  fontSize="200"
                  fontWeight="700"
                >
                  {hall.role === '企业馆' ? `企业${hall.key}` : `同人${hall.key}`}
                </text>
                <text
                  x="0"
                  y="360"
                  textAnchor="middle"
                  fill="#cbd5e1"
                  fontSize="145"
                >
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
                    <rect x="-460" y="-170" width="920" height="290" rx="145" fill="#facc15" />
                    <text x="0" y="25" textAnchor="middle" fill="#0f172a" fontSize="195" fontWeight="900">
                      命中 {matchCnt} 摊
                    </text>
                  </g>
                )}
              </g>
            </g>
          );
        })}

        {/* Search highlight heat dots */}
        {matchDots.map((d) => (
          <circle
            key={d.code}
            cx={d.x}
            cy={d.y}
            r="68"
            fill="#facc15"
            fillOpacity="0.88"
            stroke="#0f172a"
            strokeWidth="18"
          />
        ))}

        {/* Planned Route Polylines */}
        {plannedRoute.legs.map((leg, i) => (
          <polyline
            key={`leg-${i}`}
            points={leg.globalPoints.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')}
            fill="none"
            stroke="#38bdf8"
            strokeWidth="72"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={leg.sameHall ? undefined : '140 90'}
            filter="url(#glow-sky)"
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
              <circle
                r="180"
                fill={stop.done ? '#10b981' : '#0284c7'}
                stroke="#ffffff"
                strokeWidth="36"
              />
              <text
                x="0"
                y="72"
                textAnchor="middle"
                fill="#ffffff"
                fontSize="215"
                fontWeight="900"
              >
                {idx + 1}
              </text>
            </g>
          );
        })}

        {/* Selected Booth Beacon */}
        {selectedGlobal && (
          <g transform={`translate(${selectedGlobal.x}, ${selectedGlobal.y})`}>
            <circle r="260" fill="none" stroke="#f43f5e" strokeWidth="45" strokeOpacity="0.6" />
            <circle r="130" fill="#f43f5e" stroke="#ffffff" strokeWidth="36" />
          </g>
        )}

        {/* Active Ticket Entry Gate Marker */}
        <g transform={`translate(${entry.globalPoint.x}, ${entry.globalPoint.y})`}>
          <circle r="290" fill="#22c55e" fillOpacity="0.25" />
          <circle r="165" fill="#16a34a" stroke="#ffffff" strokeWidth="38" />
          <text x="0" y="65" textAnchor="middle" fill="#ffffff" fontSize="190" fontWeight="900">
            入
          </text>
          <g transform="translate(0, -340)">
            <rect x="-760" y="-155" width="1520" height="270" rx="135" fill="#15803d" stroke="#86efac" strokeWidth="20" />
            <text x="0" y="30" textAnchor="middle" fill="#ffffff" fontSize="170" fontWeight="800">
              当前起点：{entry.gateShort}
            </text>
          </g>
        </g>

        {/* Secondary Gate Labels (so user always knows all 3 official entry gates) */}
        {entryMode !== 'vip' && (
          <g transform="translate(6700, 1750)">
            <rect x="-520" y="-120" width="1040" height="220" rx="110" fill="#0f172a" stroke="#84cc16" strokeWidth="20" fillOpacity="0.9" />
            <text x="0" y="32" textAnchor="middle" fill="#bef264" fontSize="145" fontWeight="700">
              VIP 入口 (1-2馆间)
            </text>
          </g>
        )}
        {entryMode !== 'coser' && (
          <g transform="translate(7120, 4500)">
            <rect x="-560" y="-120" width="1120" height="220" rx="110" fill="#0f172a" stroke="#f59e0b" strokeWidth="20" fillOpacity="0.9" />
            <text x="0" y="32" textAnchor="middle" fill="#fde68a" fontSize="145" fontWeight="700">
              东登录厅 (COSER普票)
            </text>
          </g>
        )}
      </svg>

      {/* Bottom floating tip bar */}
      <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full border border-slate-700/80 bg-slate-900/90 px-4 py-1.5 text-xs text-slate-300 shadow-lg backdrop-blur">
        点击任意展馆进入 <span className="font-semibold text-sky-300">高清矢量摊位精图</span> · 东侧直通虹桥枢纽商圈
      </div>
    </div>
  );
};
