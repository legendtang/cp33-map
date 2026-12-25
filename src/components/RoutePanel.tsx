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
  Share2,
  Sparkles,
  Train,
  Trash2,
} from 'lucide-react';
import type { EntryTicketMode, PlannedRoute, RouteStop } from '../types';
import { ENTRY_PRESETS, EXIT_TO_HONGQIAO, HALL_BY_KEY, translateBoothCode } from '../lib/venue';
import { encodePlanHash } from '../lib/planSync';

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
  const [syncCopied, setSyncCopied] = useState(false);

  const entry = ENTRY_PRESETS[entryMode];
  const modes: EntryTicketMode[] = ['regular', 'vip', 'coser'];

  const copyTextWithFallback = (text: string, onSuccess: () => void) => {
    const fallback = () => {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) onSuccess();
      } catch {}
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(onSuccess, fallback);
    } else {
      fallback();
    }
  };

  const copySyncLink = () => {
    const hash = encodePlanHash(entryMode, plannedRoute.orderedStops);
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    copyTextWithFallback(url, () => {
      setSyncCopied(true);
      setTimeout(() => setSyncCopied(false), 2400);
    });
  };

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
      const wanted = s.wantedWorks && s.wantedWorks.length > 0 ? ` [想买: ${s.wantedWorks.join('、')}]` : '';
      lines.push(
        `${i + 1}. ${s.done ? '[已打卡] ' : ''}${s.boothCode} · ${s.shopName || s.ip}${wanted}（${translateBoothCode(s.boothCode, s.hall)}）`
      );
      if (leg) {
        lines.push(`   ↳ ${leg.hint}（约 ${leg.distanceMeters}m / ${leg.minutes}分钟）`);
      }
    });
    lines.push('');
    lines.push('【回虹桥枢纽推荐】15:00 后走 1.1/8.1 馆东出口步行约 800m 直达虹桥枢纽商圈；或坐官方免费「虹桥火车站专线」接驳车；15:00 前走 4/5 馆西出口坐 2 号线 1 站回虹桥火车站。');
    copyTextWithFallback(lines.join('\n'), () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Step 1: Hongqiao Hub -> Ticket Gate */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2.5 dark:border-sky-500/30 dark:bg-sky-950/25">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300">
            <Train className="h-4 w-4" />
            起点：虹桥枢纽方向（展馆东侧）
          </div>
          <button
            type="button"
            onClick={onShowOverview}
            className="text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400"
          >
            看全馆动线
          </button>
        </div>

        <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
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
                    ? 'border-sky-600 bg-sky-600 text-white shadow-xs dark:border-sky-400 dark:bg-sky-500/25 dark:text-white'
                    : 'border-slate-200 bg-white text-slate-700 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                }`}
              >
                <div className="text-xs font-bold leading-tight">
                  {m === 'regular' ? '常服普票' : m === 'vip' ? 'VIP 票' : 'COSER普票'}
                </div>
                <div
                  className={`mt-0.5 text-[10px] leading-tight ${
                    active ? 'text-sky-100 dark:text-sky-300' : 'text-sky-700 dark:text-sky-300/90'
                  }`}
                >
                  {p.badge}
                </div>
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => setShowHubIn((v) => !v)}
          className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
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
                    ? 'border-emerald-300 bg-emerald-50/80 dark:border-emerald-500/40 dark:bg-emerald-950/25'
                    : 'border-slate-200 bg-white dark:border-slate-700/80 dark:bg-slate-800/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-slate-900 dark:text-slate-100">
                    {st.method}
                    {st.recommended && (
                      <span className="ml-1.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] text-white dark:bg-emerald-500/20 dark:text-emerald-300">
                        推荐
                      </span>
                    )}
                  </span>
                  <span className="text-[11px] font-semibold text-sky-700 dark:text-sky-300 shrink-0">{st.duration}</span>
                </div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{st.detail}</p>
              </div>
            ))}
            <div className="rounded-lg bg-amber-50 border border-amber-200 p-2 text-[11px] text-amber-900 space-y-1 dark:bg-amber-950/30 dark:border-amber-500/30 dark:text-amber-200">
              {entry.tips.map((t, i) => (
                <div key={i}>• {t}</div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Optimized Multi-Stop Route */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-800/60">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <Navigation className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            场内最优排线（已自动顺路排序）
          </div>
          {plannedRoute.orderedStops.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap justify-end">
              <button
                type="button"
                onClick={copySyncLink}
                className="inline-flex items-center gap-1 rounded-md border border-sky-300 bg-sky-50 px-2 py-1 text-[11px] font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                title="生成同步链接发到手机或 iPad，点开自动导入并保存清单"
              >
                <Share2 className="h-3 w-3" />
                {syncCopied ? '已复制链接' : '同步手机'}
              </button>
              <button
                type="button"
                onClick={copyPlanText}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Copy className="h-3 w-3" />
                {copied ? '已复制' : '复制文字'}
              </button>
              <button
                type="button"
                onClick={onClearAll}
                className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
              >
                <Trash2 className="h-3 w-3" />
                清空
              </button>
            </div>
          )}
        </div>

        {plannedRoute.orderedStops.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center space-y-1.5 dark:border-slate-700 dark:bg-slate-900/50">
            <Sparkles className="mx-auto h-5 w-5 text-sky-600 dark:text-sky-400" />
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">还没有添加逛展目标</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              去「全量 IP 筛选」或「搜索」找到想逛的 IP/摊位，点「+路线」，这里会自动从【{entry.gateShort}】帮你算出少走冤枉路的最短顺序！
            </p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-2 rounded-lg bg-slate-50 p-2.5 text-center border border-slate-200 dark:bg-slate-900/70 dark:border-slate-700/80">
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">目标摊位</div>
                <div className="text-sm font-black text-slate-900 dark:text-white">{plannedRoute.orderedStops.length} 站</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">预估步程</div>
                <div className="text-sm font-black text-sky-700 dark:text-sky-300">~{plannedRoute.totalMeters} m</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-500 dark:text-slate-400">纯步行约</div>
                <div className="text-sm font-black text-emerald-700 dark:text-emerald-300">{plannedRoute.totalMinutes} 分钟</div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1 text-[11px]">
              <span className="rounded bg-emerald-100 px-2 py-0.5 font-semibold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                {entry.gateShort}
              </span>
              {plannedRoute.hallSequence.map((h) => (
                <React.Fragment key={h}>
                  <span className="text-slate-400">→</span>
                  <span className="rounded bg-sky-100 px-2 py-0.5 font-semibold text-sky-800 dark:bg-sky-500/20 dark:text-sky-200">
                    {HALL_BY_KEY[h].shortLabel}({h})
                  </span>
                </React.Fragment>
              ))}
            </div>

            <div className="space-y-2">
              {plannedRoute.orderedStops.map((stop, idx) => {
                const leg = plannedRoute.legs[idx];
                return (
                  <div
                    key={stop.id}
                    className={`rounded-xl border p-2.5 transition ${
                      stop.done
                        ? 'border-emerald-200 bg-emerald-50/50 opacity-75 dark:border-emerald-500/30 dark:bg-emerald-950/15'
                        : 'border-slate-200 bg-slate-50/60 hover:border-sky-400 dark:border-slate-700/80 dark:bg-slate-900/60'
                    }`}
                  >
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onToggleDone(stop.id)}
                        className="mt-0.5 shrink-0 text-slate-400 hover:text-emerald-600 dark:hover:text-emerald-400"
                        title={stop.done ? '取消打卡' : '标记已买/已去'}
                      >
                        {stop.done ? (
                          <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                        ) : (
                          <Circle className="h-4 w-4" />
                        )}
                      </button>

                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-sky-600 text-[11px] font-black text-white dark:bg-sky-500 dark:text-slate-950">
                            {idx + 1}
                          </span>
                          <span className="font-black text-xs text-rose-700 dark:text-rose-300">{stop.boothCode}</span>
                          <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                            {stop.shopName || stop.circleName || stop.ip}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-sky-700 dark:text-sky-300/90 truncate">
                          {stop.ip} · {stop.sectionPlain}
                        </div>
                        {stop.wantedWorks && stop.wantedWorks.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {stop.wantedWorks.map((w) => (
                              <span
                                key={w}
                                className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                              >
                                想买：{w}
                              </span>
                            ))}
                          </div>
                        )}
                        {leg && (
                          <div className="mt-1 flex items-center gap-1 text-[10px] text-slate-500 dark:text-slate-400">
                            <Footprints className="h-3 w-3 shrink-0" />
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
                          className="rounded-md bg-white border border-slate-200 p-1.5 text-sky-600 hover:bg-sky-600 hover:text-white dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                          title="在精图中定位"
                        >
                          <MapPin className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onRemoveStop(stop.id)}
                          className="rounded-md bg-white border border-slate-200 p-1.5 text-slate-400 hover:bg-rose-100 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-800 dark:hover:bg-rose-500/30 dark:hover:text-rose-300"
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
            <p className="text-[10px] text-slate-400 dark:text-slate-500 leading-relaxed pt-1">
              所有路线、已记刊物、打卡进度与 IP 筛选均自动持久化保存在当前浏览器；换设备看请点右上「同步手机」发链接一键导入。
            </p>
          </>
        )}
      </div>

      {/* Step 3: Return to Hongqiao Hub */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2 shadow-xs dark:border-slate-800 dark:bg-slate-800/60">
        <button
          type="button"
          onClick={() => setShowHubOut((v) => !v)}
          className="flex w-full items-center justify-between text-xs font-bold text-emerald-700 dark:text-emerald-300"
        >
          <span>逛完怎么回虹桥枢纽？（离场抄近路）</span>
          {showHubOut ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
        </button>

        {showHubOut && (
          <div className="space-y-2 pt-1">
            {EXIT_TO_HONGQIAO.map((ex, i) => (
              <div
                key={i}
                className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 text-xs space-y-1 dark:border-slate-700/80 dark:bg-slate-900/60"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-semibold text-amber-700 dark:text-amber-300">{ex.window}</span>
                  <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-800 shrink-0 dark:bg-emerald-500/20 dark:text-emerald-300">
                    {ex.badge}
                  </span>
                </div>
                <div className="font-bold text-slate-900 dark:text-white">{ex.title}</div>
                <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">{ex.detail}</p>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
