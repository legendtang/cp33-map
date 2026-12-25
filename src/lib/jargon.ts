import type { CompactBooth, HallKey, JargonTerm, SectionInfo } from '../types';

export const GENERAL_JARGON: JargonTerm[] = [
  {
    term: '壹 / 贰 / 叁 / 肆 / 伍 / 陆 / 捌',
    meaning: '就是国家会展中心的 1.1馆、2.1馆、3.1馆、4.1馆、5.1馆、6.1馆、8.1馆（全部在一层 .1H）。其中 1/2/3/4/8 是同人馆，5/6 是企业商展馆，7.1馆本届用作常服普票安检缓冲区。',
    category: '展馆与摊位号',
    example: '「捌辛78」= 8.1馆 · 辛排 · 第78号摊',
  },
  {
    term: '甲 / 乙 / 丙 / 丁 / 戊 / 己 / 庚 / 辛',
    meaning: '因为单馆排数超过 26 个英文字母（A–Z 不够用），Z 排之后继续用天干「甲乙丙丁戊己庚辛壬癸」编号，排在馆的另一侧。',
    category: '展馆与摊位号',
    example: 'A→Z 走完后紧接着就是甲、乙、丙…',
  },
  {
    term: '创摊 / 游区',
    meaning: '「创摊」（创001等）是 1.1馆的个人原创插画/画师摊；「游区」（游01等）是 1.1馆的独立游戏/原创游戏试玩区。',
    category: '展馆与摊位号',
  },
  {
    term: 'CPS / CPB / CPA',
    meaning: '企业官方商展展位代码（5.1馆与6.1馆），S 一般是大型特装展台，A/B 是标准品牌展台，通常有官方打卡领周边/集章活动。',
    category: '展馆与摊位号',
    example: 'CPS45 = 5.1/6.1馆的第五人格官方展台',
  },
  {
    term: '本子 / 刊物 / 个人志 / 合志 / 再录本',
    meaning: '同人实体出版物（漫画本、小说本、插画集）。个人志=单人创作；合志=多位作者合集；再录本=把以前画过的作品重新结集印刷。',
    category: '刊物与周边',
  },
  {
    term: '无料 / 交换无料 / 自证',
    meaning: '「无料」来自日语「無料」，即摊主免费赠送的明信片、小卡、贴纸、折页。领无料常需要「自证」（证明你真的喜欢该 IP/CP，如出示游戏界面、回答角色名或喊一句口令），或用自己的无料互相交换。',
    category: '刊物与周边',
  },
  {
    term: '谷子 / 吧唧 / 立牌 / 流麻 / 色纸 / Set',
    meaning: '「谷子」= Goods（周边）；「吧唧」= Badge（马口铁徽章）；「流麻」= 亚克力流沙麻将摆件；「色纸」= 厚卡纸签名画板；「Set」= 打包套装（一套买齐）。',
    category: '刊物与周边',
  },
  {
    term: '制品 / 场贩 / 通贩 / 寄售 / 场取',
    meaning: '「制品」= 周边+刊物统称；「场贩」= 只在展会现场卖；「通贩」= 淘宝/微店线上卖；「寄售」= 摊主代卖其他创作者的作品；「场取」= 提前网上付款，展会现场报暗号取货。',
    category: '买本与社团',
  },
  {
    term: '切了 / 完售 / 摊宣 / 排单 / CPP',
    meaning: '「切了」= 卖光了（品切）；「摊宣」= 摊主展前发的商品清单宣传图；「CPP」= 无差别同人站（官方买票、查摊、收藏想要清单的 App/网站）。',
    category: '买本与社团',
  },
  {
    term: '专区 / 街道 / 街委摊',
    meaning: '「专区」= 同一部作品的同人摊集中区域；「街道」= 细分到某个角色或某对 CP 的连片主题摊位（常有联合展板和打卡盖章）；「街委摊」= 街道主办摊，通常在这里领邮票、盖章。',
    category: 'CP与街道黑话',
  },
  {
    term: 'CP 左右位 / 中心向 / 无差 / 骨科',
    meaning: 'CP 名中排在前面的为「左位（攻）」，后面为「右位（受）」，如「厄敌」=白厄×万敌，「叶右」=叶修在右位（受向）；「无差」=不限攻受；「中心向」=以单个角色为主角不限定恋爱关系。',
    category: 'CP与街道黑话',
  },
  {
    term: 'OC（原创角色） / 史同',
    meaning: '「OC」= Original Character（画师自己原创的角色，不是现有动漫游戏）；「史同」= 历史人物同人（如三国、唐宋等历史题材）。',
    category: 'CP与街道黑话',
  },
  {
    term: '强实名 / 缓冲区 / 7.1馆',
    meaning: 'CP33 必须带本人身份证原件+刷脸进场，票不能转让。常服普票会先进入 7.1 馆（非展馆）作为室内安检与分流缓冲区，VIP 票从 1/2 馆之间免缓冲区直接进馆。',
    category: '入场与现场',
  },
  {
    term: '大会集章 / NFC 回忆邮票',
    meaning: '大会集章：集满 30 个章（含肆馆无差别同人站必盖）去 2.1 馆咨询台抽奖；回忆邮票：贴手机 NFC 点亮，集满 25 张在每日 10:00-15:00 去肆馆无差别同人站旁换 CP33 限定冰箱贴。',
    category: '入场与现场',
  },
];

