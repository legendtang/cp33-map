import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ArrowLeft,
  ArrowUp,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  Layers,
  MapPin,
  Search,
  Sparkles,
  User,
  X,
} from 'lucide-react';
import type { CompactBooth, Cp33SamplesData, Cp33SampleWork, RouteStop } from '../types';
import {
  ALLCPP_IMAGE_BASE,
  optimizeCoverThumb,
  optimizeLightboxImage,
  resolveAllcppImageUrl,
} from '../lib/imageUrl';
import { normalizeQuery } from '../lib/jargon';

interface ComicPreviewModalProps {
  samplesData: Cp33SamplesData;
  boothByCode: Map<string, CompactBooth>;
  routeBoothSet: Set<string>;
  routeStopByCode: Map<string, RouteStop>;
  initialComicId?: number | null;
  initialQuery?: string;
  onLocateBooth: (booth: CompactBooth) => void;
  onBookmarkWorkToRoute: (booth: CompactBooth, workName: string) => void;
  onClose: () => void;
}

type SortKey = 'hot' | 'latest' | 'booth' | 'pages';
type ReaderMode = 'scroll' | 'page';

interface ResolvedComic extends Cp33SampleWork {
  boothCodes: string[];
  resolvedCover: string;
  resolvedPreviews: string[];
}

const PAGE_STEP = 24;

