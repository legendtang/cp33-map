import React, { useMemo, useState } from 'react';
import { BookMarked, MapPin, Search } from 'lucide-react';
import type { HallKey, SectionInfo } from '../types';
import { GENERAL_JARGON, normalizeQuery } from '../lib/jargon';
import { isSyntheticSectionRaw } from '../lib/ipCatalog';
import { HALL_BY_KEY } from '../lib/venue';

interface JargonGlossaryProps {
  sections: SectionInfo[];
  onPickSection: (sec: SectionInfo, sectionIndex: number) => void;
}

export const JargonGlossary: React.FC<JargonGlossaryProps> = ({ sections, onPickSection }) => {
  const [subTab, setSubTab] = useState<'sections' | 'basics'>('sections');
  const [q, setQ] = useState('');

  const filteredSections = useMemo(() => {
    const nq = normalizeQuery(q);
    const indexed = sections
      .map((s, index) => ({ s, index }))
      .filter(({ s }) => !isSyntheticSectionRaw(s.raw) && s.count > 0);
    if (!nq) {
      return indexed
        .slice()
        .sort((a, b) => {
          const aCryptic = !a.s.ip.includes(a.s.raw.split('-')[0]) ? 1 : 0;
          const bCryptic = !b.s.ip.includes(b.s.raw.split('-')[0]) ? 1 : 0;
          if (aCryptic !== bCryptic) return bCryptic - aCryptic;
          return b.s.count - a.s.count;
        })
        .slice(0, 140);
    }
    return indexed
      .filter(
        ({ s }) =>
          normalizeQuery(s.raw).includes(nq) ||
          normalizeQuery(s.ip).includes(nq) ||
          normalizeQuery(s.plain).includes(nq) ||
          s.aliases.some((a) => normalizeQuery(a).includes(nq))
      )
      .slice(0, 140);
  }, [sections, q]);

  const filteredBasics = useMemo(() => {
    const nq = normalizeQuery(q);
    if (!nq) return GENERAL_JARGON;
    return GENERAL_JARGON.filter(
      (t) =>
        normalizeQuery(t.term).includes(nq) ||
        normalizeQuery(t.meaning).includes(nq) ||
        normalizeQuery(t.category).includes(nq)
    );
  }, [q]);

  return (
    <div className="space-y-3 pb-8">
      <div className="flex gap-1.5 rounded-xl bg-slate-100 p-1 border border-slate-200 dark:bg-slate-800 dark:border-slate-700">
        <button
          type="button"
          onClick={() => setSubTab('sections')}
          className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
            subTab === 'sections'
              ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          535个专区黑话翻译
        </button>
        <button
          type="button"
          onClick={() => setSubTab('basics')}
          className={`flex-1 rounded-lg py-1.5 text-xs font-bold transition ${
            subTab === 'basics'
              ? 'bg-sky-600 text-white shadow-xs dark:bg-sky-500 dark:text-slate-950'
              : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white'
          }`}
        >
          漫展通用黑话百科
        </button>
      </div>

      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            subTab === 'sections'
              ? '输入看不懂的黑话（如 啤酒烧烤、百年老店、罗德岛、厄敌）或真实 IP...'
              : '搜漫展术语（如 无料、吧唧、切了、壹贰叁、甲乙丙）...'
          }
          className="w-full rounded-xl border border-slate-300 bg-white pl-9 pr-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-sky-500 focus:outline-none dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-100"
        />
      </div>

      {subTab === 'sections' ? (
        <div className="space-y-2">
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            优先展示最容易让人一头雾水的黑话专区（全部经 CPP 官方库实测核对），点任意条目可直接在地图高亮并筛选该专区：
          </p>
          {filteredSections.map(({ s, index }) => (
            <button
              key={s.raw}
              type="button"
              onClick={() => onPickSection(s, index)}
              className="w-full text-left rounded-xl border border-slate-200 bg-white p-3 hover:border-sky-400 transition space-y-1.5 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/65 dark:hover:border-sky-500/60"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-mono text-amber-700 dark:text-amber-300/90 break-all">
                    原黑话：{s.raw}
                  </div>
                  <div className="mt-0.5 text-sm font-bold text-slate-900 dark:text-white">
                    → {s.ip}
                  </div>
                </div>
                <span className="shrink-0 rounded-full bg-sky-100 px-2 py-0.5 text-[11px] font-bold text-sky-800 dark:bg-slate-700 dark:text-sky-300">
                  {s.count} 摊
                </span>
              </div>
              <div className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">{s.plain}</div>
              <div className="flex flex-wrap items-center gap-1.5 pt-0.5 text-[10px]">
                {s.halls.map((h: HallKey) => (
                  <span
                    key={h}
                    className="inline-flex items-center gap-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-slate-700 dark:bg-slate-700 dark:text-slate-200"
                  >
                    <MapPin className="h-2.5 w-2.5 text-emerald-600 dark:text-emerald-400" />
                    {HALL_BY_KEY[h].shortLabel}({h})
                  </span>
                ))}
                {s.verifiedThemes.length > 0 && (
                  <span className="text-slate-400 truncate">
                    相关作品：{s.verifiedThemes.slice(0, 3).join(' / ')}
                  </span>
                )}
              </div>
            </button>
          ))}
        </div>
      ) : (
        <div className="space-y-2">
          {filteredBasics.map((item) => (
            <div
              key={item.term}
              className="rounded-xl border border-slate-200 bg-white p-3 space-y-1 shadow-xs dark:border-slate-700/80 dark:bg-slate-800/65"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-sm font-bold text-sky-700 dark:text-sky-300">
                  <BookMarked className="h-3.5 w-3.5" />
                  {item.term}
                </span>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[10px] text-slate-500 dark:bg-slate-700 dark:text-slate-300">
                  {item.category}
                </span>
              </div>
              <p className="text-xs text-slate-700 dark:text-slate-200 leading-relaxed">{item.meaning}</p>
              {item.example && (
                <p className="text-[11px] text-amber-700 dark:text-amber-300/90">例：{item.example}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};
