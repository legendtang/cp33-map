import type {
  BoothPromoPost,
  BoothPromosData,
  CompactBooth,
  Cp33SamplesData,
  Cp33SampleWork,
  HallKey,
  JargonTerm,
  SectionInfo,
  ThemeAliasesData,
} from '../types';
import { resolveAllcppImageUrl } from './imageUrl';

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

const HALL_ALIAS_TO_KEY: Record<string, HallKey> = {
  '1': '壹',
  '2': '贰',
  '3': '叁',
  '4': '肆',
  '5': '伍',
  '6': '陆',
  '8': '捌',
  一: '壹',
  二: '贰',
  三: '叁',
  四: '肆',
  五: '伍',
  六: '陆',
  八: '捌',
  壹: '壹',
  贰: '贰',
  叁: '叁',
  肆: '肆',
  伍: '伍',
  陆: '陆',
  捌: '捌',
};

const HALL_SORT_ORDER: Record<HallKey, number> = {
  壹: 1,
  贰: 2,
  叁: 3,
  肆: 4,
  伍: 5,
  陆: 6,
  捌: 8,
};

const STEM_SORT_ORDER: Record<string, number> = {
  甲: 40,
  乙: 41,
  丙: 42,
  丁: 43,
  戊: 44,
  己: 45,
  庚: 46,
  辛: 47,
  壬: 48,
  癸: 49,
};

const SPECIAL_ROW_ORDER: Record<string, number> = {
  创: 60,
  游: 61,
  CPA: 70,
  CPB: 71,
  CPC: 72,
  CPG: 73,
  CPS: 74,
};

const LEADING_HALL_RE = /^[壹贰叁肆伍陆捌]/;

interface ParsedBoothSortKey {
  hallRank: number;
  rowRank: number;
  rowRaw: string;
  num: number;
  tail: string;
  raw: string;
}

const boothSortKeyCache = new Map<string, ParsedBoothSortKey>();

function getBoothSortKey(code: string, hallHint?: HallKey): ParsedBoothSortKey {
  const cacheKey = hallHint ? `${hallHint}:${code}` : code;
  const cached = boothSortKeyCache.get(cacheKey);
  if (cached) return cached;

  const hallChar = (
    LEADING_HALL_RE.test(code)
      ? code[0]
      : hallHint || (code.startsWith('创') || code.startsWith('游') ? '壹' : '')
  ) as HallKey | '';
  const hallRank = hallChar && hallChar in HALL_SORT_ORDER ? HALL_SORT_ORDER[hallChar as HallKey] : 99;
  const body = LEADING_HALL_RE.test(code) ? code.slice(1) : code;
  const m = body.match(/^([A-Za-z甲乙丙丁戊己庚辛壬癸创游]+)(\d*)(.*)$/);
  const rowRaw = (m?.[1] || body).toUpperCase();
  const num = m?.[2] ? parseInt(m[2], 10) : 0;
  const tail = m?.[3] || '';

  let rowRank = 90;
  if (rowRaw in SPECIAL_ROW_ORDER) {
    rowRank = SPECIAL_ROW_ORDER[rowRaw];
  } else if (rowRaw in STEM_SORT_ORDER) {
    rowRank = STEM_SORT_ORDER[rowRaw];
  } else if (/^[A-Z]{1,2}$/.test(rowRaw)) {
    const first = rowRaw.charCodeAt(0) - 65; // A=0..Z=25
    rowRank = 10 + first + (rowRaw.length === 2 ? 0.5 : 0);
  }

  const key: ParsedBoothSortKey = { hallRank, rowRank, rowRaw, num, tail, raw: code };
  boothSortKeyCache.set(cacheKey, key);
  return key;
}

/** Natural physical booth comparator: 壹→贰→叁→肆→伍→陆→捌, A→Z→甲乙丙丁戊己庚辛壬→创/游/CP*, numeric 01→02→16 */
export function compareBoothCode(a: CompactBooth | string, b: CompactBooth | string): number {
  const ka = typeof a === 'string' ? getBoothSortKey(a) : getBoothSortKey(a.c, a.h);
  const kb = typeof b === 'string' ? getBoothSortKey(b) : getBoothSortKey(b.c, b.h);
  if (ka.hallRank !== kb.hallRank) return ka.hallRank - kb.hallRank;
  if (ka.rowRank !== kb.rowRank) return ka.rowRank - kb.rowRank;
  if (ka.rowRaw !== kb.rowRaw) return ka.rowRaw.localeCompare(kb.rowRaw);
  if (ka.num !== kb.num) return ka.num - kb.num;
  if (ka.tail !== kb.tail) return ka.tail.localeCompare(kb.tail);
  return ka.raw.localeCompare(kb.raw);
}

