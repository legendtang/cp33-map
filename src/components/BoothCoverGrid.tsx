import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { BookOpen, Check, ImageOff, LayoutGrid, Loader2, Plus, X } from 'lucide-react';
import type { CompactBooth, SectionInfo } from '../types';
import {
  fetchCircleWorks,
  getCachedCircleWorks,
  type CircleWorksResult,
} from '../lib/circleWorksCache';
import { HALL_BY_KEY } from '../lib/venue';

interface BoothCoverTileProps {
  booth: CompactBooth;
  section?: SectionInfo;
  inRoute: boolean;
  compact?: boolean;
  onOpenBooth: (booth: CompactBooth) => void;
  onToggleRoute: (booth: CompactBooth) => void;
}

const BoothCoverTile: React.FC<BoothCoverTileProps> = React.memo(
  ({ booth, section, inRoute, compact = false, onOpenBooth, onToggleRoute }) => {
    const tileRef = useRef<HTMLDivElement>(null);
    const [visible, setVisible] = useState(false);
    const [imgFailed, setImgFailed] = useState(false);
    const [result, setResult] = useState<CircleWorksResult | undefined>(() =>
      getCachedCircleWorks(booth.cid)
    );
    const [loading, setLoading] = useState(false);

    // Sync cached state if booth.cid changes
    useEffect(() => {
      setImgFailed(false);
      const cached = getCachedCircleWorks(booth.cid);
      setResult(cached);
      setLoading(false);
    }, [booth.cid]);

    // Observe proximity to viewport before firing /api/circle-works
    useEffect(() => {
      if (visible || result || !booth.cid) return;
      const el = tileRef.current;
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
        { rootMargin: '280px 0px' }
      );
      io.observe(el);
      return () => io.disconnect();
    }, [visible, result, booth.cid]);

    // Fetch works through shared concurrency-limited cache once near viewport
    useEffect(() => {
      if (!visible || result || !booth.cid) return;
      let cancelled = false;
      setLoading(true);
      fetchCircleWorks(booth.cid).then((res) => {
        if (cancelled) return;
        setResult(res);
        setLoading(false);
      });
      return () => {
        cancelled = true;
      };
    }, [visible, result, booth.cid]);

    const firstWork = result?.works.find((w) => w.cover) || result?.works[0];
    const coverUrl = !imgFailed && firstWork?.cover ? firstWork.cover : '';
    const workCount = result?.total || result?.works.length || 0;
    const titleLine = firstWork?.name || booth.sn || booth.cn || booth.c;
    const subLine = booth.sn || booth.cn || section?.raw || HALL_BY_KEY[booth.h].shortLabel;

    return (
      <div
        ref={tileRef}
        className={`group relative flex flex-col overflow-hidden rounded-xl border bg-white transition shadow-xs hover:border-sky-400 hover:shadow-md dark:bg-slate-800/85 ${
          inRoute
            ? 'border-emerald-400 ring-1 ring-emerald-400/40 dark:border-emerald-500/70'
            : 'border-slate-200 dark:border-slate-700/80'
        }`}
      >
        {/* Clickable Cover Preview Area -> Opens Booth Detail */}
        <button
          type="button"
          onClick={() => onOpenBooth(booth)}
          className="relative w-full aspect-[3/4] overflow-hidden bg-slate-100 text-left dark:bg-slate-900/90 focus:outline-none"
          title={`查看 ${booth.c}（${booth.sn || booth.cn || booth.c}）全部刊物与地图定位`}
        >
          {coverUrl ? (
            <img
              src={coverUrl}
              alt={titleLine}
              loading="lazy"
              decoding="async"
              onError={() => setImgFailed(true)}
              className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
            />
          ) : loading || (!result && booth.cid) ? (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-100 to-slate-200/70 text-slate-400 dark:from-slate-800 dark:to-slate-900">
              <Loader2 className="h-5 w-5 animate-spin text-sky-500/70" />
              <span className="text-[10px]">加载首图…</span>
            </div>
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-2 text-center bg-gradient-to-br from-slate-100 via-slate-50 to-slate-100 text-slate-400 dark:from-slate-800/90 dark:via-slate-900 dark:to-slate-800/90">
              {workCount > 0 ? (
                <BookOpen className="h-5 w-5 text-sky-500/70" />
              ) : (
                <ImageOff className="h-5 w-5 opacity-55" />
              )}
              <span className="text-[10px] font-semibold text-slate-500 dark:text-slate-400 line-clamp-2 leading-snug">
                {workCount > 0 ? firstWork?.name || '已登记刊物（无封面）' : 'CPP 暂未公开封面'}
              </span>
            </div>
          )}

          {/* Top-left Booth Code Badge */}
          <span className="absolute left-1.5 top-1.5 rounded-md bg-slate-950/80 px-1.5 py-0.5 text-[11px] font-black tracking-tight text-white backdrop-blur-xs shadow-xs">
            {booth.c}
          </span>

          {/* Top-right Work Count Badge */}
          {workCount > 0 && (
            <span className="absolute right-1.5 top-1.5 rounded-md bg-sky-600/90 px-1.5 py-0.5 text-[10px] font-bold text-white shadow-xs">
              {workCount}件
            </span>
          )}
        </button>

        {/* Bottom Info + Quick Route Toggle */}
        <div className={`flex items-center gap-1.5 ${compact ? 'p-1.5' : 'p-2'}`}>
          <button
            type="button"
            onClick={() => onOpenBooth(booth)}
            className="min-w-0 flex-1 text-left"
          >
            <div className="text-[11px] font-bold text-slate-900 dark:text-white truncate leading-tight">
              {titleLine}
            </div>
            <div className="mt-0.5 text-[10px] text-slate-500 dark:text-slate-400 truncate leading-tight">
              {subLine}
            </div>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleRoute(booth);
            }}
            aria-label={inRoute ? `从路线移除 ${booth.c}` : `将 ${booth.c} 加入路线`}
            title={inRoute ? '已在逛摊路线（点击移除）' : '直接加入逛摊路线'}
            className={`inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border transition ${
              inRoute
                ? 'border-emerald-400 bg-emerald-500 text-white dark:bg-emerald-500 dark:text-slate-950'
                : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-sky-500 hover:bg-sky-600 hover:text-white dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300'
            }`}
          >
            {inRoute ? <Check className="h-3.5 w-3.5 stroke-[3]" /> : <Plus className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>
    );
  }
);