const ARABIC_TO_HALL: Record<string, HallKey> = {
  '1': '壹',
  '2': '贰',
  '3': '叁',
  '4': '肆',
  '5': '伍',
  '6': '陆',
  '8': '捌',
};

export function normalizeQuery(q: string): string {
  return q
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s·•・:：\-_/（）()【】\[\]《》「」!！?？]+/g, '');
}

/** Convert user-friendly booth code like "8馆辛78" or "8h辛78" or "1a01" -> normalized "捌辛78" / "壹a01" */
export function expandUserBoothQuery(raw: string): string[] {
  const base = normalizeQuery(raw);
  if (!base) return [];
  const out = new Set<string>([base]);
  const m = raw.trim().match(/^([1234568])(?:\.1)?(?:馆|号馆|h|H)?\s*([A-Za-z甲乙丙丁戊己庚辛壬癸]+)?\s*(\d+)?$/);
  if (m) {
    const hall = ARABIC_TO_HALL[m[1]];
    if (hall) {
      out.add(normalizeQuery(`${hall}${m[2] || ''}${m[3] || ''}`));
    }
  }
  return Array.from(out);
}

export interface SearchResults {
  sections: Array<{ index: number; section: SectionInfo; score: number; matchedReason: string }>;
  booths: Array<{ booth: CompactBooth; section: SectionInfo; score: number; matchedReason: string }>;
  works: Array<{
    id: number;
    name: string;
    type: string;
    theme: string;
    tag: string;
    circleId: string;
    sectionIndex: number;
    section: SectionInfo;
    booth?: CompactBooth;
  }>;
}

export interface SearchIndex {
  sectionNorms: Array<{
    raw: string;
    ip: string;
    ipCore: string;
    plain: string;
    aliases: string[];
    primaryTheme: string;
    themes: string[];
    tags: string[];
    cat: string;
  }>;
  boothNorms: Array<{
    code: string;
    shop: string;
    circle: string;
  }>;
  boothByCircle: Map<string, CompactBooth>;
  boothByCode: Map<string, CompactBooth>;
}

