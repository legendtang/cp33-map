import React, { useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Compass,
  Copy,
  Download,
  FileJson,
  Footprints,
  MapPin,
  Navigation,
  Share2,
  ShoppingBag,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  ArrivalOrigin,
  CompactBooth,
  EntryTicketMode,
  HallKey,
  PlannedRoute,
  RouteStartPoint,
  RouteStop,
} from '../types';
import {
  ARRIVAL_ORIGINS,
  ENTRY_PRESETS,
  EXIT_TO_HONGQIAO,
  HALL_BY_KEY,
  HALLS,
  resolveStartPoint,
  translateBoothCode,
} from '../lib/venue';
import {
  buildBackupFilename,
  encodePlanHash,
  exportBackupJson,
  type DecodedPlan,
  type ParseImportResult,
} from '../lib/planSync';

interface RoutePanelProps {
  entryMode: EntryTicketMode;
  routeStart: RouteStartPoint;
  arrivalOrigin: ArrivalOrigin;
  plannedRoute: PlannedRoute;
  selectedIpIds: Set<string>;
  selectedSectionIndices: Set<number>;
  onChangeEntryMode: (mode: EntryTicketMode) => void;
  onChangeRouteStart: (start: RouteStartPoint) => void;
  onChangeArrivalOrigin: (origin: ArrivalOrigin) => void;
  onFindBoothByCode: (rawCode: string) => CompactBooth | null;
  onToggleDone: (stopId: string) => void;
  onRemoveStop: (stopId: string) => void;
  onRemoveWantedWork: (stopId: string, workName: string) => void;
  onClearAll: () => void;
  onLocateStop: (stop: RouteStop) => void;
  onOpenCart: () => void;
  onShowOverview: () => void;
  onParseImport: (rawText: string) => ParseImportResult;
  onApplyImport: (data: DecodedPlan, mode: 'merge' | 'replace', sourceLabel?: string) => void;
}