BoothCoverTile.displayName = 'BoothCoverTile';

interface BoothCoverGridProps {
  booths: CompactBooth[];
  sections: SectionInfo[];
  routeBoothSet: Set<string>;
  layout?: 'sidebar' | 'gallery';
  onOpenBooth: (booth: CompactBooth) => void;
  onToggleRoute: (booth: CompactBooth) => void;
}

export const BoothCoverGrid: React.FC<BoothCoverGridProps> = ({
  booths,
  sections,
  routeBoothSet,
  layout = 'sidebar',
  onOpenBooth,
  onToggleRoute,
}) => {
  const gridCls =
    layout === 'gallery'
      ? 'grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-2.5 sm:gap-3'
      : 'grid grid-cols-2 gap-2';

  return (
    <div className={gridCls}>
      {booths.map((booth) => (
        <BoothCoverTile
          key={booth.c}
          booth={booth}
          section={sections[booth.si]}
          inRoute={routeBoothSet.has(booth.c)}
          compact={layout === 'sidebar'}
          onOpenBooth={onOpenBooth}
          onToggleRoute={onToggleRoute}
        />
      ))}
    </div>
  );
};

interface BoothCoverGalleryModalProps {
  title: string;
  subtitle?: string;
  booths: CompactBooth[];
  sections: SectionInfo[];
  routeBoothSet: Set<string>;
  onOpenBooth: (booth: CompactBooth) => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onClose: () => void;
}

export const BoothCoverGalleryModal: React.FC<BoothCoverGalleryModalProps> = ({
  title,
  subtitle,
  booths,
  sections,
  routeBoothSet,
  onOpenBooth,
  onToggleRoute,
  onClose,
}) => {
  const [limit, setLimit] = useState(48);
  const [onlyRoute, setOnlyRoute] = useState(false);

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

  const filteredBooths = onlyRoute ? booths.filter((b) => routeBoothSet.has(b.c)) : booths;
  const visibleBooths = filteredBooths.slice(0, limit);

  return createPortal(
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-slate-950/80 px-2 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] sm:p-4 md:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`首图宫格预览：${title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[94dvh] sm:h-[90dvh] w-full max-w-7xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-slate-50 shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Top Bar with pinned mobile-friendly Close button */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 bg-white px-3 sm:px-4 py-2.5 dark:border-slate-800 dark:bg-slate-900 shrink-0">
          <div className="min-w-0 flex-1 flex items-center gap-2">
            <LayoutGrid className="h-4 w-4 shrink-0 text-sky-600 dark:text-sky-400" />
            <div className="min-w-0">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                {title} · 首图宫格速览
              </h2>
              <p className="text-[10px] sm:text-[11px] text-slate-500 dark:text-slate-400 truncate">
                共 {filteredBooths.length} 摊（按真实摊号顺序排列）
                {subtitle ? ` · ${subtitle}` : ' · 点封面进摊位看全部刊物，点右下 + 直接加路线'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                setOnlyRoute((v) => !v);
                setLimit(48);
              }}
              className={`inline-flex h-9 sm:h-8 items-center rounded-xl border px-2.5 text-[11px] font-bold transition ${
                onlyRoute
                  ? 'border-emerald-500 bg-emerald-600 text-white dark:bg-emerald-500 dark:text-slate-950'
                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-sky-400 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200'
              }`}
            >
              {onlyRoute ? '已加路线' : '只看路线'}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-9 sm:h-8 shrink-0 items-center justify-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-3 sm:px-2.5 text-xs font-bold text-slate-800 hover:border-rose-300 hover:bg-rose-50 hover:text-rose-700 active:scale-95 transition dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-rose-500/50 dark:hover:bg-rose-950/50 dark:hover:text-rose-300"
              aria-label="关闭首图宫格"
            >
              <X className="h-4 w-4 stroke-[2.5]" />
              <span>关闭</span>
            </button>
          </div>
        </div>

        {/* Scrollable Cover Grid */}
        <div className="flex-1 overflow-y-auto p-3 sm:p-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
          {visibleBooths.length === 0 ? (
            <div className="flex h-48 items-center justify-center text-xs text-slate-500 dark:text-slate-400">
              {onlyRoute ? '该组里还没有加入路线的摊位。' : '暂无摊位可展示。'}
            </div>
          ) : (
            <div className="space-y-4">
              <BoothCoverGrid
                booths={visibleBooths}
                sections={sections}
                routeBoothSet={routeBoothSet}
                layout="gallery"
                onOpenBooth={(b) => {
                  onClose();
                  onOpenBooth(b);
                }}
                onToggleRoute={onToggleRoute}
              />

              {filteredBooths.length > limit && (
                <button
                  type="button"
                  onClick={() => setLimit((n) => n + 48)}
                  className="w-full rounded-xl border border-slate-300 bg-white py-2.5 text-xs font-bold text-sky-700 hover:border-sky-500 hover:bg-sky-50 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300"
                >
                  继续加载更多摊位首图（已显示 {visibleBooths.length} / 共 {filteredBooths.length} 摊）
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