export function normalizeQuery(q: string): string {
  return q
    .normalize('NFKC')
    .trim()
    .toLowerCase()
    .replace(/[\s·•・:：\-_/（）()【】\[\]《》「」!！?？]+/g, '');
}

/** Strip leading zeros after non-digits so "创1" matches "创001" and "k01" matches "k1" */
function compactDigits(norm: string): string {
  return norm.replace(/(\D)0+(\d)/g, '$1$2');
}

/** Convert user-friendly booth code like "二馆k16", "2.1H K16", "8馆辛78", "1a01" -> normalized "贰k16" / "捌辛78" / "壹a01" */
export function expandUserBoothQuery(raw: string): string[] {
  const cleaned = raw.normalize('NFKC').trim();
  const base = normalizeQuery(cleaned);
  if (!base) return [];
  const out = new Set<string>([base]);
  const m = cleaned.match(
    /^([1234568一二三四五六八壹贰叁肆伍陆捌])(?:\.1)?(?:号?馆|h|H)?[\s\-_·:：]*([A-Za-z甲乙丙丁戊己庚辛壬癸创游]+)?[\s\-_]*(\d+[A-Za-z]?)?$/
  );
  if (m) {
    const hall = HALL_ALIAS_TO_KEY[m[1]];
    if (hall) {
      const rest = `${m[2] || ''}${m[3] || ''}`;
      if (rest) {
        out.add(normalizeQuery(`${hall}${rest}`));
      }
    }
  }
  return Array.from(out);
}

/** Match booth codes directly (supports hall-less codes like "k16"/"辛78", Chinese hall names like "二馆k16", and zero-stripped codes like "创1") */
export function matchBoothCodesDirect(
  rawQuery: string,
  booths: CompactBooth[],
  sections: SectionInfo[],
  hallFilter: HallKey | 'ALL' = 'ALL',
  limit = 20
): Array<{ booth: CompactBooth; section: SectionInfo; score: number; matchedReason: string }> {
  const boothQueries = expandUserBoothQuery(rawQuery);
  if (boothQueries.length === 0) return [];
  const compactQueries = boothQueries.map(compactDigits);
  const looksLikeBoothQuery = boothQueries.some((bq) => /\d/.test(bq) || LEADING_HALL_RE.test(bq));
  if (!looksLikeBoothQuery) return [];

  const hits: Array<{ booth: CompactBooth; section: SectionInfo; score: number; matchedReason: string }> = [];
  for (let i = 0; i < booths.length; i++) {
    const b = booths[i];
    if (hallFilter !== 'ALL' && b.h !== hallFilter) continue;
    const code = normalizeQuery(b.c);
    const localCode = code.replace(LEADING_HALL_RE, '');
    const codeCompact = compactDigits(code);
    const localCompact = compactDigits(localCode);

    let score = 0;
    let reason = '';
    if (boothQueries.some((bq) => code === bq) || compactQueries.some((cq) => codeCompact === cq)) {
      score = 155;
      reason = '精确摊位号';
    } else if (
      localCode &&
      (boothQueries.some((bq) => localCode === bq) || compactQueries.some((cq) => localCompact === cq))
    ) {
      score = 145;
      reason = '精确摊号（跨馆匹配）';
    } else if (boothQueries.some((bq) => bq.length >= 2 && code.startsWith(bq))) {
      score = 120;
      reason = '摊位号前缀匹配';
    } else if (localCode && boothQueries.some((bq) => bq.length >= 2 && /\d/.test(bq) && localCode.startsWith(bq))) {
      score = 112;
      reason = '摊号前缀（跨馆匹配）';
    }

    if (score > 0) {
      hits.push({ booth: b, section: sections[b.si], score, matchedReason: reason });
    }
  }

  hits.sort((a, b) => b.score - a.score || compareBoothCode(a.booth, b.booth));
  return hits.slice(0, limit);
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
    /** Present when matched from official CP33 Original Comic Preview dataset */
    isComicSample?: boolean;
    worksId?: number;
    author?: string;
    previewCount?: number;
    cover?: string;
    samplePics?: string[];
    intro?: string;
  }>;
}

