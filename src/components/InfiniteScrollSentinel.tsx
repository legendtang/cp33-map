import React, { useEffect, useRef } from 'react';
import { Loader2 } from 'lucide-react';

interface InfiniteScrollSentinelProps {
  hasMore: boolean;
  onLoadMore: () => void;
  /** Pass current rendered item count so the sentinel re-checks only when pagination progresses */
  itemCount: number;
  loading?: boolean;
  /** Pause automatic observer triggers (e.g. after a transient network error), keeping manual retry */
  pauseAuto?: boolean;
  label?: string;
  rootMargin?: string;
  scrollRootRef?: React.RefObject<HTMLElement | null>;
}

export const InfiniteScrollSentinel: React.FC<InfiniteScrollSentinelProps> = ({
  hasMore,
  onLoadMore,
  itemCount,
  loading = false,
  pauseAuto = false,
  label,
  rootMargin = '320px 0px',
  scrollRootRef,
}) => {
  const ref = useRef<HTMLDivElement>(null);
  const onLoadMoreRef = useRef(onLoadMore);
  onLoadMoreRef.current = onLoadMore;
  const lastTriggeredCountRef = useRef<number | null>(null);

  useEffect(() => {
    // Allow auto-trigger again once pagination progresses (or resets to a smaller list)
    if (lastTriggeredCountRef.current !== null && itemCount !== lastTriggeredCountRef.current) {
      lastTriggeredCountRef.current = null;
    }
  }, [itemCount]);

  useEffect(() => {
    if (!hasMore || loading || pauseAuto) return;
    if (lastTriggeredCountRef.current === itemCount) return;
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;

    let fired = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!fired && entries.some((e) => e.isIntersecting)) {
          fired = true;
          lastTriggeredCountRef.current = itemCount;
          onLoadMoreRef.current();
        }
      },
      { root: scrollRootRef?.current || null, rootMargin }
    );
    io.observe(el);
    return () => io.disconnect();
  }, [hasMore, loading, pauseAuto, itemCount, rootMargin, scrollRootRef]);

  if (!hasMore) return null;

  return (
    <div ref={ref} className="pt-1">
      <button
        type="button"
        disabled={loading}
        onClick={onLoadMore}
        className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-slate-200 bg-white/90 py-2 text-[11px] font-bold text-slate-600 hover:border-sky-400 hover:text-sky-700 disabled:opacity-60 transition dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-300 dark:hover:border-sky-500/60"
      >
        {loading ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-500" />
            <span>正在加载更多…</span>
          </>
        ) : (
          <span>{label || '下滑自动加载更多，或点此立即展开'}</span>
        )}
      </button>
    </div>
  );
};
