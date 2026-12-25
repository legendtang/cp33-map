import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronLeft,
  ChevronRight,
  ExternalLink,
  Flame,
  Loader2,
  Maximize2,
  Minimize2,
  Tag,
  User,
  X,
} from 'lucide-react';
import type { LiveWork, WorkDetail } from '../types';

interface WorkDetailModalProps {
  work: LiveWork;
  boothLabel?: string;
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
  const extras: Array<{ name: string; value: string }> = [];
  if (Array.isArray(r?.doujinshiExtraList)) {
    for (const ex of r.doujinshiExtraList) {
      const name = String(ex?.extraName || '').trim();
      const value = String(ex?.extraContent || '').trim();
      if (name && value) extras.push({ name, value });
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

export const WorkDetailModal: React.FC<WorkDetailModalProps> = ({ work, boothLabel, onClose }) => {
  const [detail, setDetail] = useState<WorkDetail | null>(() => detailCache.get(work.id) || null);
  const [loading, setLoading] = useState(!detailCache.has(work.id) && work.id > 0);
  const [imgIdx, setImgIdx] = useState(0);
  const [zoomed, setZoomed] = useState(false);

  useEffect(() => {
    setImgIdx(0);
    setZoomed(false);
    if (!work.id || detailCache.has(work.id)) {
      setDetail(detailCache.get(work.id) || null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    fetch(`/api/work-detail?id=${encodeURIComponent(String(work.id))}`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok && data.detail) {
          detailCache.set(work.id, data.detail);
          setDetail(data.detail);
        } else if (data?.result) {
          const parsed = parseRawDetail(data.result, work);
          detailCache.set(work.id, parsed);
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

  const images = detail?.images?.length ? detail.images : work.cover ? [work.cover] : [];
  const activeImg = images[imgIdx] || images[0] || '';
  const intro = detail?.intro || work.intro;
  const authors = detail?.authors?.length ? detail.authors : work.authors;
  const tags = detail?.tags?.length ? detail.tags : work.tags;
  const extras = detail?.extras || [];
  const sellStatus = detail?.sellStatus ?? work.saleStatus;
  const statusBadge = sellStatus !== null && sellStatus !== undefined ? SELL_STATUS_LABEL[sellStatus] : null;

  // Keyboard navigation inside lightbox (Escape closes modal without leaking, Left/Right switches images)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        if (zoomed) setZoomed(false);
        else onClose();
      } else if (e.key === 'ArrowLeft' && images.length > 1) {
        setImgIdx((i) => (i - 1 + images.length) % images.length);
        setZoomed(false);
      } else if (e.key === 'ArrowRight' && images.length > 1) {
        setImgIdx((i) => (i + 1) % images.length);
        setZoomed(false);
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [images.length, zoomed, onClose]);

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-950/80 p-2 sm:p-4 md:p-6 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={`刊物预览：${work.name}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="flex h-[92dvh] md:h-[88dvh] w-full max-w-6xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl dark:border-slate-700 dark:bg-slate-900">
        {/* Top bar */}
        <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-4 py-3 dark:border-slate-800 shrink-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                {detail?.name || work.name}
              </h2>
              {boothLabel && (
                <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-bold text-rose-700 dark:bg-rose-500/20 dark:text-rose-300">
                  {boothLabel}
                </span>
              )}
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {work.cppUrl && (
              <a
                href={work.cppUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-[11px] font-semibold text-slate-600 hover:border-sky-400 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
              >
                去 CPP 原站
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
              aria-label="关闭刊物预览"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Main split body: Left high-res image viewer, Right full specs & intro */}
        <div className="flex flex-1 min-h-0 flex-col md:flex-row overflow-y-auto md:overflow-hidden">
          {/* Left: High-res Image Gallery */}
          <div className="relative flex flex-col md:flex-1 bg-slate-100 dark:bg-slate-950 min-h-[280px] md:min-h-0">
            <div
              className={`relative flex-1 flex items-center justify-center overflow-auto p-3 ${
                zoomed ? 'cursor-zoom-out items-start justify-start' : 'cursor-zoom-in'
              }`}
              onClick={() => activeImg && setZoomed((z) => !z)}
            >
              {activeImg ? (
                <img
                  src={activeImg}
                  alt={`${work.name} 预览图 ${imgIdx + 1}`}
                  className={
                    zoomed
                      ? 'max-w-none w-auto h-auto rounded-lg shadow-lg'
                      : 'max-h-[50dvh] md:max-h-[74dvh] max-w-full object-contain rounded-lg shadow-md'
                  }
                />
              ) : (
                <div className="text-xs text-slate-400">暂无公开封面或试阅大图</div>
              )}

              {/* Prev / Next arrows */}
              {images.length > 1 && !zoomed && (
                <>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setImgIdx((i) => (i - 1 + images.length) % images.length);
                    }}
                    className="absolute left-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/75 text-white shadow hover:bg-slate-900"
                    aria-label="上一张预览图"
                  >
                    <ChevronLeft className="h-5 w-5" />
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setImgIdx((i) => (i + 1) % images.length);
                    }}
                    className="absolute right-3 top-1/2 -translate-y-1/2 flex h-10 w-10 items-center justify-center rounded-full bg-slate-900/75 text-white shadow hover:bg-slate-900"
                    aria-label="下一张预览图"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </>
              )}

              {/* Top-right zoom & counter pill */}
              {activeImg && (
                <div className="absolute right-3 top-3 flex items-center gap-1.5">
                  {images.length > 1 && (
                    <span className="rounded-full bg-slate-900/75 px-2.5 py-1 text-[11px] font-bold text-white">
                      {imgIdx + 1} / {images.length}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setZoomed((z) => !z);
                    }}
                    className="inline-flex items-center gap-1 rounded-full bg-slate-900/75 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-900"
                  >
                    {zoomed ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
                    {zoomed ? '适配窗口' : '看原尺寸'}
                  </button>
                </div>
              )}
            </div>

            {/* Thumbnail Strip */}
            {images.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto border-t border-slate-200 bg-white/90 px-3 py-2 dark:border-slate-800 dark:bg-slate-900/90 shrink-0">
                {images.map((u, idx) => (
                  <button
                    key={u}
                    type="button"
                    onClick={() => {
                      setImgIdx(idx);
                      setZoomed(false);
                    }}
                    className={`relative h-14 w-14 shrink-0 overflow-hidden rounded-lg border-2 transition ${
                      idx === imgIdx
                        ? 'border-sky-500 ring-2 ring-sky-400/40'
                        : 'border-transparent opacity-65 hover:opacity-100'
                    }`}
                  >
                    <img src={u} alt={`缩略图 ${idx + 1}`} loading="lazy" className="h-full w-full object-cover" />
                    <span className="absolute bottom-0.5 right-0.5 rounded bg-slate-900/75 px-1 text-[9px] font-bold text-white">
                      {idx === 0 ? '封' : idx}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Right: Complete Info & Intro */}
          <div className="w-full md:w-[360px] shrink-0 border-t md:border-t-0 md:border-l border-slate-200 bg-white p-4 space-y-3 md:overflow-y-auto dark:border-slate-800 dark:bg-slate-900">
            {/* Badges */}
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

            {/* Specs Grid (尺寸 / 页数 / 价格 / 备注) */}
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

            {/* Authors */}
            {authors.length > 0 && (
              <div className="flex items-center gap-1.5 text-xs text-slate-700 dark:text-slate-300">
                <User className="h-3.5 w-3.5 shrink-0 text-slate-400" />
                <span className="font-semibold">作者/参与：</span>
                <span className="truncate">{authors.join('、')}</span>
              </div>
            )}

            {/* Full Untruncated Intro */}
            <div className="space-y-1">
              <div className="text-xs font-bold text-slate-900 dark:text-slate-100">刊物 / 制品介绍</div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 leading-relaxed whitespace-pre-wrap break-words dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-200">
                {intro || '摊主未在 CPP 填写文字简介，可点击左侧大图放大查看封面与试阅图。'}
              </div>
            </div>

            {/* Tags */}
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

            <p className="text-[10px] text-slate-400 leading-relaxed pt-1">
              提示：点击左侧图片可切换原尺寸放大；键盘 ← / → 切换多张试阅图，Esc 关闭。
            </p>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