export interface ComicSampleIndexEntry {
  sample: Cp33SampleWork;
  booth?: CompactBooth;
  boothCodes: string[];
  section?: SectionInfo;
  sectionIndex: number;
  titleNorm: string;
  authorNorm: string;
  interNorm: string;
  tagsNorm: string[];
  descNorm: string;
  coverUrl: string;
  previewUrls: string[];
}

export interface BoothPromoIndexEntry {
  promo: BoothPromoPost;
  boothCodes: string[];
  titleNorm: string;
  authorNorm: string;
  snippetNorm: string;
  tagsNorm: string[];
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
    localCode: string;
    codeCompact: string;
    localCompact: string;
    shop: string;
    circle: string;
  }>;
  boothByCircle: Map<string, CompactBooth>;
  boothByCode: Map<string, CompactBooth>;
  comicSamples: ComicSampleIndexEntry[];
  comicSamplesByBooth: Map<string, ComicSampleIndexEntry[]>;
  boothPromos: BoothPromoIndexEntry[];
}

export function buildSearchIndex(
  sections: SectionInfo[],
  booths: CompactBooth[],
  cp33Samples?: Cp33SamplesData | null,
  boothPromosData?: BoothPromosData | null,
  themeAliases?: ThemeAliasesData | null
): SearchIndex {
  const sectionNorms = sections.map((s, idx) => {
    const core = s.ip.replace(/（[^）]*）|\([^)]*\)/g, '');
    const extraAliases = themeAliases?.bySectionIndex?.[String(idx)] || [];
    const mergedAliases = Array.from(
      new Set([...s.aliases, ...extraAliases].map(normalizeQuery).filter(Boolean))
    );
    return {
      raw: normalizeQuery(s.raw),
      ip: normalizeQuery(s.ip),
      ipCore: normalizeQuery(core),
      plain: normalizeQuery(s.plain),
      aliases: mergedAliases,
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
    const code = normalizeQuery(b.c);
    const localCode = code.replace(LEADING_HALL_RE, '');
    return {
      code,
      localCode,
      codeCompact: compactDigits(code),
      localCompact: compactDigits(localCode),
      shop: normalizeQuery(b.sn),
      circle: normalizeQuery(b.cn),
    };
  });

  const comicSamples: ComicSampleIndexEntry[] = [];
  const comicSamplesByBooth = new Map<string, ComicSampleIndexEntry[]>();
  if (cp33Samples?.byBooth) {
    const imgBase = cp33Samples.imageBase;
    const seenSampleIds = new Map<number, ComicSampleIndexEntry>();
    for (const [boothCode, list] of Object.entries(cp33Samples.byBooth)) {
      const upperCode = boothCode.toUpperCase();
      const booth = boothByCode.get(upperCode);
      for (const s of list) {
        let entry = seenSampleIds.get(s.id);
        if (!entry) {
          const secIdx = booth ? booth.si : -1;
          const coverUrl = resolveAllcppImageUrl(s.cover, imgBase);
          const previewUrls = (s.previews || [])
            .map((p) => resolveAllcppImageUrl(p, imgBase))
            .filter(Boolean);
          entry = {
            sample: s,
            booth,
            boothCodes: Array.isArray(s.booths) && s.booths.length > 0 ? [...s.booths] : [boothCode],
            section: secIdx >= 0 ? sections[secIdx] : undefined,
            sectionIndex: secIdx,
            titleNorm: normalizeQuery(s.title),
            authorNorm: normalizeQuery(s.author),
            interNorm: normalizeQuery(s.inter),
            tagsNorm: (s.tags || []).map(normalizeQuery).filter(Boolean),
            descNorm: normalizeQuery(s.desc),
            coverUrl: coverUrl || previewUrls[0] || '',
            previewUrls,
          };
          seenSampleIds.set(s.id, entry);
          comicSamples.push(entry);
        } else if (!entry.boothCodes.includes(boothCode)) {
          entry.boothCodes.push(boothCode);
        }
        const arr = comicSamplesByBooth.get(upperCode) || [];
        if (!arr.includes(entry)) {
          arr.push(entry);
          comicSamplesByBooth.set(upperCode, arr);
        }
      }
    }
  }

  const boothPromos: BoothPromoIndexEntry[] = [];
  if (boothPromosData?.byBooth) {
    const seenPromoIds = new Map<number, BoothPromoIndexEntry>();
    for (const [boothCode, list] of Object.entries(boothPromosData.byBooth)) {
      for (const p of list) {
        let entry = seenPromoIds.get(p.id);
        if (!entry) {
          entry = {
            promo: p,
            boothCodes: Array.isArray(p.booths) && p.booths.length > 0 ? [...p.booths] : [boothCode],
            titleNorm: normalizeQuery(p.title),
            authorNorm: normalizeQuery(p.author),
            snippetNorm: normalizeQuery(p.snippet),
            tagsNorm: (p.tags || []).map(normalizeQuery).filter(Boolean),
          };
          seenPromoIds.set(p.id, entry);
          boothPromos.push(entry);
        } else if (!entry.boothCodes.includes(boothCode)) {
          entry.boothCodes.push(boothCode);
        }
      }
    }
  }

  return {
    sectionNorms,
    boothNorms,
    boothByCircle,
    boothByCode,
    comicSamples,
    comicSamplesByBooth,
    boothPromos,
  };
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
    } else if (n.aliases.some((a) => a === q)) {
      score = 108;
      reason = '精确匹配官方别名 / 角色词';
    } else if (n.aliases.some((a) => a.includes(q))) {
      score = 92;
      reason = '匹配别名 / 角色词';
    } else if (n.cat.includes(q)) {
      score = 52;
      reason = '匹配分类';
    }
    // Note: intentionally NOT matching unrelated dedicated IP zones by incidental
    // historical verifiedThemes/tags from sampled multi-fandom circles (prevents e.g.
    // searching "银魂" from falsely highlighting Re:0 or 金牌得主 zones).

    if (score > 0) {
      // Unlabeled catch-all section shouldn't outrank dedicated IP zones
      const unlabeledPenalty = s.raw === '' ? -45 : 0;
      const finalScore = score + unlabeledPenalty + Math.min(14, Math.log10(s.count + 1) * 5);
      matchedSections.push({ index: i, section: s, score: finalScore, matchedReason: reason });
      matchedSectionScore.set(i, score + unlabeledPenalty);
    }
  }
  matchedSections.sort((a, b) => b.score - a.score || b.section.count - a.section.count);

  // 2. Match sampled publications across all sections + official CP33 Original Comic Previews
  const matchedWorks: SearchResults['works'] = [];
  const seenWork = new Set<number>();
  const comicSampleDirectBooths = new Set<string>();
  const isComicPreviewIntent =
    q.includes('原创漫画') || q.includes('抢先看') || q.includes('剧情试阅') || q === '漫画试阅';

  for (const entry of idx.comicSamples) {
    const b = entry.booth;
    if (hallFilter !== 'ALL' && b && b.h !== hallFilter) continue;
    const hitTitle = entry.titleNorm.includes(q);
    const hitAuthor = entry.authorNorm.includes(q);
    const hitTag = entry.tagsNorm.some((t) => t.includes(q));
    const hitInter = entry.interNorm.includes(q);
    const hitDesc = q.length >= 2 && entry.descNorm.includes(q);
    const hitSec = entry.sectionIndex >= 0 && (matchedSectionScore.get(entry.sectionIndex) || 0) >= 74;

    if (hitTitle || hitAuthor || hitTag || hitInter || hitDesc || hitSec || isComicPreviewIntent) {
      seenWork.add(entry.sample.id);
      if (hitTitle || hitAuthor || hitTag || isComicPreviewIntent) {
        for (const code of entry.boothCodes) {
          comicSampleDirectBooths.add(code.toUpperCase());
        }
      }
      if (entry.section) {
        matchedWorks.push({
          id: entry.sample.id,
          name: entry.sample.title,
          type: `原创漫画 ${entry.previewUrls.length}P`,
          theme: entry.sample.inter || entry.section.ip,
          tag: (entry.sample.tags || []).join('|'),
          circleId: b?.cid || '',
          sectionIndex: entry.sectionIndex,
          section: entry.section,
          booth: b,
          isComicSample: true,
          worksId: entry.sample.worksId,
          author: entry.sample.author,
          previewCount: entry.previewUrls.length,
          cover: entry.coverUrl,
          samplePics: entry.previewUrls,
          intro: entry.sample.desc,
        });
      }
    }
  }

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
  // Prioritize direct work-title/author matches and CP33 Original Comic previews
  matchedWorks.sort((a, b) => {
    const aDirect =
      normalizeQuery(a.name).includes(q) || (a.author && normalizeQuery(a.author).includes(q)) ? 1 : 0;
    const bDirect =
      normalizeQuery(b.name).includes(q) || (b.author && normalizeQuery(b.author).includes(q)) ? 1 : 0;
    if (aDirect !== bDirect) return bDirect - aDirect;
    const aComic = a.isComicSample ? 1 : 0;
    const bComic = b.isComicSample ? 1 : 0;
    if (aComic !== bComic) return bComic - aComic;
    return b.section.count - a.section.count;
  });

  const promoDirectBooths = new Set<string>();
  const isPromoIntent = q.includes('摊宣');
  for (const entry of idx.boothPromos) {
    const hit =
      isPromoIntent ||
      entry.titleNorm.includes(q) ||
      entry.authorNorm.includes(q) ||
      entry.tagsNorm.some((t) => t.includes(q)) ||
      (q.length >= 2 && entry.snippetNorm.includes(q));
    if (hit) {
      for (const code of entry.boothCodes) {
        promoDirectBooths.add(code.toUpperCase());
      }
    }
  }

  // 3. Match individual booths (booth code with or without hall prefix, shop name, circle name, or top section match)
  const compactBoothQueries = boothQueries.map(compactDigits);
  const matchedBooths: SearchResults['booths'] = [];
  for (let i = 0; i < booths.length; i++) {
    const b = booths[i];
    if (hallFilter !== 'ALL' && b.h !== hallFilter) continue;
    const bn = idx.boothNorms[i];
    let score = 0;
    let reason = '';

    if (
      boothQueries.some((bq) => bn.code === bq) ||
      compactBoothQueries.some((cq) => bn.codeCompact === cq)
    ) {
      score = 155;
      reason = '精确摊位号';
    } else if (
      bn.localCode &&
      (boothQueries.some((bq) => bn.localCode === bq) ||
        compactBoothQueries.some((cq) => bn.localCompact === cq))
    ) {
      score = 145;
      reason = '精确摊号（跨馆匹配）';
    } else if (boothQueries.some((bq) => bq.length >= 2 && bn.code.startsWith(bq))) {
      score = 120;
      reason = '摊位号前缀匹配';
    } else if (
      bn.localCode &&
      boothQueries.some((bq) => bq.length >= 2 && /\d/.test(bq) && bn.localCode.startsWith(bq))
    ) {
      score = 112;
      reason = '摊号前缀（跨馆匹配）';
    } else if (bn.shop && bn.shop.includes(q)) {
      score = 98;
      reason = '摊名匹配';
    } else if (bn.circle && bn.circle.includes(q)) {
      score = 88;
      reason = '社团名匹配';
    } else if (comicSampleDirectBooths.has(b.c.toUpperCase())) {
      score = 84;
      reason = '原创漫画剧情试阅匹配';
    } else if (promoDirectBooths.has(b.c.toUpperCase())) {
      score = 82;
      reason = 'CP33 摊宣图文匹配';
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
  // Keep direct booth-code hits (score >= 112) pinned first; sort IP/section/shop booths cleanly in physical walking order
  matchedBooths.sort((a, b) => {
    const aDirectCode = a.score >= 112 ? 1 : 0;
    const bDirectCode = b.score >= 112 ? 1 : 0;
    if (aDirectCode !== bDirectCode) return bDirectCode - aDirectCode;
    if (aDirectCode === 1 && a.score !== b.score) return b.score - a.score;
    return compareBoothCode(a.booth, b.booth);
  });

  return {
    sections: matchedSections.slice(0, 40),
    booths: matchedBooths.slice(0, 240),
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
  { label: '全展无料', query: '无料' },
];