export function buildSearchIndex(sections: SectionInfo[], booths: CompactBooth[]): SearchIndex {
  const sectionNorms = sections.map((s) => {
    const core = s.ip.replace(/（[^）]*）|\([^)]*\)/g, '');
    return {
      raw: normalizeQuery(s.raw),
      ip: normalizeQuery(s.ip),
      ipCore: normalizeQuery(core),
      plain: normalizeQuery(s.plain),
      aliases: s.aliases.map(normalizeQuery).filter(Boolean),
      primaryTheme: s.verifiedThemes[0] ? normalizeQuery(s.verifiedThemes[0]) : '',
      themes: s.verifiedThemes.map(normalizeQuery).filter(Boolean),
      tags: s.verifiedTags.map(normalizeQuery).filter(Boolean),
      cat: normalizeQuery(s.cat),
    };
  });

  const boothByCircle = new Map<string, CompactBooth>();
  const boothByCode = new Map<string, CompactBooth>();
  const boothNorms = booths.map((b) => {
    if (b.cid && !boothByCircle.has(b.cid)) {
      boothByCircle.set(b.cid, b);
    }
    boothByCode.set(b.c.toUpperCase(), b);
    return {
      code: normalizeQuery(b.c),
      shop: normalizeQuery(b.sn),
      circle: normalizeQuery(b.cn),
    };
  });

  return { sectionNorms, boothNorms, boothByCircle, boothByCode };
}

