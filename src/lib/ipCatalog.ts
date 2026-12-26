import type { CompactBooth, HallKey, SectionInfo } from '../types';
import { normalizeQuery } from './jargon';

export type BroadCategory =
  | '全部'
  | '游戏'
  | '日漫'
  | '国创与动画'
  | '小说与文学'
  | '欧美影视漫'
  | '特摄与舞台'
  | '原创与企业'
  | '虚拟与音乐'
  | '综合与其他';

export const BROAD_CATEGORIES: BroadCategory[] = [
  '全部',
  '游戏',
  '日漫',
  '国创与动画',
  '小说与文学',
  '欧美影视漫',
  '特摄与舞台',
  '原创与企业',
  '虚拟与音乐',
  '综合与其他',
];

export function mapBroadCategory(rawCat: string): BroadCategory {
  if (rawCat.includes('游戏')) return '游戏';
  if (rawCat.includes('日漫') || rawCat.includes('怀旧')) return '日漫';
  if (rawCat.includes('国创') || rawCat.includes('动画') || rawCat.includes('电影') || rawCat.includes('布袋戏'))
    return '国创与动画';
  if (rawCat.includes('小说') || rawCat.includes('韩漫') || rawCat.includes('文学') || rawCat.includes('历史'))
    return '小说与文学';
  if (rawCat.includes('欧美')) return '欧美影视漫';
  if (rawCat.includes('特摄') || rawCat.includes('舞台') || rawCat.includes('综艺') || rawCat.includes('体育'))
    return '特摄与舞台';
  if (rawCat.includes('原创') || rawCat.includes('企业') || rawCat.includes('特别') || rawCat.includes('桌游'))
    return '原创与企业';
  if (rawCat.includes('音乐') || rawCat.includes('虚拟') || rawCat.includes('偶像')) return '虚拟与音乐';
  return '综合与其他';
}

export interface IpGroup {
  /** Unique group ID = normalized plain IP name */
  id: string;
  /** Plain human-readable IP display name */
  ip: string;
  /** Broad category for clean pill filtering */
  broadCat: BroadCategory;
  /** Original raw category string */
  rawCat: string;
  /** Accent hex color */
  color: string;
  /** Total booths across all sub-sections in this IP */
  totalCount: number;
  /** Booth count per hall */
  hallCounts: Partial<Record<HallKey, number>>;
  /** Sorted hall list where this IP appears */
  halls: HallKey[];
  /** All sub-sections belonging to this IP (e.g. main zone + CP streets) */
  sections: Array<{ index: number; section: SectionInfo }>;
  /** Raw official jargon prefixes (for showing "含黑话：罗德岛") */
  rawPrefixes: string[];
  /** Combined search text for instant local filtering inside the IP directory */
  searchText: string;
}

const HALL_ORDER: HallKey[] = ['壹', '贰', '叁', '肆', '伍', '陆', '捌'];

/** True for synthetic scattered-booth sections (not official CP33 jargon zone names) */
export function isSyntheticSectionRaw(raw: string): boolean {
  const s = (raw || '').trim();
  return !s || s.startsWith('CPP实测') || s.startsWith('散摊补录');
}

/** Human-friendly sub-section chip label (e.g. "沪上下午茶", "主区", "散摊补录") */
export function formatSubSectionLabel(sec: SectionInfo): string {
  if (isSyntheticSectionRaw(sec.raw)) return '散摊补录';
  if (sec.raw.includes('-')) return sec.raw.split('-').slice(1).join('-');
  return sec.raw || '主区';
}

/** Aggregate all 535 CP33 sections into a complete browsable catalog of every IP */
export function buildIpCatalog(sections: SectionInfo[], booths: CompactBooth[]): IpGroup[] {
  // Precompute exact booth count per (sectionIndex, hall)
  const secHallCount = new Map<number, Partial<Record<HallKey, number>>>();
  for (const b of booths) {
    let map = secHallCount.get(b.si);
    if (!map) {
      map = {};
      secHallCount.set(b.si, map);
    }
    map[b.h] = (map[b.h] || 0) + 1;
  }

  const byIp = new Map<string, IpGroup>();

  sections.forEach((sec, index) => {
    const key = sec.ip || '未标注专区';
    let grp = byIp.get(key);
    if (!grp) {
      grp = {
        id: key,
        ip: key,
        broadCat: mapBroadCategory(sec.cat),
        rawCat: sec.cat,
        color: sec.color,
        totalCount: 0,
        hallCounts: {},
        halls: [],
        sections: [],
        rawPrefixes: [],
        searchText: '',
      };
      byIp.set(key, grp);
    }
    grp.totalCount += sec.count;
    grp.sections.push({ index, section: sec });

    const counts = secHallCount.get(index) || {};
    for (const h of HALL_ORDER) {
      const c = counts[h] || 0;
      if (c > 0) {
        grp.hallCounts[h] = (grp.hallCounts[h] || 0) + c;
      }
    }

    if (!isSyntheticSectionRaw(sec.raw)) {
      const prefix = sec.raw.split('-')[0].trim();
      if (prefix && !grp.rawPrefixes.includes(prefix)) {
        grp.rawPrefixes.push(prefix);
      }
    }
  });

  const groups = Array.from(byIp.values());
  for (const g of groups) {
    g.halls = HALL_ORDER.filter((h) => (g.hallCounts[h] || 0) > 0);
    g.sections.sort((a, b) => b.section.count - a.section.count);
    const terms = [
      g.ip,
      g.broadCat,
      ...g.rawPrefixes,
      ...g.sections.flatMap((x) => [x.section.raw, x.section.plain, ...x.section.aliases]),
    ];
    g.searchText = normalizeQuery(terms.join(' '));
  }

  groups.sort((a, b) => b.totalCount - a.totalCount || a.ip.localeCompare(b.ip, 'zh-CN'));
  return groups;
}

export function filterIpCatalog(
  catalog: IpGroup[],
  opts: {
    category: BroadCategory;
    hall: HallKey | 'ALL';
    filterText: string;
    sortBy: 'count' | 'name';
  }
): IpGroup[] {
  const nq = normalizeQuery(opts.filterText);
  const filtered = catalog.filter((g) => {
    if (opts.category !== '全部' && g.broadCat !== opts.category) return false;
    if (opts.hall !== 'ALL' && !(g.hallCounts[opts.hall] && g.hallCounts[opts.hall]! > 0)) return false;
    if (nq && !g.searchText.includes(nq)) return false;
    return true;
  });

  if (opts.sortBy === 'name') {
    return filtered.slice().sort((a, b) => a.ip.localeCompare(b.ip, 'zh-CN'));
  }
  if (opts.hall !== 'ALL') {
    const h = opts.hall;
    return filtered
      .slice()
      .sort((a, b) => (b.hallCounts[h] || 0) - (a.hallCounts[h] || 0) || b.totalCount - a.totalCount);
  }
  return filtered;
}
