import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Copy,
  Footprints,
  MapPin,
  Navigation,
  Sparkles,
  Train,
  Trash2,
} from 'lucide-react';
import type { EntryTicketMode, PlannedRoute, RouteStop } from '../types';
import { ENTRY_PRESETS, EXIT_TO_HONGQIAO, HALL_BY_KEY, translateBoothCode } from '../lib/venue';

interface RoutePanelProps {
  entryMode: EntryTicketMode;
  plannedRoute: PlannedRoute;
  onChangeEntryMode: (mode: EntryTicketMode) => void;
  onToggleDone: (stopId: string) => void;
  onRemoveStop: (stopId: string) => void;
  onClearAll: () => void;
  onLocateStop: (stop: RouteStop) => void;
  onShowOverview: () => void;
}

export const RoutePanel: React.FC<RoutePanelProps> = ({
  entryMode,
  plannedRoute,
  onChangeEntryMode,
  onToggleDone,
  onRemoveStop,
  onClearAll,
  onLocateStop,
  onShowOverview,
}) => {
  const [showHubIn, setShowHubIn] = useState(true);
  const [showHubOut, setShowHubOut] = useState(false);
  const [copied, setCopied] = useState(false);

  const entry = ENTRY_PRESETS[entryMode];
  const modes: EntryTicketMode[] = ['regular', 'vip', 'coser'];

  const copyPlanText = () => {
    const lines: string[] = [
      `【CP33 逛展路线（虹桥枢纽方向出发）】`,
      `票种入口：${entry.title} → ${entry.gateName}`,
      `预计场内总步程：约 ${plannedRoute.totalMeters} 米（约 ${plannedRoute.totalMinutes} 分钟）`,
      `推荐馆序：${plannedRoute.hallSequence.map((h) => HALL_BY_KEY[h].shortLabel).join(' → ') || '待添加目标'}`,
      '',
    ];
    plannedRoute.orderedStops.forEach((s, i) => {
      const leg = plannedRoute.legs[i];
      lines.push(
        `${i + 1}. ${s.done ? '[已打卡] ' : ''}${s.boothCode} · ${s.shopName || s.ip}（${translateBoothCode(s.boothCode, s.hall)}）`
      );
      if (leg) {
        lines.push(`   ↳ ${leg.hint}（约 ${leg.distanceMeters}m / ${leg.minutes}分钟）`);
      }
    });
    lines.push('');
    lines.push('【回虹桥枢纽推荐】15:00 后走 1.1/8.1 馆东出口步行约 800m 直达虹桥枢纽商圈；或坐官方免费「虹桥火车站专线」接驳车；15:00 前走 4/5 馆西出口坐 2 号线 1 站回虹桥火车站。');
    navigator.clipboard?.writeText(lines.join('\n')).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="space-y-3 pb-6">
      {/* Step 1: Hongqiao Hub -> Ticket Gate Selector */}
      <div className="rounded-xl border border-sky-500/30 bg-sky-950/25 p-3 space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
            <Train className="h-4 w-4" />
            起点：虹桥枢纽方向（展馆东侧）
          </div>
          <button
            type="button"
            onClick={onShowOverview}
            className="text-[11px] font-semibold text-sky-400 hover:underline"
          >
            看全馆动线
          </button>
        </div>

        <p className="text-[11px] text-slate-300 leading-relaxed">
          CP33 官方按票种严格分流安检口！选好你的票种，路线会自动匹配真实入口与最优馆序：
        </p>

        <div className="grid grid-cols-3 gap-1.5">
          {modes.map((m) => {
            const p = ENTRY_PRESETS[m];
            const active = m === entryMode;
            return (
              <button
                key={m}
                type="button"
                onClick={() => onChangeEntryMode(m)}
                className={`rounded-lg border px-2 py-2 text-left transition ${
                  active
                    ? 'border-sky-400 bg-sky-500/20 text-white shadow-sm'
                    : 'border-slate-700/80 bg-slate-900/70 text-slate-300 hover:border-slate-500'
                }`}
              >
                <div className="text-xs font-bold leading-tight">
                  {m === 'regular' ? '常服普票' : m === 'vip' ? 'VIP 票' : 'COSER普票'}
                </div>
                <div className="mt-0.5 text-[10px] text-sky-300/90 leading-tight">{p.badge}</div>
              </button>
            );
          })}
        </div>

        {/* Collapsible Hongqiao Hub -> Venue Entry Guide */}
        <button
          type="button"
          onClick={() => setShowHubIn((v) => !v)}
          className="flex w-full items-center justify-between rounded-lg bg-slate-900/80 px-2.5 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-800"
        >
          <span>怎么从虹桥枢纽到【{entry.gateShort}】？</span>
          {showHubIn ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showHubIn && (
          <div className="space-y-2 pt-0.5">
            {entry.fromHubSteps.map((st, idx) => (
              <div
                key={idx}
                className={`rounded-lg border p-2.5 text-xs space-y-1 ${
                  st.recommended
                    ? 'border-emerald-500/40 bg-emerald-950/25'
                    : 'border-slate-800 bg-slate-950/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-100">
                    {st.method}
                    {st.recommended && (
                      <span className="ml-1.5 rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300">
                        推荐
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-semibold text-sky-300 shrink-0">{st.duration}</span>
                </div>
                <p className="text-[11px] text-slate-300 leading-relaxed">{st.detail}</p>
              </div>
            ))}
            <div className="rounded-lg bg-amber-950/30 border border-amber-500/30 p-2 text-[11px] text-amber-200 space-y-1">
              {entry.tips.map((t, i) => (
                <div key={i}>• {t}</div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Optimized In-Venue Multi-Stop Route */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-white">
            <Navigation className="h-4 w-4 text-sky-400" />
            场内最优排线（已自动顺路排序）
          </div>
          {plannedRoute.orderedStops.length > 0 && (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={copyPlanText}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-800 px-2 py-1 text-[11px] text-slate-200 hover:border-sky-400"
              >
                <Copy className="h-3 w-3" />
                {copied ? '已复制' : '复制行程'}
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 rounded-md border border-rose-500/30 bg-rose-950/40 px-2 py-1 text-[11px] text-rose-300 hover:bg-rose-900/50"
              >
                <Trash2 className="h-3 w-3" />
                清空
              </button>
            </div>
          )}
        </div>

        {plannedRoute.orderedStops.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/50 p-4 text-center space-y-1.5">
            <Sparkles className="mx-auto h-5 w-5 text-sky-400" />
            <div className="text-xs font-semibold text-slate-200">还没有添加逛展目标</div>
            <p className="text-[11px] text-slate-400 leading-relaxed">
              去「搜 IP / 刊物 / 摊位」搜索想看的 IP 或点击地图上的任意摊位，点「加入逛展路线」，这里会自动从【{entry.gateShort}】帮你算出少走冤枉路的最短顺序！
            </p>
          </div>
        ) : (
          <>
            {/* Summary bar */}
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-950/80 p-2.5 text-center border border-slate-800">
              <div>
                <div className="text-[10px] text-slate-400">目标摊位</div>
                <div className="text-sm font-black text-white">{plannedRoute.orderedStops.length} 站</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">预估步程</div>
                <div className="text-sm font-black text-sky-300">~{plannedRoute.totalMeters} m</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">纯步行约</div>
                <div className="text-sm font-black text-emerald-300">{plannedRoute.totalMinutes} 分钟</div>
              </div>
            </div>

            {/* Hall Sequence Pills */}
            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <span className="rounded bg-emerald-500/20 px-2 py-0.5 font-semibold text-emerald-300">
                {entry.gateShort}
              </span>
              {plannedRoute.hallSequence.map((h) => (
                <React.Fragment key={h}>
                  <span className="text-slate-500">→</span>
                  <span className="rounded bg-sky-500/20 px-2 py-0.5 font-semibold text-sky-200">
                    {HALL_BY_KEY[h].shortLabel}({h})
                  </span>
                </React.Fragment>
              ))}
            </div>

            {/* Ordered Stop Cards */}
            <div className="space-y-2">
              {plannedRoute.orderedStops.map((stop, idx) => {
                const leg = plannedRoute.legs[idx];
                return (
                  <div
                    key={stop.id}
                    className={`rounded-xl border p-2.5 transition ${
                      stop.done
                        ? 'border-emerald-500/30 bg-emerald-950/15 opacity-70'
                        : 'border-slate-800 bg-slate-950/75 hover:border-sky-500/50'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleDone(stop.id)}
                        className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-400"
                        title={stop.done ? '取消打卡' : '标记已买/已去'}
                      >
                        {stop.done ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-500 text-[11px] font-black text-slate-950">
                            {idx + 1}
                          </span>
                          <span className="font-black text-xs text-rose-300">{stop.boothCode}</span>
                          <span className="text-xs font-bold text-white truncate">
                            {stop.shopName || stop.circleName || stop.ip}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-sky-300/90 truncate">
                          {stop.ip} · {stop.sectionPlain}
                        </div>
                        {leg && (
                          <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-400">
                            <Footprints className="h-3 w-3 shrink-0 text-slate-500" />
                            <span>
                              {leg.hint}（~{leg.distanceMeters}m / {leg.minutes}分）
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => onLocateStop(stop)}
                          className="rounded-md bg-slate-800 p-1.5 text-sky-300 hover:bg-sky-500 hover:text-slate-950"
                          title="在精图中定位"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveStop(stop.id)}
                          className="rounded-md bg-slate-800 p-1.5 text-slate-400 hover:bg-rose-500/30 hover:text-rose-300"
                          title="移除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* Step 3: Return to Hongqiao Hub Guide */}
      <div className="rounded-xl border border-slate-800 bg-slate-900/80 p-3 space-y-2">
        <button
          type="button"
          onClick={() => setShowHubOut((v) => !v)}
          className="flex w-full items-center justify-between text-xs font-bold text-emerald-300"
        >
          <span>逛完怎么回虹桥枢纽？（离场抄近路）</span>
          {showHubOut ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showHubOut && (
          <div className="space-y-2 pt-1">
            {EXIT_TO_HONGQIAO.map((ex, i) => (
              <div key={i} className="rounded-lg border border-slate-800 bg-slate-950/70 p-2.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-300">{ex.window}</span>
                  <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] text-emerald-300 shrink-0">
                    {ex.badge}
                  </span>
                </div>
                <div className="font-bold text-white">{ex.title}</div>
                <p className="text-[11px] text-slate-300 leading-relaxed">{ex.detail}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
