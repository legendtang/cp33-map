import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Ban,
  BookOpen,
  CheckCircle2,
  Circle,
  Flame,
  ImageOff,
  Loader2,
  MapPin,
  Pencil,
  ShoppingBag,
  Trash2,
  X,
} from 'lucide-react';
import type { CompactBooth, LiveWork, PlannedRoute, RouteStop, StopStatus } from '../types';
import {
  fetchCircleWorks,
  getCachedCircleWorks,
  type CircleWorksResult,
} from '../lib/circleWorksCache';
import { formatHeatCount, getCachedWorkHeat, requestWorkHeats } from '../lib/workHeatCache';
import { optimizeCoverThumb } from '../lib/imageUrl';
import { HALL_BY_KEY } from '../lib/venue';

interface CartEntry {
  key: string;
  stop: RouteStop;
  booth?: CompactBooth;
  /** Specific bookmarked work title, or undefined if whole booth was added */
  workName?: string;
  orderNumber: number;
  status: StopStatus;
  price?: number;
  note?: string;
}

export interface CartMetaPatch {
  status?: StopStatus;
  price?: number | null;
  note?: string;
}

interface CartItemCardProps {
  entry: CartEntry;
  onOpenWorkPreview: (booth: CompactBooth, works: LiveWork[], index: number) => void;
  onLocateStop: (stop: RouteStop) => void;
  onUpdateEntryMeta: (stopId: string, workName: string | undefined, patch: CartMetaPatch) => void;
  onRemoveEntry: (stop: RouteStop, workName?: string) => void;
}