export const ComicPreviewModal: React.FC<ComicPreviewModalProps> = ({
  samplesData,
  boothByCode,
  routeBoothSet,
  routeStopByCode,
  initialComicId = null,
  initialQuery = '',
  onLocateBooth,
  onBookmarkWorkToRoute,
  onClose,
}) => {
  const [query, setQuery] = useState(initialQuery);
  const [sortBy, setSortBy] = useState<SortKey>('hot');
  const [interFilter, setInterFilter] = useState<string>('ALL');
  const [onlyHotPick, setOnlyHotPick] = useState(false);
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const [activeComicId, setActiveComicId] = useState<number | null>(initialComicId);
  const [readerMode, setReaderMode] = useState<ReaderMode>('scroll');
  const [pageIdx, setPageIdx] = useState(0);
  const readerScrollRef = useRef<HTMLDivElement>(null);

  const imageBase = samplesData.imageBase || ALLCPP_IMAGE_BASE;

  // Deduplicate works across multi-booth codes (e.g. 叁D77 + 叁D78)
  const allComics = useMemo<ResolvedComic[]>(() => {
    const map = new Map<number, ResolvedComic>();
    for (const [boothCode, list] of Object.entries(samplesData.byBooth || {})) {
      for (const item of list) {
        const existing = map.get(item.id);
        if (existing) {
          if (!existing.boothCodes.includes(boothCode)) {
            existing.boothCodes.push(boothCode);
          }
          continue;
        }
        const resolvedCover = resolveAllcppImageUrl(item.cover, imageBase);
        const resolvedPreviews = (item.previews || [])
          .map((p) => resolveAllcppImageUrl(p, imageBase))
          .filter(Boolean);
        const initialBooths = Array.isArray(item.booths) && item.booths.length > 0
          ? [...item.booths]
          : [boothCode];
        if (!initialBooths.includes(boothCode)) initialBooths.push(boothCode);
        map.set(item.id, {
          ...item,
          boothCodes: initialBooths,
          resolvedCover: resolvedCover || resolvedPreviews[0] || '',
          resolvedPreviews,
        });
      }
    }
    return Array.from(map.values());
  }, [samplesData, imageBase]);

  const totalPreviewPages = useMemo(
    () =>
      samplesData.totalPages ||
      allComics.reduce((acc, c) => acc + c.resolvedPreviews.length, 0),
    [samplesData.totalPages, allComics]
  );

  const interStats = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of allComics) {
      const k = c.inter || '其他';
      counts.set(k, (counts.get(k) || 0) + 1);
    }
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [allComics]);

  const filteredComics = useMemo(() => {
    const nq = normalizeQuery(query);
    const isIntentQuery =
      nq.includes('原创漫画') || nq.includes('抢先看') || nq.includes('剧情试阅') || nq === '漫画试阅';
    const list = allComics.filter((c) => {
      if (onlyHotPick && !c.hotPick) return false;
      if (interFilter !== 'ALL' && (c.inter || '其他') !== interFilter) return false;
      if (!nq || isIntentQuery) return true;
      return (
        normalizeQuery(c.title).includes(nq) ||
        normalizeQuery(c.author).includes(nq) ||
        normalizeQuery(c.inter).includes(nq) ||
        normalizeQuery(c.desc).includes(nq) ||
        normalizeQuery(c.boothNo || '').includes(nq) ||
        c.boothCodes.some((b) => normalizeQuery(b).includes(nq)) ||
        c.tags.some((t) => normalizeQuery(t).includes(nq))
      );
    });

    list.sort((a, b) => {
      if (sortBy === 'hot') {
        const ah = a.hotRank ?? 9999;
        const bh = b.hotRank ?? 9999;
        if (ah !== bh) return ah - bh;
      } else if (sortBy === 'latest') {
        const al = a.latestRank ?? 9999;
        const bl = b.latestRank ?? 9999;
        if (al !== bl) return al - bl;
      } else if (sortBy === 'pages') {
        if (b.resolvedPreviews.length !== a.resolvedPreviews.length) {
          return b.resolvedPreviews.length - a.resolvedPreviews.length;
        }
      }
      return (a.boothRank ?? 9999) - (b.boothRank ?? 9999);
    });
    return list;
  }, [allComics, query, onlyHotPick, interFilter, sortBy]);

  useEffect(() => {
    setVisibleCount(PAGE_STEP);
  }, [query, onlyHotPick, interFilter, sortBy]);

  const activeIndex = useMemo(
    () => (activeComicId === null ? -1 : filteredComics.findIndex((c) => c.id === activeComicId)),
    [activeComicId, filteredComics]
  );
  const activeComic = activeIndex >= 0 ? filteredComics[activeIndex] : null;

  useEffect(() => {
    setPageIdx(0);
    if (readerScrollRef.current) {
      readerScrollRef.current.scrollTop = 0;
    }
  }, [activeComicId]);

  // Keyboard navigation (capture phase so underlying sheets/modals cannot hijack Escape or arrows)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (activeComic) {
          setActiveComicId(null);
        } else {
          onClose();
        }
        return;
      }
      if (!activeComic) return;
      if (readerMode === 'page') {
        if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setPageIdx((p) => Math.min(activeComic.resolvedPreviews.length - 1, p + 1));
        } else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') {
          e.preventDefault();
          e.stopImmediatePropagation();
          setPageIdx((p) => Math.max(0, p - 1));
        }
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [activeComic, readerMode, onClose]);

  const resolvePrimaryBooth = (comic: ResolvedComic): CompactBooth | null => {
    for (const code of comic.boothCodes) {
      const b = boothByCode.get(code.toUpperCase());
      if (b) return b;
    }
    return null;
  };

  const isComicBookmarked = (comic: ResolvedComic): boolean => {
    const b = resolvePrimaryBooth(comic);
    if (!b || !routeBoothSet.has(b.c)) return false;
    const stop = routeStopByCode.get(b.c);
    return Boolean(stop?.wantedWorks?.includes(comic.title));
  };

  const handleOpenBooth = (comic: ResolvedComic) => {
    const b = resolvePrimaryBooth(comic);
    if (!b) return;
    onClose();
    onLocateBooth(b);
  };

  const handleBookmark = (comic: ResolvedComic) => {
    const b = resolvePrimaryBooth(comic);
    if (!b) return;
    onBookmarkWorkToRoute(b, comic.title);
  };

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[105] flex flex-col bg-slate-50 text-slate-900 dark:bg-slate-950 dark:text-slate-100"
      role="dialog"
      aria-modal="true"
      aria-label="CP33 原创漫画剧情抢先看"
    >
      {/* Top Bar */}
      {activeComic ? (
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 py-2 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2 min-w-0">
            <button
              type="button"
              onClick={() => setActiveComicId(null)}
              className="inline-flex h-8 shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 text-xs font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              返回列表
            </button>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 min-w-0">
                <span className="shrink-0 rounded bg-sky-100 px-1.5 py-0.5 font-mono text-[10px] font-black text-sky-800 dark:bg-sky-500/20 dark:text-sky-300">
                  {activeComic.boothCodes.join(' / ')}
                </span>
                <h2 className="truncate text-xs sm:text-sm font-black text-slate-900 dark:text-white">
                  {activeComic.title}
                </h2>
              </div>
              <div className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                {activeComic.author} · 共 {activeComic.resolvedPreviews.length} 页剧情试阅
                {activeComic.inter ? ` · ${activeComic.inter}` : ''}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <div className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-0.5 text-[11px] font-bold dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setReaderMode('scroll')}
                className={`rounded-md px-2 py-1 transition ${
                  readerMode === 'scroll'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                条漫连读
              </button>
              <button
                type="button"
                onClick={() => setReaderMode('page')}
                className={`rounded-md px-2 py-1 transition ${
                  readerMode === 'page'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                单页翻页
              </button>
            </div>

            <div className="hidden sm:inline-flex items-center gap-1">
              <button
                type="button"
                disabled={activeIndex <= 0}
                onClick={() => {
                  if (activeIndex > 0) setActiveComicId(filteredComics[activeIndex - 1].id);
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="上一部漫画"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={activeIndex < 0 || activeIndex >= filteredComics.length - 1}
                onClick={() => {
                  if (activeIndex >= 0 && activeIndex < filteredComics.length - 1) {
                    setActiveComicId(filteredComics[activeIndex + 1].id);
                  }
                }}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="下一部漫画"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
              aria-label="关闭窗口"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>
      ) : (
        <header className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white/95 px-3 sm:px-5 py-2.5 backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-sky-600 text-white shadow-xs">
              <BookOpen className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                  CP33 原创漫画剧情抢先看
                </h2>
                <span className="hidden sm:inline-flex items-center rounded-full bg-cyan-100 px-2 py-0.5 text-[10px] font-bold text-cyan-800 dark:bg-cyan-500/20 dark:text-cyan-300">
                  {allComics.length} 部 · {totalPreviewPages.toLocaleString()} 页试阅
                </span>
              </div>
              <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                同步自 ALLCPP 官方 CP33 原创漫画提前看专题 · 支持条漫连读、定位摊位与一键加入路线
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {samplesData.planningUrl && (
              <a
                href={samplesData.planningUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="hidden md:inline-flex items-center gap-1 rounded-lg border border-cyan-300 bg-cyan-50 px-2.5 py-1.5 text-[11px] font-bold text-cyan-800 hover:bg-cyan-100 dark:border-cyan-500/40 dark:bg-cyan-500/15 dark:text-cyan-200"
              >
                官方企划页
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-8 items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-2.5 text-xs font-bold text-slate-800 hover:bg-slate-200 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100"
            >
              <X className="h-4 w-4" />
              关闭
            </button>
          </div>
        </header>
      )}

      {/* Body */}
      {activeComic ? (
        <div
          ref={readerScrollRef}
          className="flex-1 overflow-y-auto overscroll-contain bg-slate-100 dark:bg-slate-950"
        >
          {/* Work Metadata & Action Bar */}
          <div className="mx-auto max-w-3xl px-3 pt-3 pb-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs space-y-2.5 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {activeComic.hotPick && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-rose-100 px-2 py-0.5 text-[10px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                        <Flame className="h-3 w-3" />
                        官方推荐
                      </span>
                    )}
                    {activeComic.inter && (
                      <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                        {activeComic.inter}
                      </span>
                    )}
                    <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[10px] font-bold text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300">
                      共 {activeComic.resolvedPreviews.length}P 完整试阅
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300">
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <User className="h-3.5 w-3.5 text-slate-400" />
                      {activeComic.author || '未知作者'}
                    </span>
                    <span className="font-mono font-bold text-sky-700 dark:text-sky-300">
                      摊位：{activeComic.boothCodes.join(' / ')}
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {resolvePrimaryBooth(activeComic) && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleOpenBooth(activeComic)}
                        className="inline-flex items-center gap-1 rounded-lg border border-sky-300 bg-sky-50 px-2.5 py-1.5 text-[11px] font-bold text-sky-800 hover:bg-sky-100 dark:border-sky-500/40 dark:bg-sky-500/15 dark:text-sky-200"
                      >
                        <MapPin className="h-3.5 w-3.5" />
                        地图定位摊位
                      </button>
                      <button
                        type="button"
                        onClick={() => handleBookmark(activeComic)}
                        className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-bold transition ${
                          isComicBookmarked(activeComic)
                            ? 'bg-emerald-600 text-white'
                            : 'bg-amber-400 text-slate-950 hover:bg-amber-300'
                        }`}
                      >
                        {isComicBookmarked(activeComic) ? (
                          <>
                            <BookmarkCheck className="h-3.5 w-3.5" />
                            已加入路线
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3.5 w-3.5" />
                            收藏进路线
                          </>
                        )}
                      </button>
                    </>
                  )}
                  {activeComic.worksId ? (
                    <a
                      href={`https://cp.allcpp.cn/comic/${activeComic.worksId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                    >
                      CPP 原漫页
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  ) : null}
                  <a
                    href={`https://www.allcpp.cn/d/${activeComic.id}.do`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    CPP 展品页
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              </div>

              {activeComic.desc && (
                <p className="whitespace-pre-line text-xs leading-relaxed text-slate-700 dark:text-slate-300">
                  {activeComic.desc}
                </p>
              )}

              {activeComic.tags.length > 0 && (
                <div className="flex flex-wrap gap-1">
                  {activeComic.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-md bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Reader Content */}
          {readerMode === 'scroll' ? (
            <div className="mx-auto max-w-3xl px-2 sm:px-3 pb-12 space-y-2">
              {activeComic.resolvedPreviews.map((url, idx) => (
                <div
                  key={`${activeComic.id}-${idx}`}
                  className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xs dark:border-slate-800 dark:bg-slate-900"
                >
                  <div className="flex items-center justify-between border-b border-slate-100 px-3 py-1 text-[10px] font-mono text-slate-400 dark:border-slate-800">
                    <span>
                      第 {idx + 1} / {activeComic.resolvedPreviews.length} 页
                    </span>
                    <a
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="hover:text-sky-600 dark:hover:text-sky-400"
                    >
                      原图
                    </a>
                  </div>
                  <img
                    src={optimizeLightboxImage(url)}
                    alt={`${activeComic.title} 第 ${idx + 1} 页`}
                    loading={idx < 2 ? 'eager' : 'lazy'}
                    decoding="async"
                    className="block w-full h-auto bg-slate-100 dark:bg-slate-900"
                  />
                </div>
              ))}

              {/* Bottom Reader Navigation */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-4">
                <button
                  type="button"
                  onClick={() => readerScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' })}
                  className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                  回到顶部
                </button>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={activeIndex <= 0}
                    onClick={() => {
                      if (activeIndex > 0) setActiveComicId(filteredComics[activeIndex - 1].id);
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold text-slate-700 disabled:opacity-40 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    上一部
                  </button>
                  <button
                    type="button"
                    disabled={activeIndex < 0 || activeIndex >= filteredComics.length - 1}
                    onClick={() => {
                      if (activeIndex >= 0 && activeIndex < filteredComics.length - 1) {
                        setActiveComicId(filteredComics[activeIndex + 1].id);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-sky-600 px-3.5 py-2 text-xs font-bold text-white hover:bg-sky-500 disabled:opacity-40"
                  >
                    下一部漫画
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <div className="mx-auto max-w-4xl px-3 pb-8 space-y-3">
              <div className="relative flex min-h-[55dvh] items-center justify-center rounded-2xl border border-slate-200 bg-slate-900 p-2 dark:border-slate-800">
                {activeComic.resolvedPreviews[pageIdx] && (
                  <img
                    src={optimizeLightboxImage(activeComic.resolvedPreviews[pageIdx])}
                    alt={`${activeComic.title} 第 ${pageIdx + 1} 页`}
                    className="max-h-[72dvh] w-auto max-w-full rounded-lg object-contain"
                  />
                )}
                <button
                  type="button"
                  disabled={pageIdx <= 0}
                  onClick={() => setPageIdx((p) => Math.max(0, p - 1))}
                  className="absolute left-2 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/70 text-white backdrop-blur hover:bg-slate-900 disabled:opacity-25"
                  aria-label="上一页"
                >
                  <ChevronLeft className="h-5 w-5" />
                </button>
                <button
                  type="button"
                  disabled={pageIdx >= activeComic.resolvedPreviews.length - 1}
                  onClick={() =>
                    setPageIdx((p) => Math.min(activeComic.resolvedPreviews.length - 1, p + 1))
                  }
                  className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-10 w-10 items-center justify-center rounded-full bg-slate-950/70 text-white backdrop-blur hover:bg-slate-900 disabled:opacity-25"
                  aria-label="下一页"
                >
                  <ChevronRight className="h-5 w-5" />
                </button>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-slate-950/75 px-3 py-1 font-mono text-xs font-bold text-white backdrop-blur">
                  {pageIdx + 1} / {activeComic.resolvedPreviews.length}
                </div>
              </div>

              {/* Thumbnail Strip */}
              <div className="flex gap-1.5 overflow-x-auto pb-2">
                {activeComic.resolvedPreviews.map((url, idx) => (
                  <button
                    key={`${activeComic.id}-thumb-${idx}`}
                    type="button"
                    onClick={() => setPageIdx(idx)}
                    className={`relative h-16 w-12 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      idx === pageIdx
                        ? 'border-sky-500 ring-2 ring-sky-400/40'
                        : 'border-slate-200 opacity-75 hover:opacity-100 dark:border-slate-700'
                    }`}
                  >
                    <img
                      src={optimizeCoverThumb(url)}
                      alt={`第 ${idx + 1} 页缩略图`}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <span className="absolute bottom-0 right-0 rounded-tl bg-slate-950/75 px-1 text-[9px] font-mono text-white">
                      {idx + 1}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 overflow-y-auto overscroll-contain">
          <div className="mx-auto max-w-6xl px-3 sm:px-5 py-3 space-y-3 pb-10">
            {/* Search & Sort Controls */}
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="搜漫画标题、作者、摊位号（如 创121 / 壹A01）、标签或剧情关键词..."
                  className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-8 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                />
                {query && (
                  <button
                    type="button"
                    onClick={() => setQuery('')}
                    className="absolute right-2.5 top-2.5 text-slate-400 hover:text-slate-600"
                    aria-label="清空搜索"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>

              <div className="flex items-center gap-1 rounded-xl border border-slate-200 bg-white p-1 text-[11px] font-bold shrink-0 dark:border-slate-700 dark:bg-slate-900">
                {(
                  [
                    { k: 'hot', label: '近期热门' },
                    { k: 'latest', label: '最近更新' },
                    { k: 'booth', label: '摊位号' },
                    { k: 'pages', label: '试阅最长' },
                  ] as const
                ).map((s) => (
                  <button
                    key={s.k}
                    type="button"
                    onClick={() => setSortBy(s.k)}
                    className={`rounded-lg px-2.5 py-1 transition ${
                      sortBy === s.k
                        ? 'bg-sky-600 text-white shadow-xs'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
                    }`}
                  >
                    {s.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Category (inter) Filter Chips */}
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => setInterFilter('ALL')}
                className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  interFilter === 'ALL'
                    ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                    : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                }`}
              >
                全部 ({allComics.length})
              </button>
              {interStats.map(([label, count]) => (
                <button
                  key={label}
                  type="button"
                  onClick={() => setInterFilter(label)}
                  className={`rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                    interFilter === label
                      ? 'bg-slate-900 text-white dark:bg-sky-500 dark:text-slate-950'
                      : 'border border-slate-200 bg-white text-slate-600 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
                  }`}
                >
                  {label} ({count})
                </button>
              ))}
              <button
                type="button"
                onClick={() => setOnlyHotPick((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[11px] font-bold transition ${
                  onlyHotPick
                    ? 'bg-rose-600 text-white shadow-xs'
                    : 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100 dark:border-rose-500/30 dark:bg-rose-500/10 dark:text-rose-300'
                }`}
              >
                <Sparkles className="h-3 w-3" />
                仅看官方推荐
              </button>
            </div>

            {/* Result Counter */}
            <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
              <span>
                共匹配 <strong className="text-slate-900 dark:text-white">{filteredComics.length}</strong> 部原创漫画
              </span>
              <span>点击任意卡片直接展开完整多页剧情条漫试阅</span>
            </div>

            {/* Grid */}
            {filteredComics.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-xs text-slate-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400">
                没有匹配条件的原创漫画作品，试试清空关键词或切换分类。
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {filteredComics.slice(0, visibleCount).map((comic) => {
                    const primaryBooth = resolvePrimaryBooth(comic);
                    const saved = isComicBookmarked(comic);
                    const stripThumbs = comic.resolvedPreviews.slice(0, 3);
                    return (
                      <article
                        key={comic.id}
                        className="group flex flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-sky-400 hover:shadow-md dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-500/60"
                      >
                        {/* Clickable Visual Preview Area */}
                        <button
                          type="button"
                          onClick={() => setActiveComicId(comic.id)}
                          className="relative grid grid-cols-3 gap-0.5 h-44 w-full bg-slate-100 text-left overflow-hidden dark:bg-slate-800"
                        >
                          <div className="col-span-2 relative h-full overflow-hidden">
                            {comic.resolvedCover ? (
                              <img
                                src={optimizeCoverThumb(comic.resolvedCover)}
                                alt={comic.title}
                                loading="lazy"
                                decoding="async"
                                className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="flex h-full items-center justify-center text-slate-400">
                                <BookOpen className="h-8 w-8" />
                              </div>
                            )}
                          </div>
                          <div className="grid grid-rows-3 gap-0.5 h-full">
                            {[0, 1, 2].map((i) => (
                              <div
                                key={i}
                                className="relative h-full w-full overflow-hidden bg-slate-200 dark:bg-slate-800"
                              >
                                {stripThumbs[i] && (
                                  <img
                                    src={optimizeCoverThumb(stripThumbs[i])}
                                    alt={`${comic.title} 试阅 ${i + 1}`}
                                    loading="lazy"
                                    decoding="async"
                                    className="h-full w-full object-cover"
                                  />
                                )}
                              </div>
                            ))}
                          </div>

                          {/* Top Badges */}
                          <div className="absolute left-2 top-2 flex flex-wrap gap-1">
                            <span className="rounded-md bg-slate-950/80 px-1.5 py-0.5 font-mono text-[10px] font-black text-white backdrop-blur">
                              {comic.boothCodes.join('/')}
                            </span>
                            {comic.hotPick && (
                              <span className="inline-flex items-center gap-0.5 rounded-md bg-rose-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white">
                                <Flame className="h-2.5 w-2.5" />
                                推荐
                              </span>
                            )}
                          </div>

                          <div className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-md bg-slate-950/80 px-2 py-0.5 text-[10px] font-bold text-white backdrop-blur">
                            <Layers className="h-3 w-3 text-cyan-300" />
                            {comic.resolvedPreviews.length}P 试阅
                          </div>
                        </button>

                        {/* Info & Actions */}
                        <div className="flex flex-1 flex-col justify-between p-3 space-y-2.5">
                          <div className="space-y-1">
                            <div className="flex items-start justify-between gap-2">
                              <button
                                type="button"
                                onClick={() => setActiveComicId(comic.id)}
                                className="text-left text-xs font-black text-slate-900 hover:text-sky-600 line-clamp-1 dark:text-white dark:hover:text-sky-400"
                              >
                                {comic.title}
                              </button>
                              {comic.inter && (
                                <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-bold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-300">
                                  {comic.inter}
                                </span>
                              )}
                            </div>

                            <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                              作者：{comic.author || '未知'}
                            </div>

                            {comic.desc && (
                              <p className="text-[11px] leading-relaxed text-slate-600 line-clamp-2 dark:text-slate-300">
                                {comic.desc}
                              </p>
                            )}
                          </div>

                          <div className="flex items-center justify-between gap-1.5 pt-1 border-t border-slate-100 dark:border-slate-800">
                            <button
                              type="button"
                              onClick={() => setActiveComicId(comic.id)}
                              className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-sky-500"
                            >
                              <BookOpen className="h-3.5 w-3.5" />
                              看剧情 ({comic.resolvedPreviews.length}P)
                            </button>
                            {primaryBooth && (
                              <>
                                <button
                                  type="button"
                                  onClick={() => handleOpenBooth(comic)}
                                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2 py-1.5 text-[11px] font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                                  title="在地图上定位该摊位"
                                >
                                  <MapPin className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleBookmark(comic)}
                                  className={`inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-bold transition ${
                                    saved
                                      ? 'bg-emerald-600 text-white'
                                      : 'border border-amber-300 bg-amber-50 text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-500/15 dark:text-amber-200'
                                  }`}
                                  title={saved ? '已收藏进逛展路线' : '加入逛展路线并记录此本'}
                                >
                                  {saved ? (
                                    <BookmarkCheck className="h-3.5 w-3.5" />
                                  ) : (
                                    <BookmarkPlus className="h-3.5 w-3.5" />
                                  )}
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>

                {visibleCount < filteredComics.length && (
                  <div className="flex justify-center pt-2">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((n) => n + PAGE_STEP)}
                      className="rounded-xl border border-slate-300 bg-white px-5 py-2 text-xs font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      加载更多（已显示 {Math.min(visibleCount, filteredComics.length)} / {filteredComics.length}）
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>,
    document.body
  );
};
