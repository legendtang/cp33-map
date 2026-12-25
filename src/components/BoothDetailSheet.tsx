import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  Gift,
  Loader2,
  MapPin,
  Plus,
  Route,
  Search,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import type { ActivityItem, CompactBooth, LiveWork, SectionInfo } from '../types';
import { HALL_BY_KEY, translateBoothCode } from '../lib/venue';

interface BoothDetailSheetProps {
  booth: CompactBooth;
  section: SectionInfo;
  activities: ActivityItem[];
  inRoute: boolean;
  onClose: () => void;
  onToggleRoute: (booth: CompactBooth) => void;
  onLocateOnMap: (booth: CompactBooth) => void;
  onFilterSection: (sectionRaw: string) => void;
}

const worksCache = new Map<string, { total: number; works: LiveWork[]; error?: string }>();

export const BoothDetailSheet: React.FC<BoothDetailSheetProps> = ({
  booth,
  section,
  activities,
  inRoute,
  onClose,
  onToggleRoute,
  onLocateOnMap,
  onFilterSection,
}) => {
  const [loading, setLoading] = useState(false);
  const [works, setWorks] = useState<LiveWork[]>([]);
  const [totalWorks, setTotalWorks] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [workFilter, setWorkFilter] = useState('');

  const hallMeta = HALL_BY_KEY[booth.h];
  const plainPos = translateBoothCode(booth.c, booth.h);

  const boothActivities = useMemo(
    () => activities.filter((a) => a.booths.includes(booth.c)),
    [activities, booth.c]
  );

  useEffect(() => {
    setWorkFilter('');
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
          // Direct Vite dev proxy fallback shape from allcpp allBenZi.do
          const rows = data.result.rows;
          const list: LiveWork[] = rows.map((r: any) => ({
            id: r.doujinshiID ?? 0,
            name: String(r.name || '').trim(),
            type: String(r.typeName || '').trim(),
            theme: String(r.themeAlias || '').trim(),
            tags: String(r.tag || '').split('|').map((t: string) => t.trim()).filter(Boolean),
            intro: String(r.intro || '').trim().slice(0, 220),
            cover: r.coverPicUrl || '',
            saleStatus: r.saleStatus ?? null,
            authors: Array.isArray(r.authorList) ? r.authorList.map((a: any) => String(a?.name || '').trim()).filter(Boolean) : [],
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

  return (
    <div className="fixed inset-x-0 bottom-0 z-30 max-h-[78vh] md:inset-y-3 md:right-3 md:left-auto md:w-[410px] md:max-h-none flex flex-col rounded-t-2xl md:rounded-2xl border border-slate-700/90 bg-slate-900/98 shadow-2xl backdrop-blur-xl overflow-hidden">
      {/* Header */}
      <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-4 py-3 bg-slate-900">
        <div className="min-w-0">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="inline-flex items-center rounded-md bg-rose-500/20 border border-rose-500/40 px-2 py-0.5 text-sm font-black text-rose-300">
              {booth.c}
            </span>
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-xs font-medium text-slate-300">
              {hallMeta.shortLabel} · {hallMeta.direction}
            </span>
            {booth.com === 1 && (
              <span className="rounded-md bg-amber-500/20 px-2 py-0.5 text-xs font-semibold text-amber-300">
                企业展台
              </span>
            )}
          </div>
          <h3 className="mt-1.5 text-base font-bold text-white truncate">
            {booth.sn || booth.cn || booth.c}
          </h3>
          {booth.cn && booth.cn !== booth.sn && (
            <p className="text-xs text-slate-400 truncate">社团：{booth.cn}</p>
          )}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white"
          aria-label="关闭摊位详情"
        >
          <X className="h-5 w-5" />
        </button>
      </div>

      {/* Scrollable Body */}
      <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3">
        {/* Plain Chinese Location & Jargon Translation */}
        <div className="rounded-xl border border-sky-500/30 bg-sky-950/30 p-3 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-sky-300">
            <Sparkles className="h-3.5 w-3.5" />
            人话翻译（黑话秒懂）
          </div>
          <div className="text-sm font-semibold text-white">
            IP / 原作：{section.ip}
          </div>
          <div className="text-xs text-slate-300 leading-relaxed">
            {section.plain}
          </div>
          <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
            <span className="rounded bg-slate-800/90 px-2 py-0.5 text-slate-400">
              官方原专区名：{section.raw || '未标注'}
            </span>
            <button
              type="button"
              onClick={() => onFilterSection(section.raw)}
              className="rounded bg-sky-500/20 px-2 py-0.5 text-sky-300 hover:bg-sky-500/30 font-medium"
            >
              高亮同区 {section.count} 摊
            </button>
          </div>
        </div>

        {/* Exact Position Guide */}
        <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 text-xs text-slate-300 space-y-1">
          <div className="flex items-center gap-1.5 font-semibold text-slate-100">
            <MapPin className="h-3.5 w-3.5 text-emerald-400" />
            人话位置坐标
          </div>
          <p className="text-slate-200">{plainPos}</p>
          <p className="text-slate-400">所在翼：{hallMeta.wing}（{hallMeta.highlights}）</p>
        </div>

        {/* Official Stamp / Postage Activities on this booth */}
        {boothActivities.length > 0 && (
          <div className="rounded-xl border border-amber-500/40 bg-amber-950/30 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
              <Gift className="h-3.5 w-3.5" />
              此摊位有官方打卡活动！
            </div>
            {boothActivities.map((a, i) => (
              <div key={i} className="text-xs text-amber-100/90 space-y-0.5 border-t border-amber-500/20 pt-1.5 first:border-0 first:pt-0">
                <div className="font-semibold">
                  [{a.kind === 'postage' ? 'NFC回忆邮票' : a.kind === 'enterpriseStamp' ? '企业集章' : '同人集章'}] {a.title}
                </div>
                <div className="text-amber-200/80">条件：{a.condition}</div>
                {a.reward && <div className="text-emerald-300">奖品：{a.reward}</div>}
              </div>
            ))}
          </div>
        )}

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => onToggleRoute(booth)}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-xs font-bold transition ${
              inRoute
                ? 'bg-rose-500/20 border border-rose-500/50 text-rose-200 hover:bg-rose-500/30'
                : 'bg-sky-500 text-slate-950 hover:bg-sky-400'
            }`}
          >
            {inRoute ? <Trash2 className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
            {inRoute ? '移出我的路线' : '加入逛展路线'}
          </button>
          <button
            type="button"
            onClick={() => onLocateOnMap(booth)}
            className="flex items-center justify-center gap-1.5 rounded-xl border border-slate-700 bg-slate-800 px-3 py-2 text-xs font-semibold text-slate-100 hover:border-sky-400 hover:text-sky-300"
          >
            <Route className="h-3.5 w-3.5" />
            单馆精图定位
          </button>
        </div>

        {/* Real-time CPP Publications / Goods List */}
        <div className="space-y-2 pt-1">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 text-xs font-bold text-slate-100">
              <BookOpen className="h-3.5 w-3.5 text-sky-400" />
              社团刊物 / 制品清单
              {totalWorks > 0 && (
                <span className="rounded-full bg-slate-800 px-1.5 py-0.5 text-[10px] text-sky-300">
                  共 {totalWorks} 件
                </span>
              )}
            </div>
            {booth.cid && (
              <a
                href={`https://www.allcpp.cn/c/${booth.cid}.do`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 text-[11px] text-sky-400 hover:underline"
              >
                CPP社团页
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
          </div>

          {works.length > 4 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-slate-500" />
              <input
                type="text"
                value={workFilter}
                onChange={(e) => setWorkFilter(e.target.value)}
                placeholder="筛选本摊刊物名 / 类型(如无料、徽章、漫画)..."
                className="w-full rounded-lg border border-slate-700 bg-slate-950 pl-8 pr-3 py-1.5 text-xs text-slate-100 placeholder:text-slate-500 focus:border-sky-500 focus:outline-none"
              />
            </div>
          )}

          {loading ? (
            <div className="flex items-center justify-center gap-2 rounded-xl border border-slate-800 bg-slate-950/50 py-6 text-xs text-slate-400">
              <Loader2 className="h-4 w-4 animate-spin text-sky-400" />
              正在从 CPP 公开接口拉取该社团刊物…
            </div>
          ) : !booth.cid ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
              该摊位为企业/官方特装展位，无个人同人社团 ID，请现场查看官方活动或上方打卡信息。
            </div>
          ) : error ? (
            <div className="rounded-xl border border-amber-500/30 bg-amber-950/20 p-3 text-xs text-amber-200">
              {error}
            </div>
          ) : filteredWorks.length === 0 ? (
            <div className="rounded-xl border border-slate-800 bg-slate-950/50 p-3 text-xs text-slate-400">
              {works.length === 0 ? '该社团在 CPP 暂未公开登记刊物，可能为现场摊宣或寄售摊。' : '没有匹配的摊内刊物。'}
            </div>
          ) : (
            <div className="space-y-2">
              {filteredWorks.map((w) => (
                <a
                  key={w.id || w.name}
                  href={w.cppUrl || `https://www.allcpp.cn/c/${booth.cid}.do`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex gap-2.5 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 hover:border-sky-500/50 transition"
                >
                  {w.cover ? (
                    <img
                      src={w.cover}
                      alt={w.name}
                      loading="lazy"
                      className="h-16 w-14 shrink-0 rounded-lg object-cover bg-slate-800"
                    />
                  ) : (
                    <div className="flex h-16 w-14 shrink-0 items-center justify-center rounded-lg bg-slate-800 text-[10px] text-slate-500">
                      无封面
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="text-xs font-bold text-slate-100 line-clamp-2">{w.name}</div>
                    <div className="flex flex-wrap gap-1">
                      {w.type && (
                        <span className="rounded bg-indigo-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-300">
                          {w.type}
                        </span>
                      )}
                      {w.theme && (
                        <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                          原作：{w.theme}
                        </span>
                      )}
                    </div>
                    {w.tags.length > 0 && (
                      <div className="truncate text-[10px] text-slate-400">
                        #{w.tags.slice(0, 5).join(' #')}
                      </div>
                    )}
                  </div>
                </a>
              ))}
              <p className="text-[10px] text-slate-500 leading-relaxed">
                数据说明：以上刊物来自 CPP 公开接口 `allBenZi.do`（该社团历次及本届参展记录；CP33 精确分展接口需实名登录，现场现货与价格请以摊主为准）。
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
