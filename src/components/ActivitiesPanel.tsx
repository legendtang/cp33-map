import React, { useMemo, useState } from 'react';
import { Gift, MapPin, Plus, Search } from 'lucide-react';
import type { ActivityItem, CompactBooth } from '../types';
import { normalizeQuery } from '../lib/jargon';

interface ActivitiesPanelProps {
  activities: ActivityItem[];
  boothByCode: Map<string, CompactBooth>;
  onLocateBooth: (booth: CompactBooth) => void;
  onAddBoothToRoute: (booth: CompactBooth) => void;
}

export const ActivitiesPanel: React.FC<ActivitiesPanelProps> = ({
  activities,
  boothByCode,
  onLocateBooth,
  onAddBoothToRoute,
}) => {
  const [kind, setKind] = useState<'all' | ActivityItem['kind']>('all');
  const [q, setQ] = useState('');

  const filtered = useMemo(() => {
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
          CP33 官方打卡福利速览
        </div>
        <div>• <b>大会集章</b>：满 30 个章（肆馆无差别同人站必盖）→ 去 <b>2.1 馆官方咨询台</b> 抽奖。</div>
        <div>• <b>NFC 回忆邮票</b>：贴手机 NFC 点亮，满 25 张于 10:00-15:00 去 <b>肆馆无差别同人站旁</b> 换 CP33 限定冰箱贴。</div>
      </div>

      <div className="grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1 border border-slate-200 text-[11px] font-bold dark:bg-slate-800 dark:border-slate-700">
        {[
          { k: 'all', label: `全部(${activities.length})` },
          { k: 'enterpriseStamp', label: '企业集章' },
          { k: 'doujinStamp', label: '同人集章' },
          { k: 'postage', label: 'NFC邮票' },
        ].map((t) => (
          <button
            key={t.k}
            type="button"
            onClick={() => setKind(t.k as any)}
            className={`rounded-lg py-1.5 transition ${
              kind === t.k
                ? 'bg-amber-500 text-white shadow-xs dark:bg-amber-400 dark:text-slate-950'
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
          placeholder="搜企业/街道名、摊位号、奖品或盖章条件..."
          className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-amber-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
        />
      </div>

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
    </div>
  );
};
