import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  BookmarkCheck,
  BookmarkPlus,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  Flame,
  Loader2,
  Maximize2,
  Minimize2,
  SkipBack,
  SkipForward,
  Tag,
  User,
  X,
} from 'lucide-react';
import type { LiveWork, WorkDetail } from '../types';
import { setCachedWorkHeat } from '../lib/workHeatCache';
import {
  optimizeCoverThumb,
  optimizeLightboxImage,
  optimizePreviewImage,
} from '../lib/imageUrl';

interface WorkDetailModalProps {
  /** Current work to preview (null when switching to a booth that is loading or has 0 works) */
  work: LiveWork | null;
  /** Optional list of works in the current booth/batch for rapid prev/next switching */
  worksList?: LiveWork[];
  currentWorkIndex?: number;
  onSelectWorkIndex?: (index: number) => void;
  /** Optional booth-level navigation so finishing one booth jumps straight to the next booth */
  boothLabel?: string;
  boothPositionLabel?: string;
  boothLoading?: boolean;
  hasPrevBooth?: boolean;
  hasNextBooth?: boolean;
  onPrevBooth?: () => void;
  onNextBooth?: () => void;
  /** Add current booth (and bookmark current work name) directly to route from preview */
  inRoute?: boolean;
  wantedWorks?: string[];
  onBookmarkToRoute?: (workName?: string) => void;
  onClose: () => void;
}

const detailCache = new Map<number, WorkDetail>();

const SELL_STATUS_LABEL: Record<number, { text: string; cls: string }> = {
  0: { text: '未定/预告', cls: 'bg-slate-100 text-slate-700 dark:bg-slate-700 dark:text-slate-200' },
  1: { text: '通贩中', cls: 'bg-sky-100 text-sky-800 dark:bg-sky-500/20 dark:text-sky-300' },
  2: { text: '完售/切了', cls: 'bg-rose-100 text-rose-700 dark:bg-rose-500/20 dark:text-rose-300' },
  3: { text: '场贩/参展', cls: 'bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300' },
  4: { text: '预售中', cls: 'bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300' },
  5: { text: '无料/展示', cls: 'bg-violet-100 text-violet-800 dark:bg-violet-500/20 dark:text-violet-300' },
};

function mergeWorkFallback(detail: WorkDetail, fallback: LiveWork | null): WorkDetail {
  if (!fallback) return detail;
  const images = [...(detail.images || [])];
  if (fallback.cover && !images.includes(fallback.cover)) {
    images.unshift(fallback.cover);
  }
  if (Array.isArray(fallback.samplePics)) {
    for (const u of fallback.samplePics) {
      if (u && !images.includes(u)) images.push(u);
    }
  }
  const extras =
    detail.extras && detail.extras.length > 0
      ? detail.extras
      : Array.isArray(fallback.extras)
        ? fallback.extras.filter((ex) => ex?.name && ex?.value)
        : [];
  return {
    ...detail,
    cover: detail.cover || fallback.cover || '',
    images,
    extras,
  };
}

function parseRawDetail(r: any, fallback: LiveWork): WorkDetail {
  const cover = String(r?.webCoverPicUrl || r?.coverPicUrl || fallback.cover || '').trim();
  const images: string[] = [];
  if (cover) images.push(cover);
  if (Array.isArray(r?.samplePicList)) {
    for (const pic of r.samplePicList) {
      const u = String(pic?.orgUrl || pic?.url || '').trim();
      if (u && !images.includes(u)) images.push(u);
    }
  }
  if (Array.isArray(fallback.samplePics)) {
    for (const u of fallback.samplePics) {
      if (u && !images.includes(u)) images.push(u);
    }
  }
  const extras: Array<{ name: string; value: string }> = [];
  if (Array.isArray(r?.doujinshiExtraList)) {
    for (const ex of r.doujinshiExtraList) {
      const name = String(ex?.extraName || '').trim();
      const value = String(ex?.extraContent || '').trim();
      if (name && value) extras.push({ name, value });
    }
  }
  if (extras.length === 0 && Array.isArray(fallback.extras)) {
    for (const ex of fallback.extras) {
      if (ex?.name && ex?.value) extras.push(ex);
    }
  }
  const authors: string[] = [];
  for (const list of [r?.authorList, r?.otherAuthorList]) {
    if (Array.isArray(list)) {
      for (const a of list) {
        const n = String(a?.nickname || a?.name || '').trim();
        if (n && !authors.includes(n)) authors.push(n);
      }
    }
  }
  return {
    id: Number(r?.doujinshiId || fallback.id),
    name: String(r?.name || fallback.name).trim(),
    type: String(r?.type || fallback.type).trim(),
    theme: String(r?.themeAlias || fallback.theme).trim(),
    intro: String(r?.intro || fallback.intro).trim(),
    tags:
      typeof r?.tag === 'string' && r.tag
        ? r.tag.split('|').map((t: string) => t.trim()).filter(Boolean)
        : fallback.tags,
    cover,
    images,
    extras,
    authors: authors.length > 0 ? authors : fallback.authors,
    hotCount: Number(r?.doujinshiHotCount || 0),
    sellStatus: r?.sellStatus ?? fallback.saleStatus ?? null,
    cppUrl: fallback.cppUrl || `https://www.allcpp.cn/d/${fallback.id}.do`,
  };
}