const CartItemCard: React.FC<CartItemCardProps> = React.memo(
  ({ entry, onOpenWorkPreview, onLocateStop, onUpdateEntryMeta, onRemoveEntry }) => {
    const { stop, booth, workName, orderNumber, status, price, note } = entry;
    const cardRef = useRef<HTMLDivElement>(null);
    const circleId = booth?.cid || '';
    const [visible, setVisible] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);
    const [hotCount, setHotCount] = useState<number | undefined>(undefined);
    const [editing, setEditing] = useState(false);
    const [priceDraft, setPriceDraft] = useState(price !== undefined ? String(price) : '');
    const [noteDraft, setNoteDraft] = useState(note || '');
    const [result, setResult] = useState<CircleWorksResult | undefined>(() =>
      getCachedCircleWorks(circleId)
    );
    const [loading, setLoading] = useState(false);

    useEffect(() => {
      setPriceDraft(price !== undefined ? String(price) : '');
      setNoteDraft(note || '');
    }, [price, note]);

    useEffect(() => {
      setImgFailed(false);
      setResult(getCachedCircleWorks(circleId));
      setLoading(false);
    }, [circleId]);

    useEffect(() => {
      if (visible || result || !circleId) return;
      const el = cardRef.current;
      if (!el || typeof IntersectionObserver === 'undefined') {
        setVisible(true);
        return;
      }
      const io = new IntersectionObserver(
        (entries) => {
          if (entries.some((e) => e.isIntersecting)) {
            setVisible(true);
            io.disconnect();
          }
        },
        { rootMargin: '240px 0px' }
      );
      io.observe(el);
      return () => io.disconnect();
    }, [visible, result, circleId]);

    useEffect(() => {
      if (!visible || result || !circleId) return;
      let cancelled = false;
      setLoading(true);
      fetchCircleWorks(circleId).then((res) => {
        if (cancelled) return;
        setResult(res);
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [visible, result, circleId]);

    const works = result?.works || [];
    const matchedIdx = useMemo(() => {
      if (!workName || works.length === 0) return 0;
      const exact = works.findIndex((w) => w.name === workName);
      if (exact >= 0) return exact;
      const partial = works.findIndex(
        (w) => w.name.includes(workName) || workName.includes(w.name)
      );
      return partial >= 0 ? partial : 0;
    }, [workName, works]);

    const targetWork = works[matchedIdx] || works.find((w) => w.cover) || works[0];
    const targetWorkId = targetWork?.id || 0;

    useEffect(() => {
      if (!visible || !targetWorkId) return;
      const cached = getCachedWorkHeat(targetWorkId);
      if (cached !== undefined) {
        setHotCount(cached);
        return;
      }
      return requestWorkHeats([targetWorkId], (_id, hot) => setHotCount(hot));
    }, [visible, targetWorkId]);

    const coverUrl = !imgFailed && targetWork?.cover ? targetWork.cover : '';
    const displayTitle = workName || targetWork?.name || stop.shopName || stop.circleName || stop.boothCode;
    const hallShort = HALL_BY_KEY[stop.hall]?.shortLabel || stop.hall;
    const isBought = status === 'bought';
    const isSoldout = status === 'soldout';

    const handleCardClick = () => {
      if (booth && works.length > 0) {
        onOpenWorkPreview(booth, works, matchedIdx);
      } else {
        onLocateStop(stop);
      }
    };

    const saveMeta = () => {
      const pNum = priceDraft.trim() === '' ? null : Number(priceDraft.trim());
      onUpdateEntryMeta(stop.id, workName, {
        price: pNum !== null && Number.isFinite(pNum) && pNum >= 0 ? Math.round(pNum * 100) / 100 : null,
        note: noteDraft.trim().slice(0, 120),
      });
      setEditing(false);
    };

    return (
      <div
        ref={cardRef}
        className={`group flex flex-col overflow-hidden rounded-xl border bg-white transition shadow-xs hover:border-sky-400 hover:shadow-md dark:bg-slate-800/85 ${
          isBought
            ? 'border-emerald-300 opacity-75 dark:border-emerald-500/40'
            : isSoldout
            ? 'border-slate-300 opacity-60 dark:border-slate-600'
            : 'border-slate-200 dark:border-slate-700/80'
        }`}
      >
        {/* Cover Area */}
        <button
          type="button"
          onClick={handleCardClick}
          className="relative w-full aspect-[3/4] overflow-hidden bg-slate-100 text-left dark:bg-slate-900/90 focus:outline-none"
          title={works.length > 0 ? '点击直接打开大图与简介' : '点击定位该摊位并查看详情'}
        >
          {coverUrl ? (
            <img
              src={optimizeCoverThumb(coverUrl)}
              alt={displayTitle}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className={`h-full w-full object-contain p-0.5 transition-transform duration-200 group-hover:scale-[1.03] ${
                isBought ? 'grayscale-[35%]' : isSoldout ? 'grayscale' : ''
              }`}
            />
          ) : loading || (!result && circleId) ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-slate-100 text-slate-400 dark:bg-slate-900">
              <Loader2 className="h-5 w-5 animate-spin text-sky-500/70" />
              <span className="text-[10px]">加载封面…</span>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center bg-gradient-to-br from-slate-100 via-slate-50 to-slate-100 text-slate-400 dark:from-slate-800 dark:via-slate-900 dark:to-slate-800">
              {workName ? (
                <BookOpen className="h-5 w-5 text-amber-500/80" />
              ) : (
                <ImageOff className="h-5 w-5 opacity-55" />
              )}
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 line-clamp-2">
                {workName ? '已记下刊物名（点此看摊位）' : '暂无公开封面'}
              </span>
            </div>
          )}

          {/* Top-left Route Order + Booth Code */}
          <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-1 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-black text-white backdrop-blur-xs">
            <span className="text-sky-300">#{orderNumber}</span>
            <span>{stop.boothCode}</span>
          </span>

          {/* Top-right Badge */}
          <span
            className={`absolute right-1.5 top-1.5 rounded-md px-1.5 py-0.5 text-[10px] font-bold shadow-xs ${
              isBought
                ? 'bg-emerald-600 text-white'
                : isSoldout
                ? 'bg-slate-700 text-slate-100'
                : workName
                ? 'bg-amber-500 text-slate-950'
                : 'bg-sky-600/90 text-white'
            }`}
          >
            {isBought ? '已买' : isSoldout ? '已切' : workName ? '记本' : '整摊'}
          </span>

          {/* Bottom-left Heat + Bottom-right Price */}
          {typeof hotCount === 'number' && hotCount > 0 && (
            <span className="pointer-events-none absolute bottom-1.5 left-1.5 inline-flex items-center gap-0.5 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[10px] font-bold text-amber-300 backdrop-blur-xs">
              <Flame className="h-2.5 w-2.5 fill-amber-400 text-amber-400" />
              {formatHeatCount(hotCount)}
            </span>
          )}
          {typeof price === 'number' && price > 0 && (
            <span className="pointer-events-none absolute bottom-1.5 right-1.5 rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-black text-white shadow-xs">
              ¥{price}
            </span>
          )}
        </button>

        {/* Bottom Info & Field Actions */}
        <div className="p-2 space-y-1.5">
          <button type="button" onClick={handleCardClick} className="w-full text-left">
            <div
              className={`text-[11px] font-bold truncate leading-tight ${
                isSoldout
                  ? 'line-through text-slate-400 dark:text-slate-500'
                  : 'text-slate-900 dark:text-white'
              }`}
            >
              {displayTitle}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
              {hallShort} · {stop.shopName || stop.circleName || stop.ip}
            </div>
          </button>

          {note && !editing && (
            <div className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] text-amber-900 line-clamp-2 dark:bg-amber-500/15 dark:text-amber-200">
              备：{note}
            </div>
          )}

          {editing && (
            <div className="space-y-1 rounded-lg border border-sky-200 bg-sky-50/70 p-1.5 dark:border-sky-500/30 dark:bg-slate-900">
              <input
                type="number"
                inputMode="decimal"
                min="0"
                step="1"
                value={priceDraft}
                onChange={(e) => setPriceDraft(e.target.value)}
                placeholder="预估价 ¥（选填）"
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <input
                type="text"
                value={noteDraft}
                onChange={(e) => setNoteDraft(e.target.value)}
                placeholder="备注：开摊时间/暗号/自证"
                maxLength={120}
                className="w-full rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-900 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-white"
              />
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={saveMeta}
                  className="flex-1 rounded bg-sky-600 py-1 text-[10px] font-bold text-white hover:bg-sky-700"
                >
                  保存
                </button>
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="rounded border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  取消
                </button>
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-1 pt-0.5 border-t border-slate-100 dark:border-slate-700/70">
            <button
              type="button"
              onClick={() =>
                onUpdateEntryMeta(stop.id, workName, { status: isBought ? 'todo' : 'bought' })
              }
              className={`inline-flex flex-1 items-center justify-center gap-0.5 rounded-lg py-1 text-[10px] font-bold transition ${
                isBought
                  ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300'
                  : 'bg-slate-100 text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 dark:bg-slate-700/80 dark:text-slate-200'
              }`}
              title={isBought ? '取消已买标记' : '标记已买'}
            >
              {isBought ? <CheckCircle2 className="h-3 w-3" /> : <Circle className="h-3 w-3" />}
              {isBought ? '已买' : '打卡'}
            </button>

            <button
              type="button"
              onClick={() =>
                onUpdateEntryMeta(stop.id, workName, { status: isSoldout ? 'todo' : 'soldout' })
              }
              className={`inline-flex h-6 px-1.5 items-center justify-center gap-0.5 rounded-lg border text-[10px] font-bold transition ${
                isSoldout
                  ? 'border-slate-500 bg-slate-700 text-white'
                  : 'border-slate-200 bg-white text-slate-500 hover:border-amber-400 hover:text-amber-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
              title={isSoldout ? '取消已切标记' : '标记已切/售罄（不再绕回去）'}
            >
              <Ban className="h-2.5 w-2.5" />
              切了
            </button>

            <button
              type="button"
              onClick={() => setEditing((v) => !v)}
              className={`inline-flex h-6 w-6 items-center justify-center rounded-lg border transition ${
                editing || price || note
                  ? 'border-amber-300 bg-amber-50 text-amber-800 dark:border-amber-500/40 dark:bg-amber-500/20 dark:text-amber-200'
                  : 'border-slate-200 bg-white text-slate-500 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
              }`}
              title="记价格与备注（开摊时间/暗号/自证）"
              aria-label="编辑价格与备注"
            >
              <Pencil className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => onLocateStop(stop)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-sky-600 hover:bg-sky-600 hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-sky-300"
              title="在地图中定位该摊位"
              aria-label={`定位 ${stop.boothCode}`}
            >
              <MapPin className="h-3 w-3" />
            </button>

            <button
              type="button"
              onClick={() => onRemoveEntry(stop, workName)}
              className="inline-flex h-6 w-6 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-400 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 dark:border-slate-700 dark:bg-slate-900 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
              title={workName ? `移出这本刊物「${workName}」` : `移出摊位 ${stop.boothCode}`}
              aria-label={workName ? `移出 ${workName}` : `移出 ${stop.boothCode}`}
            >
              <Trash2 className="h-3 w-3" />
            </button>
          </div>
        </div>
      </div>
    );
  }
);

CartItemCard.displayName = 'CartItemCard';

interface CartPreviewModalProps {
  plannedRoute: PlannedRoute;
  boothByCode: Map<string, CompactBooth>;
  onOpenWorkPreview: (booth: CompactBooth, works: LiveWork[], index: number) => void;
  onLocateStop: (stop: RouteStop) => void;
  onUpdateEntryMeta: (stopId: string, workName: string | undefined, patch: CartMetaPatch) => void;
  onRemoveStop: (stopId: string) => void;
  onRemoveWantedWork: (stopId: string, workName: string) => void;
  onOpenRoutePanel: () => void;
  onClose: () => void;
}

export const CartPreviewModal: React.FC<CartPreviewModalProps> = ({
  plannedRoute,
  boothByCode,
  onOpenWorkPreview,
  onLocateStop,
  onUpdateEntryMeta,
  onRemoveStop,
  onRemoveWantedWork,
  onOpenRoutePanel,
  onClose,
}) => {
  const [filter, setFilter] = useState<'all' | 'todo' | 'bought' | 'soldout' | 'works'>('all');

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  const allEntries = useMemo<CartEntry[]>(() => {
    const out: CartEntry[] = [];
    plannedRoute.orderedStops.forEach((stop, idx) => {
      const booth = boothByCode.get(stop.boothCode.toUpperCase());
      const orderNumber = idx + 1;
      const stopStatus: StopStatus = stop.status || (stop.done ? 'bought' : 'todo');
      if (stop.wantedWorks && stop.wantedWorks.length > 0) {
        for (const w of stop.wantedWorks) {
          const wm = stop.workMeta?.[w];
          out.push({
            key: `${stop.id}::${w}`,
            stop,
            booth,
            workName: w,
            orderNumber,
            status: wm?.status || stopStatus,
            price: wm?.price,
            note: wm?.note || stop.note,
          });
        }
      } else {
        out.push({
          key: stop.id,
          stop,
          booth,
          orderNumber,
          status: stopStatus,
          price: stop.budgetYuan,
          note: stop.note,
        });
      }
    });
    return out;
  }, [plannedRoute.orderedStops, boothByCode]);

  const stats = useMemo(() => {
    let todoCount = 0;
    let boughtCount = 0;
    let soldoutCount = 0;
    let todoYuan = 0;
    let spentYuan = 0;
    let pricedItems = 0;
    for (const e of allEntries) {
      if (e.status === 'bought') {
        boughtCount += 1;
        if (typeof e.price === 'number') {
          spentYuan += e.price;
          pricedItems += 1;
        }
      } else if (e.status === 'soldout') {
        soldoutCount += 1;
      } else {
        todoCount += 1;
        if (typeof e.price === 'number') {
          todoYuan += e.price;
          pricedItems += 1;
        }
      }
    }
    return {
      todoCount,
      boughtCount,
      soldoutCount,
      todoYuan: Math.round(todoYuan * 100) / 100,
      spentYuan: Math.round(spentYuan * 100) / 100,
      pricedItems,
    };
  }, [allEntries]);

  const visibleEntries = useMemo(() => {
    if (filter === 'todo') return allEntries.filter((e) => e.status === 'todo');
    if (filter === 'bought') return allEntries.filter((e) => e.status === 'bought');
    if (filter === 'soldout') return allEntries.filter((e) => e.status === 'soldout');
    if (filter === 'works') return allEntries.filter((e) => Boolean(e.workName));
    return allEntries;
  }, [allEntries, filter]);

  const totalStops = plannedRoute.orderedStops.length;
  const totalBookmarkedWorks = plannedRoute.orderedStops.reduce(
    (n, s) => n + (s.wantedWorks?.length || 0),
    0
  );

  const handleRemoveEntry = (stop: RouteStop, workName?: string) => {
    if (workName) {
      onRemoveWantedWork(stop.id, workName);
    } else {
      onRemoveStop(stop.id);
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/80 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:p-4 md:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="逛摊购物车快速预览"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] sm:h-[90dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Header with pinned top-right Close button */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900 shrink-0">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700 dark:bg-amber-500/20 dark:text-amber-300">
              <ShoppingBag className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                逛摊购物车（按顺路顺序）
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {totalStops} 摊 · 待买 {stats.todoCount} · 已买 {stats.boughtCount}
                {stats.soldoutCount > 0 ? ` · 已切 ${stats.soldoutCount}` : ''}
                {stats.pricedItems > 0
                  ? ` · 待买预估 ¥${stats.todoYuan} / 已花 ¥${stats.spentYuan}`
                  : ' · 点铅笔图标可记预估价与暗号备注'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenRoutePanel();
              }}
              className="hidden sm:inline-flex h-8 items-center rounded-xl border border-sky-300 bg-sky-50 px-2.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
            >
              排线 / 导出
            </button>
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-3 sm:px-2.5 text-xs font-bold text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 active:scale-95 transition dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
              aria-label="关闭购物车预览"
            >
              <X className="h-4 w-4 stroke-[2.5]" />
              <span>关闭</span>
            </button>
          </div>
        </div>

        {/* Filter Bar + Live Budget Strip */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white/80 px-3 sm:px-4 py-2 dark:border-slate-800 dark:bg-slate-900/80 shrink-0">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            {(
              [
                { id: 'all', label: `全部 (${allEntries.length})` },
                { id: 'todo', label: `待买 (${stats.todoCount})` },
                { id: 'bought', label: `已买 (${stats.boughtCount})` },
                ...(stats.soldoutCount > 0 ? [{ id: 'soldout' as const, label: `已切 (${stats.soldoutCount})` }] : []),
                { id: 'works', label: `记下的本子 (${totalBookmarkedWorks})` },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setFilter(item.id)}
                className={`shrink-0 rounded-full px-3 py-1 text-[11px] font-bold border transition ${
                  filter === item.id
                    ? 'border-slate-900 bg-slate-900 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-slate-300 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
          {stats.pricedItems > 0 && (
            <span className="hidden md:inline-flex items-center gap-2 text-[11px] font-bold shrink-0">
              <span className="text-rose-600 dark:text-rose-300">待买 ¥{stats.todoYuan}</span>
              <span className="text-emerald-700 dark:text-emerald-300">已花 ¥{stats.spentYuan}</span>
            </span>
          )}
        </div>

        {/* Grid Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-3 sm:p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {visibleEntries.length === 0 ? (
            <div className="flex h-56 flex-col items-center justify-center gap-2 text-center">
              <ShoppingBag className="h-8 w-8 text-slate-300 dark:text-slate-600" />
              <div className="text-xs font-bold text-slate-700 dark:text-slate-200">
                {totalStops === 0
                  ? '购物车还是空的'
                  : filter === 'todo'
                  ? '所有待买目标都处理完啦！'
                  : '当前筛选下没有条目'}
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 max-w-xs">
                {totalStops === 0
                  ? '在「2×2 拼图」点右下角 + 号，或在刊物大图预览里点「加入逛摊 / 记下这本」（快捷键 B），就会自动收进这里。'
                  : '点上方「全部」查看完整购物清单。'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-2.5 sm:gap-3">
              {visibleEntries.map((entry) => (
                <CartItemCard
                  key={entry.key}
                  entry={entry}
                  onOpenWorkPreview={(booth, works, idx) => {
                    onClose();
                    onOpenWorkPreview(booth, works, idx);
                  }}
                  onLocateStop={(stop) => {
                    onClose();
                    onLocateStop(stop);
                  }}
                  onUpdateEntryMeta={onUpdateEntryMeta}
                  onRemoveEntry={handleRemoveEntry}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
