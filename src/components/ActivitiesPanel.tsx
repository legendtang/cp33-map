import React, { useMemo, useState } from 'react';
import { BookOpen, CalendarClock, ExternalLink, Gift, MapPin, Plus, Search } from 'lucide-react';
import type { ActivityItem, CommercialExtraData, CompactBooth, Cp33SamplesData } from '../types';
import { normalizeQuery } from '../lib/jargon';
import { optimizeCoverThumb } from '../lib/imageUrl';

interface ActivitiesPanelProps {
  activities: ActivityItem[];
  commercialExtra?: CommercialExtraData | null;
  cp33Samples?: Cp33SamplesData | null;
  boothByCode: Map<string, CompactBooth>;
  onLocateBooth: (booth: CompactBooth) => void;
  onAddBoothToRoute: (booth: CompactBooth) => void;
  onOpenComicPreview?: () => void;
}

type ActivityTab = 'all' | 'booking' | ActivityItem['kind'];

export const ActivitiesPanel: React.FC<ActivitiesPanelProps> = ({
  activities,
  commercialExtra,
  cp33Samples,
  boothByCode,
  onLocateBooth,
  onAddBoothToRoute,
  onOpenComicPreview,
}) => {
  const [kind, setKind] = useState<ActivityTab>('all');
  const [q, setQ] = useState('');

  const bookingGroups = useMemo(() => {
    if (!commercialExtra?.bookingsByBooth) return [];
    return Object.values(commercialExtra.bookingsByBooth).sort((a, b) =>
      (a.boothCode || a.locationRaw).localeCompare(b.boothCode || b.locationRaw)
    );
  }, [commercialExtra]);

  const filteredBookings = useMemo(() => {
    const nq = normalizeQuery(q);
    return bookingGroups.filter((g) => {
      if (!nq) return true;
      return (
        normalizeQuery(g.boothCode).includes(nq) ||
        normalizeQuery(g.locationRaw).includes(nq) ||
        g.projects.some((p) => normalizeQuery(p).includes(nq)) ||
        g.sessions.some(
          (s) =>
            normalizeQuery(s.boothName).includes(nq) ||
            normalizeQuery(s.detail).includes(nq) ||
            s.tags.some((t) => normalizeQuery(t).includes(nq))
        )
      );
    });
  }, [bookingGroups, q]);

  const filtered = useMemo(() => {
    if (kind === 'booking') return [];
    const nq = normalizeQuery(q);
    return activities.filter((a) => {
      if (kind !== 'all' && a.kind !== kind) return false;
      if (!nq) return true;
      return (
        normalizeQuery(a.title).includes(nq) ||
        normalizeQuery(a.condition).includes(nq) ||
        normalizeQuery(a.reward || '').includes(nq) ||
        a.booths.some((b) => normalizeQuery(b).includes(nq))
      );
    });
  }, [activities, kind, q]);

  return (
    <div className="space-y-3 pb-8">
      <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-[11px] text-amber-950/90 space-y-1 dark:border-amber-500/30 dark:bg-amber-950/25 dark:text-amber-100/90">
        <div className="font-bold text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
          <Gift className="h-3.5 w-3.5" />
          CP33 官方打卡福利 & 企业展台预约速览
        </div>
        <div>• <b>大会集章</b>：满 30 个章（肆馆无差别同人站必盖）→ 去 <b>2.1 馆官方咨询台</b> 抽奖。</div>
        <div>• <b>NFC 回忆邮票</b>：贴手机 NFC 点亮，满 25 张于 10:00-15:00 去 <b>肆馆无差别同人站旁</b> 换 CP33 限定冰箱贴。</div>
        {bookingGroups.length > 0 && (
          <div>
            • <b>企业展台互动预约</b>：已同步 CPP 官方预约中心 <b>{bookingGroups.length} 个企业展台 / {commercialExtra?.totalSessions || 0} 场</b> 活动排期。
          </div>
        )}
      </div>

      {cp33Samples && cp33Samples.totalWorks > 0 && onOpenComicPreview && (
        <button
          type="button"
          onClick={onOpenComicPreview}
          className="flex w-full items-center justify-between gap-2 rounded-xl border border-cyan-300 bg-gradient-to-r from-cyan-50 to-sky-50 px-3 py-2.5 text-left transition hover:border-cyan-500 hover:shadow-xs dark:border-cyan-500/40 dark:from-cyan-950/40 dark:to-sky-950/30"
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-xs font-black text-cyan-900 dark:text-cyan-200">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-cyan-600 dark:text-cyan-400" />
              CP33 原创漫画剧情抢先看
            </div>
            <div className="text-[10px] text-cyan-800/80 dark:text-cyan-300/80 mt-0.5">
              {cp33Samples.totalWorks} 部参展原创漫画 · {(cp33Samples.totalPages || 0).toLocaleString()} 页完整条漫/翻页试阅 · 直达摊位
            </div>
          </div>
          <span className="shrink-0 rounded-lg bg-cyan-600 px-2.5 py-1 text-[11px] font-bold text-white">
            立即阅读
          </span>
        </button>
      )}

      <div className="grid grid-cols-5 gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200 text-[10px] font-bold dark:bg-slate-800 dark:border-slate-700">
        {[
          { k: 'all', label: `全部` },
          { k: 'booking', label: `企业预约(${bookingGroups.length})` },
          { k: 'enterpriseStamp', label: '企业集章' },
          { k: 'doujinStamp', label: '同人集章' },
          { k: 'postage', label: 'NFC邮票' },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setKind(t.k as ActivityTab)}
            className={`rounded-lg py-1.5 px-0.5 transition truncate ${
              kind === t.k
                ? 'bg-amber-400 text-slate-950 shadow-xs'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="搜企业/街道名、嘉宾、摊位号、奖品或盖章条件..."
          className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
        />
      </div>

      {/* Commercial Booth Interactive Bookings Section */}
      {(kind === 'booking' || kind === 'all') && filteredBookings.length > 0 && (
        <div className="space-y-2">
          {kind === 'all' && (
            <div className="flex items-center justify-between text-[11px] font-bold text-violet-700 dark:text-violet-300 px-0.5">
              <span className="inline-flex items-center gap-1">
                <CalendarClock className="h-3.5 w-3.5" />
                企业展台官方互动预约（{filteredBookings.length} 展台）
              </span>
              <a
                href="https://cp.allcpp.cn/mobile/event/appointment?eventMainId=7454"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-0.5 text-[10px] hover:underline"
              >
                CPP 预约中心
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
          {filteredBookings.map((g) => {
            const booth = g.boothCode ? boothByCode.get(g.boothCode.toUpperCase()) : undefined;
            const d1 = g.sessions.filter((s) => s.group.toUpperCase().includes('DAY1')).length;
            const d2 = g.sessions.filter((s) => s.group.toUpperCase().includes('DAY2')).length;
            const guestNames = Array.from(new Set(g.sessions.map((s) => s.boothName).filter(Boolean)));
            const firstCover = g.covers[0] || g.sessions[0]?.cover || '';
            return (
              <div
                key={g.boothCode || g.locationRaw}
                className="rounded-xl border border-violet-200 bg-violet-50/50 p-3 space-y-2 shadow-xs dark:border-violet-500/35 dark:bg-violet-950/20"
              >
                <div className="flex gap-2.5">
                  {firstCover && (
                    <img
                      src={optimizeCoverThumb(firstCover)}
                      alt={g.projects[0] || g.boothCode}
                      loading="lazy"
                      className="h-16 w-12 shrink-0 rounded-lg object-cover bg-slate-100 border border-violet-200/70 dark:border-violet-500/30 dark:bg-slate-800"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <div className="text-xs font-bold text-slate-900 dark:text-white leading-snug">
                        {g.projects.join(' / ') || booth?.sn || g.locationRaw}
                      </div>
                      <span className="shrink-0 rounded bg-violet-600 px-1.5 py-0.5 text-[10px] font-bold text-white">
                        企业预约
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1 text-[10px]">
                      {d1 > 0 && (
                        <span className="rounded bg-white px-1.5 py-0.5 font-semibold text-violet-700 border border-violet-200 dark:bg-slate-800 dark:border-violet-500/30 dark:text-violet-300">
                          DAY1 · {d1} 场
                        </span>
                      )}
                      {d2 > 0 && (
                        <span className="rounded bg-white px-1.5 py-0.5 font-semibold text-emerald-700 border border-emerald-200 dark:bg-slate-800 dark:border-emerald-500/30 dark:text-emerald-300">
                          DAY2 · {d2} 场
                        </span>
                      )}
                    </div>
                    {guestNames.length > 0 && (
                      <div className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2">
                        场次/角色：{guestNames.slice(0, 8).join('、')}
                        {guestNames.length > 8 ? ` 等 ${guestNames.length} 项` : ''}
                      </div>
                    )}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 flex-wrap pt-0.5">
                  <div className="inline-flex items-center rounded-lg border border-violet-200 bg-white overflow-hidden dark:border-violet-500/40 dark:bg-slate-900">
                    <button
                      type="button"
                      disabled={!booth}
                      onClick={() => booth && onLocateBooth(booth)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-violet-700 hover:bg-violet-50 disabled:opacity-50 dark:text-violet-300 dark:hover:bg-slate-800"
                    >
                      <MapPin className="h-3 w-3" />
                      {g.boothCode || g.locationRaw}
                      {booth?.sn ? ` · ${booth.sn}` : ''}
                    </button>
                    {booth && (
                      <button
                        type="button"
                        onClick={() => onAddBoothToRoute(booth)}
                        className="border-l border-violet-200 px-1.5 py-1 text-emerald-700 hover:bg-emerald-100 dark:border-violet-500/40 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                        title="加入逛展路线"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    )}
                  </div>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    点摊位号查看全部 {g.sessions.length} 场明细与海报
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {kind !== 'booking' && (
        <div className="space-y-2">
          {filtered.slice(0, 120).map((a, idx) => (
            <div
              key={`${a.kind}-${a.title}-${idx}`}
              className="rounded-xl border border-slate-200 bg-white p-3 space-y-1.5 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/65"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="text-xs font-bold text-slate-900 dark:text-white">{a.title}</div>
                <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:bg-slate-700 dark:text-amber-300">
                  {a.kind === 'enterpriseStamp' ? '企业集章' : a.kind === 'doujinStamp' ? '同人集章' : 'NFC邮票'}
                </span>
              </div>
              <div className="text-[11px] text-slate-600 dark:text-slate-300 leading-relaxed">条件：{a.condition}</div>
              {a.reward && <div className="text-[11px] text-emerald-700 dark:text-emerald-300 font-medium">奖品：{a.reward}</div>}
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {a.booths.map((code) => {
                  const booth = boothByCode.get(code.toUpperCase());
                  return (
                    <div
                      key={code}
                      className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden dark:border-slate-700 dark:bg-slate-900"
                    >
                      <button
                        type="button"
                        disabled={!booth}
                        onClick={() => booth && onLocateBooth(booth)}
                        className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-bold text-sky-700 hover:bg-sky-50 disabled:opacity-50 dark:text-sky-300 dark:hover:bg-slate-800"
                      >
                        <MapPin className="h-3 w-3" />
                        {code}
                      </button>
                      {booth && (
                        <button
                          type="button"
                          onClick={() => onAddBoothToRoute(booth)}
                          className="border-l border-slate-200 px-1.5 py-1 text-emerald-700 hover:bg-emerald-100 dark:border-slate-700 dark:text-emerald-300 dark:hover:bg-emerald-500/20"
                          title="加入逛展路线"
                        >
                          <Plus className="h-3 w-3" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