export function runSearch(
  rawQuery: string,
  sections: SectionInfo[],
  booths: CompactBooth[],
  idx: SearchIndex,
  hallFilter: HallKey | 'ALL' = 'ALL'
): SearchResults {
  const q = normalizeQuery(rawQuery);
  if (!q) {
    return { sections: [], booths: [], works: [] };
  }
  const boothQueries = expandUserBoothQuery(rawQuery);

  // 1. Match sections (IPs, jargon, aliases, verified CPP themes & tags)
  const matchedSections: SearchResults['sections'] = [];
  const matchedSectionScore = new Map<number, number>();

  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    if (hallFilter !== 'ALL' && !s.halls.includes(hallFilter)) continue;
    const n = idx.sectionNorms[i];
    let score = 0;
    let reason = '';

    if (n.ipCore === q || n.ip === q || n.raw === q) {
      score = 160;
      reason = '精确匹配 IP / 专区';
    } else if (n.ipCore.includes(q) || n.ip.includes(q)) {
      score = 140;
      reason = '匹配人话 IP 名';
    } else if (n.raw.includes(q)) {
      score = 132;
      reason = '匹配官方黑话专区名';
    } else if (n.plain.includes(q)) {
      score = 118;
      reason = '匹配黑话解释 / CP 名';
    } else if (n.primaryTheme && (n.primaryTheme === q || n.primaryTheme.includes(q))) {
      score = 104;
      reason = '匹配 CPP 主原作标签';
    } else if (n.aliases.some((a) => a === q)) {
      score = 94;
      reason = '匹配别名 / 角色词';
    } else if (n.aliases.some((a) => a.includes(q))) {
      score = 80;
      reason = '匹配别名 / 角色词';
    } else if (n.themes.some((t) => t.includes(q))) {
      score = 68;
      reason = '匹配同区跨坑作品标签';
    } else if (n.tags.some((t) => t.includes(q))) {
      score = 58;
      reason = '匹配刊物标签';
    } else if (n.cat.includes(q)) {
      score = 48;
      reason = '匹配分类';
    }

    if (score > 0) {
      // Unlabeled catch-all section shouldn't outrank dedicated IP zones
      const unlabeledPenalty = s.raw === '' ? -45 : 0;
      const finalScore = score + unlabeledPenalty + Math.min(14, Math.log10(s.count + 1) * 5);
      matchedSections.push({ index: i, section: s, score: finalScore, matchedReason: reason });
      matchedSectionScore.set(i, score + unlabeledPenalty);
    }
  }
  matchedSections.sort((a, b) => b.score - a.score || b.section.count - a.section.count);

  // 2. Match sampled publications across all sections
  const matchedWorks: SearchResults['works'] = [];
  const seenWork = new Set<number>();
  for (let i = 0; i < sections.length; i++) {
    const s = sections[i];
    if (hallFilter !== 'ALL' && !s.halls.includes(hallFilter)) continue;
    for (const w of s.samples) {
      if (seenWork.has(w.id)) continue;
      const hitName = normalizeQuery(w.name).includes(q);
      const hitTheme = normalizeQuery(w.theme).includes(q);
      const hitTag = normalizeQuery(w.tag).includes(q);
      const hitType = normalizeQuery(w.type).includes(q);
      const hitSec = (matchedSectionScore.get(i) || 0) >= 74;
      if (hitName || hitTheme || hitTag || hitType || hitSec) {
        seenWork.add(w.id);
        matchedWorks.push({
          ...w,
          sectionIndex: i,
          section: s,
          booth: idx.boothByCircle.get(w.circleId),
        });
      }
    }
  }
  // Prioritize direct work-title matches
  matchedWorks.sort((a, b) => {
    const aDirect = normalizeQuery(a.name).includes(q) ? 1 : 0;
    const bDirect = normalizeQuery(b.name).includes(q) ? 1 : 0;
    if (aDirect !== bDirect) return bDirect - aDirect;
    return b.section.count - a.section.count;
  });

  // 3. Match individual booths (booth code, shop name, circle name, or top section match)
  const matchedBooths: SearchResults['booths'] = [];
  for (let i = 0; i < booths.length; i++) {
    const b = booths[i];
    if (hallFilter !== 'ALL' && b.h !== hallFilter) continue;
    const bn = idx.boothNorms[i];
    let score = 0;
    let reason = '';

    if (boothQueries.some((bq) => bn.code === bq)) {
      score = 150;
      reason = '精确摊位号';
    } else if (boothQueries.some((bq) => bn.code.startsWith(bq))) {
      score = 115;
      reason = '摊位号前缀匹配';
    } else if (bn.shop && bn.shop.includes(q)) {
      score = 98;
      reason = '摊名匹配';
    } else if (bn.circle && bn.circle.includes(q)) {
      score = 88;
      reason = '社团名匹配';
    } else if ((matchedSectionScore.get(b.si) || 0) >= 66) {
      score = (matchedSectionScore.get(b.si) || 0) * 0.6;
      reason = '所属 IP 专区匹配';
    }

    if (score > 0) {
      matchedBooths.push({
        booth: b,
        section: sections[b.si],
        score,
        matchedReason: reason,
      });
    }
  }
  matchedBooths.sort((a, b) => b.score - a.score || a.booth.c.localeCompare(b.booth.c, 'zh-CN'));

  return {
    sections: matchedSections.slice(0, 40),
    booths: matchedBooths.slice(0, 120),
    works: matchedWorks.slice(0, 60),
  };
}

export const QUICK_IP_CHIPS = [
  { label: '明日方舟', query: '明日方舟' },
  { label: '崩铁', query: '崩铁' },
  { label: '原神', query: '原神' },
  { label: '全职高手', query: '全职高手' },
  { label: '鬼灭之刃', query: '鬼灭之刃' },
  { label: '恋与深空', query: '恋与深空' },
  { label: '第五人格', query: '第五人格' },
  { label: '燕云十六声', query: '燕云十六声' },
  { label: 'FGO/Fate', query: 'FGO' },
  { label: 'PJSK/世界计划', query: '世界计划' },
  { label: '任天堂/宝可梦', query: '任天堂' },
  { label: '银魂', query: '银魂' },
  { label: '咒术回战', query: '咒术回战' },
  { label: '代号鸢', query: '代号鸢' },
  { label: '漫威/DC', query: '欧美' },
  { label: '石纪元', query: '石纪元' },
  { label: '边狱巴士', query: '边狱巴士' },
  { label: '企业展台', query: '企业摊位' },
  { label: '原创创摊', query: '创摊' },
];