export const RoutePanel: React.FC<RoutePanelProps> = ({
  entryMode,
  routeStart,
  arrivalOrigin,
  plannedRoute,
  selectedIpIds,
  selectedSectionIndices,
  onChangeEntryMode,
  onChangeRouteStart,
  onChangeArrivalOrigin,
  onFindBoothByCode,
  onToggleDone,
  onRemoveStop,
  onRemoveWantedWork,
  onClearAll,
  onLocateStop,
  onOpenCart,
  onShowOverview,
  onParseImport,
  onApplyImport,
}) => {
  const [startTab, setStartTab] = useState<'gate' | 'inside'>(
    routeStart.kind === 'gate' ? 'gate' : 'inside'
  );
  const [boothStartInput, setBoothStartInput] = useState('');
  const [boothStartError, setBoothStartError] = useState<string | null>(null);
  const [showHubIn, setShowHubIn] = useState(false);
  const [showHubOut, setShowHubOut] = useState(false);
  const [copied, setCopied] = useState(false);
  const [syncCopied, setSyncCopied] = useState(false);
  const [jsonExported, setJsonExported] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFileError, setImportFileError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const entry = ENTRY_PRESETS[entryMode];
  const resolvedStart = useMemo(
    () => resolveStartPoint(routeStart, entryMode),
    [routeStart, entryMode]
  );
  const modes: EntryTicketMode[] = ['regular', 'vip', 'coser'];
  const currentOriginMeta =
    ARRIVAL_ORIGINS.find((o) => o.id === arrivalOrigin) || ARRIVAL_ORIGINS[0];
  const arrivalSteps = entry.arrivalByOrigin[arrivalOrigin] || entry.fromHubSteps;
  const favCount = selectedIpIds.size + selectedSectionIndices.size;
  const wantedWorkCount = useMemo(
    () => plannedRoute.orderedStops.reduce((acc, s) => acc + (s.wantedWorks?.length || 0), 0),
    [plannedRoute.orderedStops]
  );
  const hasExportableData = plannedRoute.orderedStops.length > 0 || favCount > 0;
  const parsedImport = useMemo(
    () => (importText.trim() ? onParseImport(importText) : null),
    [importText, onParseImport]
  );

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
    if (!hasExportableData) return;
    const hash = encodePlanHash(
      entryMode,
      plannedRoute.orderedStops,
      selectedIpIds,
      selectedSectionIndices,
      routeStart
    );
    const url = `${window.location.origin}${window.location.pathname}${hash}`;
    copyTextWithFallback(url, () => {
      setSyncCopied(true);
      setTimeout(() => setSyncCopied(false), 2400);
    });
  };

  const downloadBackupJson = () => {
    if (!hasExportableData) return;
    const jsonStr = exportBackupJson({
      entryMode,
      routeStart,
      stops: plannedRoute.orderedStops,
      selectedIpIds,
      selectedSectionIndices,
    });
    const blob = new Blob([jsonStr], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildBackupFilename();
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    setJsonExported(true);
    setTimeout(() => setJsonExported(false), 2200);
  };

  const handleImportFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setImportFileError('文件超过 2MB，请确认选择的是 CP33 导出的 JSON 备份文件。');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImportFileError(null);
      setImportText(String(reader.result || ''));
    };
    reader.onerror = () => {
      setImportFileError('读取文件失败，请重试或直接粘贴文件内容。');
    };
    reader.readAsText(file, 'utf-8');
  };

  const confirmImport = (mode: 'merge' | 'replace') => {
    if (!parsedImport || !parsedImport.ok) return;
    const sourceLabel = parsedImport.source === 'json' ? 'JSON 备份' : '同步链接/口令';
    onApplyImport(parsedImport.data, mode, sourceLabel);
    setImportText('');
    setImportFileError(null);
    setImportOpen(false);
  };

  const applyBoothStartInput = () => {
    const raw = boothStartInput.trim();
    if (!raw) {
      setBoothStartError('请输入摊位号，例如 贰K16、捌辛78 或 创001');
      return;
    }
    const found = onFindBoothByCode(raw);
    if (!found) {
      setBoothStartError(`未找到摊位「${raw}」，请带上馆名（如 贰K16 / 二馆K16 / 捌辛78）重试`);
      return;
    }
    setBoothStartError(null);
    setBoothStartInput('');
    onChangeRouteStart({
      kind: 'booth',
      boothCode: found.c,
      hall: found.h,
      x: found.x + found.w / 2,
      y: found.y + found.ht / 2,
      label: found.sn || found.cn || undefined,
    });
  };

  const copyPlanText = () => {
    const lines: string[] = [
      `【CP33 逛展路线（${resolvedStart.shortLabel}出发）】`,
      `出发起点：${resolvedStart.fullLabel}`,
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
    lines.push('【散场离场参考】15:00 后走 1.1/8.1 馆东出口步行约 800m 直达虹桥枢纽商圈；P2(15:00起)/北广场(16:00起)有免费虹桥火车站专线接驳车；15:00 前可走 4/5 馆西出口乘 2 号线。');
    copyTextWithFallback(lines.join('\n'), () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    });
  };

  return (
    <div className="space-y-3 pb-8">
      {/* Step 1: Flexible Route Starting Point (Ticket Gate OR In-Venue Hall / Booth) */}
      <div className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 space-y-2.5 dark:border-sky-500/30 dark:bg-sky-950/25">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-800 dark:text-sky-300">
            <Compass className="h-4 w-4 shrink-0" />
            <span>出发起点：{resolvedStart.shortLabel}</span>
          </div>
          <button
            type="button"
            onClick={onShowOverview}
            className="text-[11px] font-semibold text-sky-600 hover:underline dark:text-sky-400 shrink-0"
          >
            看全馆动线
          </button>
        </div>

        {/* Mode Switch: Official Ticket Gate vs Already Inside Venue */}
        <div className="grid grid-cols-2 gap-1 rounded-lg bg-white/80 p-1 border border-sky-200/80 dark:bg-slate-900/70 dark:border-slate-700">
          <button
            type="button"
            onClick={() => {
              setStartTab('gate');
              if (routeStart.kind !== 'gate') {
                onChangeRouteStart({ kind: 'gate', entryMode });
              }
            }}
            className={`rounded-md py-1.5 text-[11px] font-bold transition ${
              startTab === 'gate' && routeStart.kind === 'gate'
                ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            按票种入口入馆
          </button>
          <button
            type="button"
            onClick={() => setStartTab('inside')}
            className={`rounded-md py-1.5 text-[11px] font-bold transition ${
              startTab === 'inside' || routeStart.kind !== 'gate'
                ? 'bg-emerald-600 text-white shadow-xs dark:bg-emerald-500 dark:text-slate-950'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300'
            }`}
          >
            已在场内（按馆/摊重排）
          </button>
        </div>

        {startTab === 'gate' && routeStart.kind === 'gate' ? (
          <>
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              普票、VIP、COS 入口位置完全不同！切换票种后，全馆最优馆序与步行路线会立即重新计算：
            </p>

            <div className="grid grid-cols-3 gap-1.5">
              {modes.map((m) => {
                const p = ENTRY_PRESETS[m];
                const active = routeStart.kind === 'gate' && m === entryMode;
                return (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      onChangeEntryMode(m);
                      onChangeRouteStart({ kind: 'gate', entryMode: m });
                    }}
                    className={`rounded-lg border px-2 py-2 text-left transition ${
                      active
                        ? 'border-sky-600 bg-sky-600 text-white shadow-xs dark:border-sky-400 dark:bg-sky-500/30 dark:text-white'
                        : 'border-slate-200 bg-white text-slate-700 hover:border-sky-300 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-300'
                    }`}
                  >
                    <div className="text-xs font-bold leading-tight">{p.shortTitle}</div>
                    <div
                      className={`mt-0.5 text-[10px] leading-tight ${
                        active ? 'text-sky-100 dark:text-sky-200' : 'text-sky-700 dark:text-sky-300/90'
                      }`}
                    >
                      {p.badge}
                    </div>
                    <div
                      className={`mt-0.5 text-[9px] leading-tight ${
                        active ? 'text-sky-200 dark:text-sky-300' : 'text-slate-400 dark:text-slate-500'
                      }`}
                    >
                      {p.dropOffRoad}
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Optional arrival origin guidance (Hongqiao / Metro Line 2 / Taxi) */}
            <button
              type="button"
              onClick={() => setShowHubIn((v) => !v)}
              className="flex w-full items-center justify-between rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-800 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <span>怎么到【{entry.gateShort}】？（{currentOriginMeta.shortLabel}出发）</span>
              {showHubIn ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {showHubIn && (
              <div className="space-y-2 pt-0.5">
                <div className="grid grid-cols-3 gap-1">
                  {ARRIVAL_ORIGINS.map((orig) => (
                    <button
                      key={orig.id}
                      type="button"
                      onClick={() => onChangeArrivalOrigin(orig.id)}
                      className={`rounded-md border px-2 py-1 text-[10px] font-bold transition ${
                        arrivalOrigin === orig.id
                          ? 'border-emerald-600 bg-emerald-600 text-white dark:border-emerald-400 dark:bg-emerald-500/25 dark:text-emerald-200'
                          : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                      }`}
                    >
                      {orig.shortLabel}
                    </button>
                  ))}
                </div>
                {arrivalSteps.map((st, idx) => (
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
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">
              已经进馆、刚换完装（5.1馆）或正站在某个摊位前？选你当前所在展馆或输入摊位号，立刻从当前位置重算最短逛摊顺序：
            </p>

            {routeStart.kind === 'booth' && (
              <div className="flex items-center justify-between gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/35 dark:text-emerald-200">
                <span className="truncate font-bold">
                  当前摊位起点：{routeStart.boothCode}
                  {routeStart.label ? ` · ${routeStart.label}` : ''}（{HALL_BY_KEY[routeStart.hall].shortLabel}）
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setStartTab('gate');
                    onChangeRouteStart({ kind: 'gate', entryMode });
                  }}
                  className="shrink-0 rounded bg-white px-1.5 py-0.5 text-[10px] font-bold text-slate-700 border border-emerald-200 hover:bg-emerald-100 dark:bg-slate-800 dark:text-slate-200 dark:border-emerald-500/30"
                >
                  切回入口
                </button>
              </div>
            )}

            <div>
              <div className="mb-1 text-[10px] font-bold text-slate-500 dark:text-slate-400">
                点击当前所在展馆设为起点：
              </div>
              <div className="grid grid-cols-4 gap-1">
                {HALLS.map((h) => {
                  const active = routeStart.kind === 'hall' && routeStart.hall === h.key;
                  return (
                    <button
                      key={h.key}
                      type="button"
                      onClick={() => onChangeRouteStart({ kind: 'hall', hall: h.key })}
                      className={`rounded-lg border px-1.5 py-1.5 text-center transition ${
                        active
                          ? 'border-emerald-600 bg-emerald-600 text-white shadow-xs dark:border-emerald-400 dark:bg-emerald-500 dark:text-slate-950'
                          : 'border-slate-200 bg-white text-slate-700 hover:border-emerald-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="text-[11px] font-black leading-tight">{h.shortLabel}</div>
                      <div className={`text-[9px] ${active ? 'text-emerald-100 dark:text-slate-900' : 'text-slate-400'}`}>
                        {h.role === '企业馆' ? `企业${h.key}` : `同人${h.key}`}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-1">
              <div className="text-[10px] font-bold text-slate-500 dark:text-slate-400">
                或直接输入当前摊位号（也可在任意摊位详情里点「设为起点」）：
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={boothStartInput}
                  onChange={(e) => {
                    setBoothStartInput(e.target.value);
                    setBoothStartError(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') applyBoothStartInput();
                  }}
                  placeholder="如 贰K16 / 二馆K16 / 捌辛78"
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 placeholder-slate-400 focus:border-emerald-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                />
                <button
                  type="button"
                  onClick={applyBoothStartInput}
                  className="shrink-0 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                >
                  设为起点
                </button>
              </div>
              {boothStartError && (
                <div className="text-[10px] font-medium text-rose-600 dark:text-rose-400">
                  {boothStartError}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Step 2: Optimized Multi-Stop Route */}
      <div className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5 shadow-xs dark:border-slate-800 dark:bg-slate-800/60">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-white">
            <Navigation className="h-4 w-4 text-sky-600 dark:text-sky-400" />
            场内最优排线（已自动顺路排序）
          </div>
          {plannedRoute.orderedStops.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap justify-end">
              <button
                type="button"
                onClick={onOpenCart}
                className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                title="带封面的逛摊购物车快速预览"
              >
                <ShoppingBag className="h-3 w-3" />
                购物车预览
              </button>
              <button
                type="button"
                onClick={copyPlanText}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-50 px-2 py-1 text-[11px] font-medium text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              >
                <Copy className="h-3 w-3" />
                {copied ? '已复制' : '复制文字'}
              </button>
              {confirmingClear ? (
                <div className="inline-flex items-center gap-1 rounded-md border border-rose-300 bg-rose-50 px-1.5 py-0.5 text-[11px] dark:border-rose-500/40 dark:bg-rose-950/50">
                  <span className="font-bold text-rose-700 dark:text-rose-200">清空全部？</span>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmingClear(false);
                      onClearAll();
                    }}
                    className="rounded bg-rose-600 px-1.5 py-0.5 font-bold text-white hover:bg-rose-700"
                  >
                    确认
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmingClear(false)}
                    className="rounded border border-slate-300 bg-white px-1.5 py-0.5 text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                  >
                    取消
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmingClear(true)}
                  className="inline-flex items-center gap-1 rounded-md border border-rose-200 bg-rose-50 px-2 py-1 text-[11px] font-medium text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-950/40 dark:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  清空
                </button>
              )}
            </div>
          )}
        </div>

        {/* Cross-Device Sync & JSON Backup Export / Import (always accessible even when empty) */}
        <div className="rounded-lg border border-slate-200 bg-slate-50/90 p-2.5 space-y-2 dark:border-slate-700/80 dark:bg-slate-900/60">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[11px] font-bold text-slate-700 dark:text-slate-200">
              跨设备同步 / 备份导入导出
            </div>
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              {hasExportableData
                ? `${plannedRoute.orderedStops.length} 摊${wantedWorkCount > 0 ? ` · ${wantedWorkCount} 本想买` : ''}${favCount > 0 ? ` · ${favCount} 项 IP 收藏` : ''}`
                : '本机空清单可直接导入'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <button
              type="button"
              disabled={!hasExportableData}
              onClick={copySyncLink}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2 py-1.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 disabled:opacity-40 disabled:cursor-not-allowed dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
              title="复制带 #plan= 的同步链接（含路线、想买刊物、打卡和勾选 IP），发到手机/iPad 打开自动导入"
            >
              <Share2 className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{syncCopied ? '已复制链接' : '同步链接'}</span>
            </button>

            <button
              type="button"
              disabled={!hasExportableData}
              onClick={downloadBackupJson}
              className="inline-flex items-center justify-center gap-1 rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:border-sky-500 hover:text-sky-700 disabled:opacity-40 disabled:cursor-not-allowed dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              title="下载 JSON 备份文件（含逛摊路线、想买刊物、打卡状态、票种与已勾选 IP 收藏）"
            >
              <Download className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{jsonExported ? '已下载' : '导出 JSON'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setImportOpen((v) => !v);
                setImportFileError(null);
              }}
              className={`inline-flex items-center justify-center gap-1 rounded-lg border px-2 py-1.5 text-[11px] font-bold transition ${
                importOpen
                  ? 'border-emerald-500 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200'
              }`}
              title="从 JSON 备份文件或粘贴的同步链接/口令导入路线与 IP 收藏"
            >
              <Upload className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{importOpen ? '收起导入' : '导入数据'}</span>
            </button>
          </div>

          {importOpen && (
            <div className="rounded-lg border border-emerald-200 bg-white p-2.5 space-y-2 dark:border-emerald-500/30 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-slate-800 dark:text-slate-100">
                  选择 JSON 文件，或粘贴同步链接 / 备份内容
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setImportOpen(false);
                    setImportText('');
                    setImportFileError(null);
                  }}
                  className="rounded p-0.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
                  aria-label="关闭导入面板"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>

              <input
                ref={fileInputRef}
                type="file"
                accept=".json,application/json,text/plain"
                onChange={handleImportFileChange}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-sky-400 bg-sky-50/70 py-2 text-[11px] font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/50 dark:bg-sky-950/30 dark:text-sky-200"
              >
                <FileJson className="h-3.5 w-3.5" />
                选择本机 .json 备份文件
              </button>

              <textarea
                value={importText}
                onChange={(e) => {
                  setImportFileError(null);
                  setImportText(e.target.value);
                }}
                rows={3}
                placeholder="也可以直接粘贴「同步链接」（https://.../#plan=...）、同步口令，或 JSON 备份文本"
                className="w-full rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-2 text-[11px] text-slate-900 placeholder-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />

              {importFileError && (
                <div className="rounded-md bg-rose-50 border border-rose-200 px-2 py-1.5 text-[11px] text-rose-700 dark:bg-rose-950/40 dark:border-rose-500/30 dark:text-rose-300">
                  {importFileError}
                </div>
              )}

              {parsedImport && !parsedImport.ok && (
                <div className="rounded-md bg-rose-50 border border-rose-200 px-2 py-1.5 text-[11px] text-rose-700 dark:bg-rose-950/40 dark:border-rose-500/30 dark:text-rose-300">
                  {parsedImport.error}
                </div>
              )}

              {parsedImport && parsedImport.ok && (
                <div className="space-y-2">
                  <div className="rounded-md bg-emerald-50 border border-emerald-200 px-2.5 py-1.5 text-[11px] text-emerald-900 dark:bg-emerald-950/40 dark:border-emerald-500/30 dark:text-emerald-200">
                    解析成功（{parsedImport.source === 'json' ? 'JSON 备份' : '同步链接'}）：
                    <strong>{parsedImport.data.stops.length} 个摊位</strong>
                    {parsedImport.data.stops.reduce((n, s) => n + (s.wantedWorks?.length || 0), 0) > 0 && (
                      <>
                        {' · '}
                        <strong>
                          {parsedImport.data.stops.reduce((n, s) => n + (s.wantedWorks?.length || 0), 0)} 本想买
                        </strong>
                      </>
                    )}
                    {parsedImport.data.selectedIpIds.length + parsedImport.data.selectedSectionIndices.length > 0 && (
                      <>
                        {' · '}
                        <strong>
                          {parsedImport.data.selectedIpIds.length + parsedImport.data.selectedSectionIndices.length} 项 IP 收藏
                        </strong>
                      </>
                    )}
                    {` · 票种：${ENTRY_PRESETS[parsedImport.data.entryMode].title}`}
                    {parsedImport.data.skippedBooths > 0 && `（跳过 ${parsedImport.data.skippedBooths} 条无效摊号）`}
                  </div>

                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => confirmImport('merge')}
                      className="rounded-lg bg-emerald-600 px-2.5 py-2 text-[11px] font-bold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-slate-950"
                    >
                      合并导入（保留已有）
                    </button>
                    <button
                      type="button"
                      onClick={() => confirmImport('replace')}
                      className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-[11px] font-bold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200"
                    >
                      覆盖还原（以此为准）
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}
        </div>

        {plannedRoute.orderedStops.length === 0 ? (
          <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 p-4 text-center space-y-1.5 dark:border-slate-700 dark:bg-slate-900/50">
            <Sparkles className="mx-auto h-5 w-5 text-sky-600 dark:text-sky-400" />
            <div className="text-xs font-bold text-slate-800 dark:text-slate-200">还没有添加逛展目标</div>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              去「全量 IP 筛选」或「搜索」找到想逛的 IP/摊位，点「+路线」，这里会自动从【{resolvedStart.shortLabel}】帮你算出少走冤枉路的最短顺序！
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
                起：{resolvedStart.shortLabel}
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
                          {stop.status === 'soldout' && (
                            <span className="rounded bg-slate-700 px-1.5 py-0.5 text-[10px] font-bold text-white">
                              已切
                            </span>
                          )}
                          <span
                            className={`text-xs font-bold truncate ${
                              stop.status === 'soldout'
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-white'
                            }`}
                          >
                            {stop.shopName || stop.circleName || stop.ip}
                          </span>
                          {typeof stop.budgetYuan === 'number' && stop.budgetYuan > 0 && (
                            <span className="rounded bg-rose-50 px-1.5 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                              ¥{stop.budgetYuan}
                            </span>
                          )}
                        </div>
                        {stop.note && (
                          <div className="mt-0.5 text-[10px] text-amber-800 dark:text-amber-300 truncate">
                            备：{stop.note}
                          </div>
                        )}
                        <div className="mt-0.5 text-[11px] text-sky-700 dark:text-sky-300/90 truncate">
                          {stop.ip} · {stop.sectionPlain}
                        </div>
                        {stop.wantedWorks && stop.wantedWorks.length > 0 && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {stop.wantedWorks.map((w) => (
                              <span
                                key={w}
                                className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-900 dark:bg-amber-500/20 dark:text-amber-200"
                              >
                                <button
                                  type="button"
                                  onClick={() => onLocateStop(stop)}
                                  className="hover:underline text-left"
                                  title="查看该摊位刊物详情"
                                >
                                  想买：{w}
                                </button>
                                <button
                                  type="button"
                                  onClick={() => onRemoveWantedWork(stop.id, w)}
                                  className="rounded hover:bg-amber-200/80 dark:hover:bg-amber-500/30 p-0.5"
                                  aria-label={`移除想买刊物 ${w}`}
                                  title="移出这本刊物"
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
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
              所有路线、已记刊物、打卡进度与勾选 IP 收藏均自动持久化保存在当前浏览器；跨设备可用上方「同步链接」一键直达，或用「导出 JSON / 导入数据」随时备份还原。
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
          <span>散场离场抄近路（东出口 / 接驳车 / 2号线）</span>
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
