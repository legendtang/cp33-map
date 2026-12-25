import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Eye,
  Gift,
  Loader2,
  MapPin,
  Plus,
  Route,
  Search,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ActivityItem, CompactBooth, LiveWork, SectionInfo } from '../types';
import { HALL_BY_KEY, translateBoothCode } from '../lib/venue';
import { WorkDetailModal } from './WorkDetailModal';

interface BoothDetailSheetProps {
  booth: CompactBooth;
  section: SectionInfo;
  activities: ActivityItem[];
  inRoute: boolean;
  wantedWorks?: string[];
  boothIndex?: number;
  totalBooths?: number;
  hasPrevBooth?: boolean;
  hasNextBooth?: boolean;
  onPrevBooth?: () => void;
  onNextBooth?: () => void;
  onModalOpenChange?: (open: boolean) => void;
  onClose: () => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onBookmarkWorkToRoute: (booth: CompactBooth, workName?: string) => void;
  onLocateOnMap: (booth: CompactBooth) => void;
  onFilterSection: (sectionIndex: number) => void;
}

const worksCache = new Map<string, { total: number; works: LiveWork[]; error?: string }>();

export const BoothDetailSheet: React.FC<BoothDetailSheetProps> = ({
  booth,
  section,
  activities,
  inRoute,
  wantedWorks = [],
  boothIndex = -1,
  totalBooths = 0,
  hasPrevBooth = false,
  hasNextBooth = false,
  onPrevBooth,
  onNextBooth,
  onModalOpenChange,
  onClose,
  onToggleRoute,
  onBookmarkWorkToRoute,
  onLocateOnMap,
  onFilterSection,
}) => {
  const [loading, setLoading] = useState(false);
  const [works, setWorks] = useState<LiveWork[]>([]);
  const [totalWorks, setTotalWorks] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [workFilter, setWorkFilter] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewWorkIdx, setPreviewWorkIdx] = useState(0);

  useEffect(() => {
    onModalOpenChange?.(previewOpen);
    return () => onModalOpenChange?.(false);
  }, [previewOpen, onModalOpenChange]);

  const hallMeta = HALL_BY_KEY[booth.h];
  const plainPos = translateBoothCode(booth.c, booth.h);

  const boothActivities = useMemo(
    () => activities.filter((a) => a.booths.includes(booth.c)),
    [activities, booth.c]
  );

  useEffect(() => {
    setWorkFilter('');
    setPreviewWorkIdx(0);
    if (!booth.cid) {
      setWorks([]);
      setTotalWorks(0);
      setError(null);
      setLoading(false);
      return;
    }
    const cached = worksCache.get(booth.cid);
    if (cached) {
      setWorks(cached.works);
      setTotalWorks(cached.total);
      setError(cached.error || null);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(`/api/circle-works?circleId=${encodeURIComponent(booth.cid)}&page=1&pageSize=30`)
      .then((r) => r.json())
      .then((data) => {
        if (cancelled) return;
        if (data?.ok) {
          const list = Array.isArray(data.works) ? data.works : [];
          const total = Number(data.total || list.length);
          worksCache.set(booth.cid, { total, works: list });
          setWorks(list);
          setTotalWorks(total);
        } else if (data?.result?.rows) {
          const rows = data.result.rows;
          const list: LiveWork[] = rows.map((r: any) => ({
            id: r.doujinshiID ?? 0,
            name: String(r.name || '').trim(),
            type: String(r.typeName || '').trim(),
            theme: String(r.themeAlias || '').trim(),
            tags: String(r.tag || '')
              .split('|')
              .map((t: string) => t.trim())
              .filter(Boolean),
            intro: String(r.intro || '').trim().slice(0, 220),
            cover: r.coverPicUrl || '',
            saleStatus: r.saleStatus ?? null,
            authors: Array.isArray(r.authorList)
              ? r.authorList.map((a: any) => String(a?.name || '').trim()).filter(Boolean)
              : [],
            cppUrl: r.doujinshiID ? `https://www.allcpp.cn/d/${r.doujinshiID}.do` : '',
          }));
          const total = Number(data.result.total || list.length);
          worksCache.set(booth.cid, { total, works: list });
          setWorks(list);
          setTotalWorks(total);
        } else {
          const msg = data?.error || 'CPP 公开接口暂未返回刊物数据';
          worksCache.set(booth.cid, { total: 0, works: [], error: msg });
          setError(msg);
          setWorks([]);
        }
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err?.message || '网络请求失败，请点击下方链接前往 CPP 查看');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [booth.cid]);

  const filteredWorks = useMemo(() => {
    const q = workFilter.trim().toLowerCase();
    if (!q) return works;
    return works.filter(
      (w) =>
        w.name.toLowerCase().includes(q) ||
        w.type.toLowerCase().includes(q) ||
        w.theme.toLowerCase().includes(q) ||
        w.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [works, workFilter]);

  // Keyboard shortcuts when BoothDetailSheet is open (and fullscreen modal is closed):
  // Enter -> instantly open first publication in fullscreen preview
  // [ / ] -> jump directly to previous / next booth
  useEffect(() => {
    if (previewOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.key === 'Enter' && filteredWorks.length > 0) {
        e.preventDefault();
        setPreviewWorkIdx(0);
        setPreviewOpen(true);
      } else if (e.key === '[' && hasPrevBooth && onPrevBooth) {
        e.preventDefault();
        onPrevBooth();
      } else if (e.key === ']' && hasNextBooth && onNextBooth) {
        e.preventDefault();
        onNextBooth();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [previewOpen, filteredWorks.length, hasPrevBooth, hasNextBooth, onPrevBooth, onNextBooth]);

  const boothPositionLabel =
    boothIndex >= 0 && totalBooths > 1 ? `第 ${boothIndex + 1}/${totalBooths} 摊` : undefined;

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 max-h-[82dvh] lg:inset-y-3 lg:right-3 lg:left-auto lg:w-[410px] lg:max-h-none flex flex-col rounded-t-2xl lg:rounded-2xl border border-slate-200 bg-white/98 shadow-2xl backdrop-blur-xl overflow-hidden dark:border-slate-700/90 dark:bg-slate-900/98 pb-[env(safe-area-inset-bottom)] lg:pb-0">
      {/* Mobile drag indicator */}
      <div className="flex justify-center pt-2 pb-0.5 lg:hidden bg-white dark:bg-slate-900">
        <div className="h-1 w-10 rounded-full bg-slate-300 dark:bg-slate-600" />
      </div>

      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-200 px-4 py-3 bg-white dark:border-slate-800 dark:bg-slate-900">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center rounded-md bg-rose-100 border border-rose-200 px-2 py-0.5 text-sm font-black text-rose-700 dark:bg-rose-500/20 dark:border-rose-500/40 dark:text-rose-300">
              {booth.c}
            </span>
            <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
              {hallMeta.shortLabel} · {hallMeta.direction}
            </span>
            {booth.com === 1 && (
              <span className="rounded-md bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800 dark:bg-amber-500/20 dark:text-amber-300">
                企业展台
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-base font-bold text-slate-900 dark:text-white truncate">
            {booth.sn || booth.cn || booth.c}
          </h3>
          {booth.cn && booth.cn !== booth.sn && (
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">社团：{booth.cn}</p>
          )}
          {/* Rapid Booth Navigation Bar */}
          {totalBooths > 1 && (onPrevBooth || onNextBooth) && (
            <div className="mt-2 flex items-center gap-1.5">
              <button
                type="button"
                disabled={!hasPrevBooth}
                onClick={onPrevBooth}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="上一个摊位 ( [ )"
              >
                <SkipBack className="h-3 w-3" />
                上一摊
              </button>
              <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                {boothIndex + 1}/{totalBooths}
              </span>
              <button
                type="button"
                disabled={!hasNextBooth}
                onClick={onNextBooth}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-bold text-slate-700 hover:border-sky-400 hover:text-sky-700 disabled:opacity-35 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
                title="下一个摊位 ( ] )"
              >
                下一摊
                <SkipForward className="h-3 w-3" />
              </button>
              {filteredWorks.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviewWorkIdx(0);
                    setPreviewOpen(true);
                  }}
                  className="ml-auto inline-flex items-center gap-1 rounded-md bg-sky-600 px-2 py-0.5 text-[11px] font-bold text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950"
                  title="全屏连刷刊物大图 (Enter)"
                >
                  <Eye className="h-3 w-3" />
                  连刷大图
                </button>
              )}
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-800 dark:hover:bg-slate-800 dark:hover:text-white"
          aria-label="关闭摊位详情"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {/* Plain Chinese Translation */}
        <div className="rounded-xl border border-sky-200 bg-sky-50/80 p-3 space-y-2 dark:border-sky-500/30 dark:bg-sky-950/30">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-700 dark:text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            人话翻译（黑话秒懂）
          </div>
          <div className="text-sm font-bold text-slate-900 dark:text-white">
            IP / 原作：{section.ip}
          </div>
          <div className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
            {section.plain}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="rounded bg-white px-2 py-0.5 text-slate-600 border border-slate-200 dark:border-slate-700 dark:bg-slate-800/90 dark:text-slate-300">
              官方原专区名：{section.raw || '未标注'}
            </span>
            <button
              type="button"
              onClick={() => onFilterSection(booth.si)}
              className="rounded bg-sky-600 px-2 py-0.5 text-white hover:bg-sky-700 font-semibold dark:bg-sky-500/25 dark:text-sky-200 dark:hover:bg-sky-500/35"
            >
              高亮同区 {section.count} 摊
            </button>
          </div>
        </div>

        {/* Exact Position Guide */}
        <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700 space-y-1 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-300">
          <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-slate-100">
            <MapPin className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            人话位置坐标
          </div>
          <p className="text-slate-800 dark:text-slate-200 font-medium">{plainPos}</p>
          <p className="text-slate-500 dark:text-slate-400">所在翼：{hallMeta.wing}（{hallMeta.highlights}）</p>
        </div>

        {/* Official Stamp / Postage Activities */}
        {boothActivities.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 space-y-1.5 dark:border-amber-500/40 dark:bg-amber-950/30">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 dark:text-amber-300">
              <Gift className="h-3.5 w-3.5" />
              此摊位有官方打卡活动！
            </div>
            {boothActivities.map((a, i) => (
              <div
                key={i}
                className="text-xs text-amber-950/90 dark:text-amber-100/90 space-y-0.5 border-t border-amber-200 dark:border-amber-500/20 pt-1.5 first:border-0 first:pt-0"
              >
                <div className="font-semibold">
                  [{a.kind === 'postage' ? 'NFC回忆邮票' : a.kind === 'enterpriseStamp' ? '企业集章' : '同人集章'}] {a.title}
                </div>
                <div className="text-amber-800 dark:text-amber-200/80">条件：{a.condition}</div>
                {a.reward && <div className="text-emerald-700 dark:text-emerald-300 font-medium">奖品：{a.reward}</div>}
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onToggleRoute(booth)}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5 text-xs font-bold transition ${
              inRoute
                ? 'bg-rose-100 border border-rose-300 text-rose-700 hover:bg-rose-200 dark:bg-rose-500/20 dark:border-rose-500/50 dark:text-rose-200'
                : 'bg-sky-600 text-white hover:bg-sky-700 dark:bg-sky-500 dark:text-slate-950 dark:hover:bg-sky-400'
            }`}
          >
            {inRoute ? <Trash2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {inRoute ? '移出我的路线' : '加入逛展路线'}
          </button>
          <button
            type="button"
            onClick={() => onLocateOnMap(booth)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-semibold text-slate-800 hover:border-sky-500 hover:text-sky-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:border-sky-400"
          >
            <Route className="h-3.5 w-3.5" />
            单馆精图定位
          </button>
        </div>

        {/* Real-time CPP Publications */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 dark:text-slate-100">
              <BookOpen className="h-3.5 w-3.5 text-sky-600 dark:text-sky-400" />
              社团刊物 / 制品清单
              {totalWorks > 0 && (
                <span className="rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] text-sky-700 dark:bg-slate-800 dark:text-sky-300">
                  共 {totalWorks} 件
                </span>
              )}
            </div>
            {booth.cid && (
              <a
                href={`https://www.allcpp.cn/c/${booth.cid}.do`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] font-medium text-sky-600 hover:underline dark:text-sky-400"
              >
                CPP社团页
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {works.length > 4 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-400" />
              <input
                type="text"
                value={workFilter}
                onChange={(e) => setWorkFilter(e.target.value)}
                placeholder="筛选本摊刊物名 / 类型(如无料、徽章、漫画)..."
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-slate-50 py-6 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-600 dark:text-sky-400" />
              正在从 CPP 公开接口拉取该社团刊物…
            </div>
          ) : !booth.cid ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              该摊位为企业/官方特装展位，无个人同人社团 ID，请现场查看官方活动或上方打卡信息。
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800 dark:border-amber-500/30 dark:bg-amber-950/20 dark:text-amber-200">
              {error}
            </div>
          ) : filteredWorks.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/50 dark:text-slate-400">
              {works.length === 0 ? '该社团在 CPP 暂未公开登记刊物，可能为现场摊宣或寄售摊。' : '没有匹配的摊内刊物。'}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredWorks.map((w, idx) => (
                <button
                  key={w.id || w.name}
                  type="button"
                  onClick={() => {
                    setPreviewWorkIdx(idx);
                    setPreviewOpen(true);
                  }}
                  className="w-full text-left flex gap-3 rounded-xl border border-slate-200 bg-white p-2.5 hover:border-sky-400 hover:shadow-xs transition dark:border-slate-800 dark:bg-slate-800/70 dark:hover:border-sky-500/60"
                >
                  {w.cover ? (
                    <div className="relative h-22 w-16 shrink-0 overflow-hidden rounded-lg bg-slate-100 dark:bg-slate-700">
                      <img
                        src={w.cover}
                        alt={w.name}
                        loading="lazy"
                        className="h-full w-full object-cover"
                      />
                      <span className="absolute bottom-1 right-1 rounded bg-slate-900/75 px-1 py-0.5 text-[9px] font-bold text-white inline-flex items-center gap-0.5">
                        <Eye className="h-2.5 w-2.5" />
                        大图
                      </span>
                    </div>
                  ) : (
                    <div className="flex h-22 w-16 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-[10px] text-slate-400 dark:bg-slate-700">
                      无封面
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-1.5">
                      <div className="text-xs font-bold text-slate-900 dark:text-slate-100 line-clamp-2">
                        {w.name}
                      </div>
                      <span className="shrink-0 rounded bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:bg-sky-500/15 dark:text-sky-300">
                        预览
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {w.type && (
                        <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-300">
                          {w.type}
                        </span>
                      )}
                      {w.theme && (
                        <span className="rounded bg-emerald-100 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-500/20 dark:text-emerald-300">
                          原作：{w.theme}
                        </span>
                      )}
                      {w.authors.length > 0 && (
                        <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-600 dark:bg-slate-700 dark:text-slate-300 truncate max-w-[110px]">
                          {w.authors[0]}
                        </span>
                      )}
                    </div>
                    {w.intro ? (
                      <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-snug">
                        {w.intro}
                      </p>
                    ) : w.tags.length > 0 ? (
                      <div className="truncate text-[10px] text-slate-500 dark:text-slate-400">
                        #{w.tags.slice(0, 5).join(' #')}
                      </div>
                    ) : null}
                  </div>
                </button>
              ))}
              <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-relaxed">
                快捷键：<kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">Enter</kbd> 直接全屏连刷大图 · <kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">[</kbd>/<kbd className="rounded bg-slate-200 px-1 font-mono dark:bg-slate-700">]</kbd> 切上/下摊位。
              </p>
            </div>
          )}
        </div>
      </div>

      {previewOpen && (
        <WorkDetailModal
          work={filteredWorks[previewWorkIdx] || filteredWorks[0] || null}
          worksList={filteredWorks}
          currentWorkIndex={Math.min(previewWorkIdx, Math.max(0, filteredWorks.length - 1))}
          onSelectWorkIndex={(i) => setPreviewWorkIdx(i)}
          boothLabel={`${booth.c} · ${booth.sn || booth.cn || hallMeta.shortLabel}`}
          boothPositionLabel={boothPositionLabel}
          boothLoading={loading}
          hasPrevBooth={hasPrevBooth}
          hasNextBooth={hasNextBooth}
          onPrevBooth={onPrevBooth}
          onNextBooth={onNextBooth}
          inRoute={inRoute}
          wantedWorks={wantedWorks}
          onBookmarkToRoute={(workName) => onBookmarkWorkToRoute(booth, workName)}
          onClose={() => setPreviewOpen(false)}
        />
      )}
    </div>
  );
};