export const WorkDetailModal: React.FC<WorkDetailModalProps> = ({
  work,
  worksList = [],
  currentWorkIndex = 0,
  onSelectWorkIndex,
  boothLabel,
  boothPositionLabel,
  boothLoading = false,
  hasPrevBooth = false,
  hasNextBooth = false,
  onPrevBooth,
  onNextBooth,
  inRoute = false,
  wantedWorks = [],
  onBookmarkToRoute,
  onClose,
}) => {
  const [detail, setDetail] = useState<WorkDetail | null>(() => (work ? detailCache.get(work.id) || null : null));
  const [loading, setLoading] = useState(Boolean(work && !detailCache.has(work.id) && work.id > 0));
  const [imgIdx, setImgIdx] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxScale, setLightboxScale] = useState<'fit' | 'width' | 'zoom'>('fit');
  const [isTallPoster, setIsTallPoster] = useState(false);
  const touchSwipeRef = useRef<{ x: number; y: number; t: number; swiped: boolean }>({
    x: 0,
    y: 0,
    t: 0,
    swiped: false,
  });

  const hasMultipleWorks = worksList.length > 1 && Boolean(onSelectWorkIndex);
  const hasPrevWork = hasMultipleWorks && currentWorkIndex > 0;
  const hasNextWork = hasMultipleWorks && currentWorkIndex < worksList.length - 1;

  useEffect(() => {
    setImgIdx(0);
    setLightboxOpen(false);
    setLightboxScale('fit');
    setIsTallPoster(false);
    if (!work) {
      setDetail(null);
      setLoading(false);
      return;
    }
    if (!work.id || detailCache.has(work.id)) {
      const cached = detailCache.get(work.id) || null;
      setDetail(cached ? mergeWorkFallback(cached, work) : null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setDetail(null);
    setLoading(true);
    fetch(`/api/work-detail?id=${encodeURIComponent(String(work.id))}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.detail) {
          const merged = mergeWorkFallback(data.detail, work);
          detailCache.set(work.id, merged);
          if (typeof merged.hotCount === 'number') {
            setCachedWorkHeat(work.id, merged.hotCount);
          }
          setDetail(merged);
        } else if (data?.result) {
          const parsed = mergeWorkFallback(parseRawDetail(data.result, work), work);
          detailCache.set(work.id, parsed);
          if (typeof parsed.hotCount === 'number') {
            setCachedWorkHeat(work.id, parsed.hotCount);
          }
          setDetail(parsed);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [work]);

  const images = useMemo(() => {
    const out: string[] = [];
    const pushUnique = (u?: string) => {
      if (u && !out.includes(u)) out.push(u);
    };
    if (detail?.images?.length) {
      detail.images.forEach(pushUnique);
    } else if (work?.cover) {
      pushUnique(work.cover);
    }
    if (work?.samplePics?.length) {
      work.samplePics.forEach(pushUnique);
    }
    return out;
  }, [detail?.images, work?.cover, work?.samplePics]);
  const activeImg = images[imgIdx] || images[0] || '';
  const workTitle = detail?.name || work?.name || '';
  const isWorkSaved = Boolean(inRoute && workTitle && wantedWorks.includes(workTitle));
  const intro = detail?.intro || work?.intro || '';
  const authors = detail?.authors?.length ? detail.authors : work?.authors || [];
  const tags = detail?.tags?.length ? detail.tags : work?.tags || [];
  const extras = detail?.extras?.length ? detail.extras : work?.extras || [];
  const sellStatus = detail?.sellStatus ?? work?.saleStatus ?? null;
  const statusBadge = sellStatus !== null && sellStatus !== undefined ? SELL_STATUS_LABEL[sellStatus] : null;

  const goPrevWork = () => {
    if (hasPrevWork && onSelectWorkIndex) {
      onSelectWorkIndex(currentWorkIndex - 1);
    } else if (hasPrevBooth && onPrevBooth) {
      onPrevBooth();
    }
  };

  const goNextWork = () => {
    if (hasNextWork && onSelectWorkIndex) {
      onSelectWorkIndex(currentWorkIndex + 1);
    } else if (hasNextBooth && onNextBooth) {
      onNextBooth();
    }
  };

  // Full power-user keyboard navigation inside lightbox:
  // Left/Right (A/D): switch sample pages; at edge, auto-advance to prev/next work (or next booth!)
  // Up/Down (W/S/K/J): switch prev/next work in current booth (at edge, jumps to prev/next booth!)
  // [ / ] (P / N): jump directly to prev/next booth
  // Enter / Z: toggle 100% original size zoom
  // Esc: exit zoom or close modal
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      const k = e.key;

      if (k === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        if (lightboxOpen) {
          setLightboxOpen(false);
          setLightboxScale('fit');
        } else {
          onClose();
        }
        return;
      }

      if (k === 'Enter' || k === 'z' || k === 'Z') {
        if (activeImg) {
          e.preventDefault();
          e.stopPropagation();
          if (!lightboxOpen) {
            setLightboxOpen(true);
            setLightboxScale(isTallPoster ? 'width' : 'fit');
          } else {
            setLightboxScale((s) => (s === 'fit' ? 'width' : s === 'width' ? 'zoom' : 'fit'));
          }
        }
        return;
      }

      if ((k === 'b' || k === 'B') && onBookmarkToRoute) {
        e.preventDefault();
        e.stopPropagation();
        onBookmarkToRoute(workTitle || undefined);
        return;
      }

      if (k === '[' || k === 'p' || k === 'P') {
        if (hasPrevBooth && onPrevBooth) {
          e.preventDefault();
          e.stopPropagation();
          onPrevBooth();
        }
        return;
      }

      if (k === ']' || k === 'n' || k === 'N') {
        if (hasNextBooth && onNextBooth) {
          e.preventDefault();
          e.stopPropagation();
          onNextBooth();
        }
        return;
      }

      if (k === 'ArrowUp' || k === 'w' || k === 'W' || k === 'k' || k === 'K') {
        e.preventDefault();
        e.stopPropagation();
        goPrevWork();
        return;
      }

      if (k === 'ArrowDown' || k === 's' || k === 'S' || k === 'j' || k === 'J' || k === ' ') {
        e.preventDefault();
        e.stopPropagation();
        goNextWork();
        return;
      }

      if (k === 'ArrowLeft' || k === 'a' || k === 'A') {
        e.preventDefault();
        e.stopPropagation();
        if (images.length > 1 && imgIdx > 0) {
          setImgIdx((i) => i - 1);
          setLightboxScale('fit');
        } else if (!lightboxOpen) {
          goPrevWork();
        }
        return;
      }

      if (k === 'ArrowRight' || k === 'd' || k === 'D') {
        e.preventDefault();
        e.stopPropagation();
        if (images.length > 1 && imgIdx < images.length - 1) {
          setImgIdx((i) => i + 1);
          setLightboxScale('fit');
        } else if (!lightboxOpen) {
          goNextWork();
        }
      }
    };

    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  });

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:p-4 md:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`刊物预览：${work?.name || boothLabel || '刊物'}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] sm:h-[90dvh] md:h-[88dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Top bar: Single clean row on mobile with pinned top-right Close button; full toolbar on sm+ */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 sm:px-4 py-2 sm:py-2.5 dark:border-slate-800 shrink-0">
          <div className="min-w-0 flex-1 flex items-center gap-1.5 sm:gap-2">
            {boothLabel && (
              <span className="shrink-0 rounded-md bg-rose-100 px-1.5 sm:px-2 py-0.5 text-[11px] sm:text-xs font-black text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                {boothLabel}
              </span>
            )}
            {boothPositionLabel && (
              <span className="hidden md:inline-block shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-semibold text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                {boothPositionLabel}
              </span>
            )}
            <h2 className="min-w-0 flex-1 text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
              {boothLoading ? '正在加载下一摊刊物…' : detail?.name || work?.name || '该摊位暂无公开刊物'}
            </h2>
            {worksList.length > 1 && (
              <span className="sm:hidden shrink-0 rounded-md bg-slate-100 px-1.5 py-0.5 text-[11px] font-mono font-bold text-sky-700 dark:bg-slate-800 dark:text-sky-300">
                {currentWorkIndex + 1}/{worksList.length}
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Desktop/Tablet toolbar (on mobile these controls live in the dedicated 44px bottom thumb bar) */}
            <div className="hidden sm:flex items-center gap-1.5 flex-wrap">
              {/* Direct Add-to-Route / Bookmark Work Button right inside preview! */}
              {onBookmarkToRoute && (
                <button
                  type="button"
                  onClick={() => onBookmarkToRoute(workTitle || undefined)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold transition border ${
                    isWorkSaved || (inRoute && !workTitle)
                      ? 'border-emerald-400 bg-emerald-100 text-emerald-800 hover:bg-emerald-200 dark:border-emerald-500/50 dark:bg-emerald-500/20 dark:text-emerald-200'
                      : inRoute
                      ? 'border-sky-400 bg-sky-100 text-sky-800 hover:bg-sky-200 dark:border-sky-500/50 dark:bg-sky-500/20 dark:text-sky-200'
                      : 'border-sky-600 bg-sky-600 text-white hover:bg-sky-700 dark:border-sky-500 dark:bg-sky-500 dark:text-slate-950'
                  }`}
                  title="加入逛展路线并记下本刊物 (快捷键 B)"
                >
                  {isWorkSaved || (inRoute && !workTitle) ? (
                    <>
                      <BookmarkCheck className="h-3.5 w-3.5" />
                      已加逛摊
                    </>
                  ) : inRoute ? (
                    <>
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      记下这本
                    </>
                  ) : (
                    <>
                      <BookmarkPlus className="h-3.5 w-3.5" />
                      加入逛摊
                    </>
                  )}
                </button>
              )}

              {/* Rapid Work Prev / Next */}
              {worksList.length > 0 && onSelectWorkIndex && (
                <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden dark:border-slate-700 dark:bg-slate-800">
                  <button
                    type="button"
                    disabled={!hasPrevWork}
                    onClick={() => onSelectWorkIndex(currentWorkIndex - 1)}
                    className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-sky-100 hover:text-sky-800 disabled:opacity-35 dark:text-slate-200 dark:hover:bg-slate-700"
                    title="上一件刊物 (↑)"
                  >
                    <ChevronUp className="h-3.5 w-3.5" />
                    上刊
                  </button>
                  <span className="border-x border-slate-200 px-2 py-1 text-[11px] font-mono font-bold text-sky-700 dark:border-slate-700 dark:text-sky-300">
                    {currentWorkIndex + 1}/{worksList.length}
                  </span>
                  <button
                    type="button"
                    disabled={!hasNextWork}
                    onClick={() => onSelectWorkIndex(currentWorkIndex + 1)}
                    className="inline-flex items-center gap-0.5 px-2 py-1 text-[11px] font-bold text-slate-700 hover:bg-sky-100 hover:text-sky-800 disabled:opacity-35 dark:text-slate-200 dark:hover:bg-slate-700"
                    title="下一件刊物 (↓)"
                  >
                    下刊
                    <ChevronDown className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {/* Rapid Booth Prev / Next */}
              {(onPrevBooth || onNextBooth) && (
                <div className="inline-flex items-center rounded-lg border border-emerald-300 bg-emerald-50 overflow-hidden dark:border-emerald-500/40 dark:bg-emerald-950/40">
                  <button
                    type="button"
                    disabled={!hasPrevBooth}
                    onClick={onPrevBooth}
                    className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-35 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                    title="跳到上一个摊位 ( [ )"
                  >
                    <SkipBack className="h-3.5 w-3.5" />
                    上一摊
                  </button>
                  <button
                    type="button"
                    disabled={!hasNextBooth}
                    onClick={onNextBooth}
                    className="inline-flex items-center gap-1 border-l border-emerald-300 px-2 py-1 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 disabled:opacity-35 dark:border-emerald-500/40 dark:text-emerald-300 dark:hover:bg-emerald-900/50"
                    title="跳到下一个摊位 ( ] )"
                  >
                    下一摊
                    <SkipForward className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              {work?.cppUrl && (
                <a
                  href={work.cppUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1 text-[11px] font-semibold text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                >
                  CPP原站
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            {/* Always-pinned, high-contrast top-right Close button (large thumb target on mobile) */}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-3 sm:px-2.5 text-xs font-bold text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 active:scale-95 transition dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
              aria-label="关闭刊物预览"
            >
              <X className="h-4 w-4 stroke-[2.5]" />
              <span>关闭</span>
            </button>
          </div>
        </div>

        {/* Main Split Body */}
        {boothLoading ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-3 bg-slate-50 dark:bg-slate-950 text-slate-600 dark:text-slate-300">
            <Loader2 className="h-8 w-8 animate-spin text-sky-500" />
            <div className="text-sm font-semibold">正在拉取 {boothLabel || '该摊位'} 的刊物列表…</div>
          </div>
        ) : !work ? (
          <div className="flex flex-1 flex-col items-center justify-center gap-4 bg-slate-50 dark:bg-slate-950 p-6 text-center">
            <div className="text-base font-bold text-slate-800 dark:text-slate-100">
              {boothLabel || '该摊位'} 在 CPP 暂未公开登记刊物
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md">
              可能是企业展台、纯现场摊宣或寄售摊。按 <kbd className="rounded bg-slate-200 px-1.5 py-0.5 font-mono text-slate-800 dark:bg-slate-700 dark:text-slate-100">]</kbd> 或点击下方按钮直接跳到下一摊继续看！
            </p>
            <div className="flex items-center gap-2">
              {hasPrevBooth && onPrevBooth && (
                <button
                  type="button"
                  onClick={onPrevBooth}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-bold text-slate-700 hover:border-sky-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <SkipBack className="h-4 w-4" />
                  上一摊
                </button>
              )}
              {hasNextBooth && onNextBooth && (
                <button
                  type="button"
                  onClick={onNextBooth}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-sky-600 px-4 py-2 text-xs font-bold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                >
                  继续看下一摊
                  <SkipForward className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-1 min-h-0 flex-col md:flex-row overflow-y-auto md:overflow-hidden">
            {/* Left: High-res Image Gallery (click opens dedicated fullscreen Lightbox overlay) */}
            <div className="relative flex flex-col md:flex-1 bg-slate-100 dark:bg-slate-950 md:min-h-0">
              <div
                className="relative flex-1 flex items-center justify-center overflow-hidden p-3 min-h-[240px] cursor-zoom-in"
                onClick={() => {
                  if (touchSwipeRef.current.swiped) {
                    touchSwipeRef.current.swiped = false;
                    return;
                  }
                  if (activeImg) {
                    setLightboxOpen(true);
                    setLightboxScale(isTallPoster ? 'width' : 'fit');
                  }
                }}
                onTouchStart={(e) => {
                  if (e.touches.length !== 1) return;
                  touchSwipeRef.current.x = e.touches[0].clientX;
                  touchSwipeRef.current.y = e.touches[0].clientY;
                  touchSwipeRef.current.t = Date.now();
                  touchSwipeRef.current.swiped = false;
                }}
                onTouchEnd={(e) => {
                  if (e.changedTouches.length !== 1) return;
                  const dx = e.changedTouches[0].clientX - touchSwipeRef.current.x;
                  const dy = e.changedTouches[0].clientY - touchSwipeRef.current.y;
                  const dt = Date.now() - touchSwipeRef.current.t;

                  // Horizontal swipe on mobile/iPad: swipe left -> next image/work/booth; swipe right -> prev
                  if (dt < 550 && Math.abs(dx) >= 48 && Math.abs(dx) > Math.abs(dy) * 1.25) {
                    touchSwipeRef.current.swiped = true;
                    if (dx < 0) {
                      if (images.length > 1 && imgIdx < images.length - 1) {
                        setImgIdx((i) => i + 1);
                      } else {
                        goNextWork();
                      }
                    } else {
                      if (images.length > 1 && imgIdx > 0) {
                        setImgIdx((i) => i - 1);
                      } else {
                        goPrevWork();
                      }
                    }
                  }
                }}
              >
                {activeImg ? (
                  <img
                    src={optimizePreviewImage(activeImg)}
                    alt={`${work.name} 预览图 ${imgIdx + 1}`}
                    onLoad={(e) => {
                      const img = e.currentTarget;
                      const tall = img.naturalWidth > 0 && img.naturalHeight / img.naturalWidth > 2.2;
                      setIsTallPoster(tall);
                    }}
                    className="max-h-[46dvh] md:max-h-[70dvh] max-w-full object-contain rounded-lg shadow-md"
                  />
                ) : (
                  <div className="text-xs text-slate-400">暂无公开封面或试阅大图</div>
                )}

                {/* Prev / Next Image or Work Arrows */}
                {(images.length > 1 || hasPrevWork || hasNextWork || hasPrevBooth || hasNextBooth) && (
                  <>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (images.length > 1 && imgIdx > 0) {
                          setImgIdx((i) => i - 1);
                        } else {
                          goPrevWork();
                        }
                      }}
                      disabled={!(images.length > 1 && imgIdx > 0) && !hasPrevWork && !hasPrevBooth}
                      className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-slate-900/75 text-white shadow hover:bg-slate-900 disabled:opacity-25"
                      title={imgIdx > 0 ? '上一张试阅图 (←)' : hasPrevWork ? '上一件刊物 (←)' : '上一个摊位 (←)'}
                      aria-label="上一张或上一件"
                    >
                      <ChevronLeft className="h-5 w-5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (images.length > 1 && imgIdx < images.length - 1) {
                          setImgIdx((i) => i + 1);
                        } else {
                          goNextWork();
                        }
                      }}
                      disabled={!(images.length > 1 && imgIdx < images.length - 1) && !hasNextWork && !hasNextBooth}
                      className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 sm:h-11 sm:w-11 items-center justify-center rounded-full bg-slate-900/75 text-white shadow hover:bg-slate-900 disabled:opacity-25"
                      title={
                        imgIdx < images.length - 1
                          ? '下一张试阅图 (→)'
                          : hasNextWork
                          ? '下一件刊物 (→)'
                          : '下一个摊位 (→)'
                      }
                      aria-label="下一张或下一件"
                    >
                      <ChevronRight className="h-5 w-5" />
                    </button>
                  </>
                )}

                {/* Top-right Fullscreen Lightbox trigger & counter pill */}
                {activeImg && (
                  <div className="absolute right-3 top-3 flex items-center gap-1.5">
                    {images.length > 1 && (
                      <span className="rounded-full bg-slate-900/75 px-2.5 py-1 text-[11px] font-bold text-white">
                        图 {imgIdx + 1}/{images.length}
                      </span>
                    )}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setLightboxOpen(true);
                        setLightboxScale(isTallPoster ? 'width' : 'fit');
                      }}
                      className="inline-flex items-center gap-1 rounded-full bg-slate-900/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-600 transition shadow"
                      title="弹出独立全屏大图浮层（长图自动适宽顺滑滚动，快捷键 Enter）"
                    >
                      <Maximize2 className="h-3.5 w-3.5" />
                      {isTallPoster ? '长图阅读' : '全屏大图'}
                    </button>
                  </div>
                )}
              </div>

              {/* Thumbnail Strip (object-contain so tall covers & long posters are NEVER cropped top/bottom) */}
              {images.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-200 bg-white/95 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-900/95 shrink-0">
                  {images.map((u, idx) => (
                    <button
                      key={u}
                      type="button"
                      onClick={() => setImgIdx(idx)}
                      className={`relative h-16 w-16 shrink-0 overflow-hidden rounded-lg border-2 bg-slate-100 dark:bg-slate-800 p-0.5 transition ${
                        idx === imgIdx
                          ? 'border-sky-500 ring-2 ring-sky-400/40 opacity-100'
                          : 'border-slate-200 dark:border-slate-700 opacity-70 hover:opacity-100'
                      }`}
                    >
                      <img src={optimizeCoverThumb(u)} alt={`缩略图 ${idx + 1}`} loading="lazy" className="h-full w-full object-contain" />
                      <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-900/80 px-1 text-[9px] font-bold text-white">
                        {idx === 0 ? '封' : idx}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {/* Right: Complete Info & Intro + Quick Work Queue */}
            <div className="w-full md:w-[370px] shrink-0 border-t md:border-t-0 md:border-l border-slate-200 bg-white p-4 space-y-3 md:overflow-y-auto dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-center gap-1.5">
                {(detail?.type || work.type) && (
                  <span className="rounded-md bg-indigo-100 px-2 py-0.5 text-xs font-bold text-indigo-800 dark:bg-indigo-500/20 dark:text-indigo-300">
                    {detail?.type || work.type}
                  </span>
                )}
                {(detail?.theme || work.theme) && (
                  <span className="rounded-md bg-emerald-100 px-2 py-0.5 text-xs font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                    原作：{detail?.theme || work.theme}
                  </span>
                )}
                {statusBadge && (
                  <span className={`rounded-md px-2 py-0.5 text-xs font-semibold ${statusBadge.cls}`}>
                    {statusBadge.text}
                  </span>
                )}
                {detail && detail.hotCount > 0 && (
                  <span className="inline-flex items-center gap-0.5 rounded-md bg-orange-100 px-2 py-0.5 text-xs font-bold text-orange-800 dark:bg-orange-500/20 dark:text-orange-300">
                    <Flame className="h-3 w-3" />
                    热度 {detail.hotCount}
                  </span>
                )}
              </div>

              {loading && (
                <div className="flex items-center gap-2 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-700 dark:bg-sky-950/40 dark:text-sky-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  正在加载高清试阅图与规格（尺寸/页数/价格）…
                </div>
              )}

              {extras.length > 0 && (
                <div className="grid grid-cols-2 gap-1.5 rounded-xl border border-slate-200 bg-slate-50 p-2.5 text-xs dark:border-slate-800 dark:bg-slate-800/60">
                  {extras.map((ex, i) => (
                    <div key={`${ex.name}-${i}`} className="min-w-0">
                      <div className="text-[10px] text-slate-500 dark:text-slate-400">{ex.name}</div>
                      <div className="font-bold text-slate-900 dark:text-white break-words">
                        {ex.name === '价格' && ex.value === '0' ? '免费 / 无料' : ex.value}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {authors.length > 0 && (
                <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                  <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                  <span className="font-semibold">作者/参与：</span>
                  <span className="truncate">{authors.join('、')}</span>
                </div>
              )}

              {work?.worksId ? (
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href={`https://cp.allcpp.cn/comic/${work.worksId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1 text-[11px] font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
                  >
                    去 ALLCPP 看原漫连载页
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ) : null}

              <div className="space-y-1">
                <div className="text-xs font-bold text-slate-900 dark:text-slate-100">刊物 / 制品介绍</div>
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200">
                  {intro || '摊主未在 CPP 填写文字简介，可按 Enter 放大查看原图。'}
                </div>
              </div>

              {tags.length > 0 && (
                <div className="space-y-1">
                  <div className="flex items-center gap-1 text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                    <Tag className="h-3 w-3" />
                    标签
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {tags.map((t) => (
                      <span
                        key={t}
                        className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] text-slate-700 dark:bg-slate-800 dark:text-slate-300"
                      >
                        #{t}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {/* Quick clickable work list inside modal so you can jump to any item in this booth */}
              {worksList.length > 1 && onSelectWorkIndex && (
                <div className="space-y-1.5 pt-1 border-t border-slate-200 dark:border-slate-800">
                  <div className="text-[11px] font-bold text-slate-600 dark:text-slate-300">
                    本摊全部刊物速跳（{currentWorkIndex + 1}/{worksList.length}）：
                  </div>
                  <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto">
                    {worksList.map((item, idx) => (
                      <button
                        key={item.id || idx}
                        type="button"
                        onClick={() => onSelectWorkIndex(idx)}
                        className={`rounded-md px-2 py-1 text-[10px] font-semibold truncate max-w-[165px] border transition ${
                          idx === currentWorkIndex
                            ? 'border-sky-600 bg-sky-600 text-white dark:border-sky-400 dark:bg-sky-500 dark:text-slate-950'
                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        }`}
                        title={item.name}
                      >
                        {idx + 1}. {item.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Mobile Bottom Thumb Action Bar (big 44px touch targets + Add to Route) */}
        <div className="flex sm:hidden items-center justify-between gap-1.5 border-t border-slate-200 bg-white px-2.5 py-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] dark:border-slate-800 dark:bg-slate-900 shrink-0">
          <button
            type="button"
            disabled={!hasPrevBooth}
            onClick={onPrevBooth}
            className="flex h-10 px-2.5 items-center justify-center gap-0.5 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-800 disabled:opacity-30 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            <SkipBack className="h-3.5 w-3.5" />
            上摊
          </button>
          <button
            type="button"
            disabled={!hasPrevWork}
            onClick={() => onSelectWorkIndex && onSelectWorkIndex(currentWorkIndex - 1)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="上一件刊物"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          {onBookmarkToRoute && (
            <button
              type="button"
              onClick={() => onBookmarkToRoute(workTitle || undefined)}
              className={`flex h-10 flex-1 items-center justify-center gap-1 rounded-xl text-xs font-bold ${
                isWorkSaved || (inRoute && !workTitle)
                  ? 'bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'bg-sky-600 text-white dark:bg-sky-500 dark:text-slate-950'
              }`}
            >
              {isWorkSaved || (inRoute && !workTitle) ? (
                <>
                  <BookmarkCheck className="h-3.5 w-3.5" />
                  已加逛摊
                </>
              ) : inRoute ? (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  记下这本
                </>
              ) : (
                <>
                  <BookmarkPlus className="h-3.5 w-3.5" />
                  加入逛摊
                </>
              )}
            </button>
          )}
          <button
            type="button"
            disabled={!hasNextWork}
            onClick={() => onSelectWorkIndex && onSelectWorkIndex(currentWorkIndex + 1)}
            className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-slate-50 text-slate-800 disabled:opacity-30 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            aria-label="下一件刊物"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
          <button
            type="button"
            disabled={!hasNextBooth}
            onClick={onNextBooth}
            className="flex h-10 px-2.5 items-center justify-center gap-0.5 rounded-xl border border-emerald-300 bg-emerald-50 text-xs font-bold text-emerald-800 disabled:opacity-30 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-300"
          >
            下摊
            <SkipForward className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* Desktop Bottom Shortcut Hint Bar */}
        <div className="hidden sm:flex items-center justify-between gap-2 border-t border-slate-200 bg-slate-50 px-4 py-1.5 text-[11px] text-slate-500 dark:border-slate-800 dark:bg-slate-900/95 dark:text-slate-400 shrink-0">
          <div className="flex flex-wrap items-center gap-3">
            <span><kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-800 dark:bg-slate-700 dark:text-slate-100">B</kbd> 加入逛摊/记本</span>
            <span><kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-800 dark:bg-slate-700 dark:text-slate-100">←/→</kbd> 试阅图</span>
            <span><kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-800 dark:bg-slate-700 dark:text-slate-100">↑/↓</kbd> 切刊物</span>
            <span><kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-800 dark:bg-slate-700 dark:text-slate-100">[ / ]</kbd> 跳上/下摊位</span>
            <span><kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-800 dark:bg-slate-700 dark:text-slate-100">Enter</kbd> 原图放大</span>
            <span><kbd className="rounded bg-slate-200 px-1 py-0.5 font-mono text-[10px] text-slate-800 dark:bg-slate-700 dark:text-slate-100">Esc</kbd> 关闭</span>
          </div>
          {hasNextBooth && onNextBooth && (
            <button
              type="button"
              onClick={onNextBooth}
              className="text-emerald-700 font-bold hover:underline dark:text-emerald-300 shrink-0"
            >
              看完这摊 → 下一摊 ]
            </button>
          )}
        </div>
      </div>

      {/* Dedicated Unobstructed Fullscreen Image Lightbox Overlay (z-[120]) */}
      {lightboxOpen && activeImg && (
        <div
          className="fixed inset-0 z-[120] flex flex-col bg-black/95 text-white overscroll-none"
          role="dialog"
          aria-modal="true"
          aria-label="全屏原图浮层"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setLightboxOpen(false);
              setLightboxScale('fit');
            }
          }}
        >
          {/* Floating Pinned Top Control Bar (never scrolls away, safe-area aware) */}
          <div className="flex items-center justify-between gap-2 border-b border-white/15 bg-black/85 px-3 sm:px-5 pb-2.5 pt-[max(0.65rem,env(safe-area-inset-top))] backdrop-blur shrink-0">
            <div className="min-w-0 flex-1 flex items-center gap-2">
              {images.length > 1 && (
                <span className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-xs font-bold">
                  {imgIdx + 1} / {images.length}
                </span>
              )}
              <span className="text-xs sm:text-sm font-bold text-white/90 truncate">
                {workTitle || '原图预览'}
              </span>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              <div className="inline-flex rounded-xl border border-white/25 bg-white/10 overflow-hidden text-[11px] font-bold">
                {(
                  [
                    { id: 'fit', label: '适屏' },
                    { id: 'width', label: '适宽长图' },
                    { id: 'zoom', label: '放大' },
                  ] as const
                ).map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setLightboxScale(m.id)}
                    className={`h-9 sm:h-8 px-2.5 transition ${
                      lightboxScale === m.id
                        ? 'bg-sky-500 text-slate-950'
                        : 'text-white/90 hover:bg-white/15'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <a
                href={activeImg}
                target="_blank"
                rel="noreferrer"
                className="hidden sm:inline-flex h-8 items-center gap-1 rounded-xl border border-white/20 bg-white/10 px-2.5 text-[11px] font-semibold text-white/85 hover:bg-white/20"
                title="在新标签页打开未压缩原始文件"
              >
                原文件
                <ExternalLink className="h-3 w-3" />
              </a>

              <button
                type="button"
                onClick={() => {
                  setLightboxOpen(false);
                  setLightboxScale('fit');
                }}
                className="inline-flex h-9 sm:h-8 items-center gap-1 rounded-xl border border-white/25 bg-white/15 px-3 text-xs font-bold text-white hover:bg-rose-600 hover:border-rose-500 active:scale-95 transition"
                aria-label="关闭全屏原图"
              >
                <X className="h-4 w-4 stroke-[2.5]" />
                关闭
              </button>
            </div>
          </div>

          {/* Full-Viewport Scrollable Canvas (overscroll-contain blocks mobile pull-to-refresh) */}
          <div
            className="relative flex-1 min-h-0 overflow-auto overscroll-contain touch-pan-x touch-pan-y"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setLightboxOpen(false);
                setLightboxScale('fit');
              }
            }}
          >
            <div
              className={
                lightboxScale === 'zoom'
                  ? 'inline-flex min-w-full min-h-full items-start justify-start p-3'
                  : lightboxScale === 'width'
                  ? 'flex min-h-full w-full items-start justify-center p-2 sm:p-4'
                  : 'flex h-full w-full items-center justify-center p-3 sm:p-5'
              }
              onClick={(e) => {
                if (e.target === e.currentTarget) {
                  setLightboxOpen(false);
                  setLightboxScale('fit');
                }
              }}
            >
              <img
                src={optimizeLightboxImage(activeImg)}
                alt={`${workTitle} 高清大图 ${imgIdx + 1}`}
                onLoad={(e) => {
                  const img = e.currentTarget;
                  if (img.naturalWidth > 0 && img.naturalHeight / img.naturalWidth > 2.2) {
                    setIsTallPoster(true);
                    setLightboxScale((cur) => (cur === 'fit' ? 'width' : cur));
                  }
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  setLightboxScale((s) => (s === 'fit' ? 'width' : s === 'width' ? 'zoom' : 'fit'));
                }}
                className={
                  lightboxScale === 'zoom'
                    ? 'max-w-none w-[175vw] sm:w-[1080px] h-auto cursor-zoom-out rounded shadow-2xl mx-auto'
                    : lightboxScale === 'width'
                    ? 'w-full max-w-[960px] h-auto cursor-zoom-in rounded shadow-2xl'
                    : 'max-w-[96vw] max-h-[82dvh] object-contain cursor-zoom-in rounded shadow-2xl'
                }
              />
            </div>

            {/* Floating Left / Right arrows inside Lightbox */}
            {images.length > 1 && (
              <>
                <button
                  type="button"
                  disabled={imgIdx <= 0}
                  onClick={(e) => {
                    e.stopPropagation();
                    setImgIdx((i) => Math.max(0, i - 1));
                    setLightboxScale('fit');
                    setIsTallPoster(false);
                  }}
                  className="fixed left-3 top-1/2 -translate-y-1/2 z-[125] flex h-11 w-11 items-center justify-center rounded-full bg-black/70 border border-white/20 text-white shadow-lg hover:bg-black disabled:opacity-20"
                  aria-label="上一张原图"
                >
                  <ChevronLeft className="h-6 w-6" />
                </button>
                <button
                  type="button"
                  disabled={imgIdx >= images.length - 1}
                  onClick={(e) => {
                    e.stopPropagation();
                    setImgIdx((i) => Math.min(images.length - 1, i + 1));
                    setLightboxScale('fit');
                    setIsTallPoster(false);
                  }}
                  className="fixed right-3 top-1/2 -translate-y-1/2 z-[125] flex h-11 w-11 items-center justify-center rounded-full bg-black/70 border border-white/20 text-white shadow-lg hover:bg-black disabled:opacity-20"
                  aria-label="下一张原图"
                >
                  <ChevronRight className="h-6 w-6" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};
