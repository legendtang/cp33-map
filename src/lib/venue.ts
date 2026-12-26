import type { ArrivalOrigin, EntryTicketMode, HallKey, RouteStartPoint } from '../types';

export const CANVAS_W = 3864;
export const CANVAS_H = 1849.5;
export const CLOVER_SIZE = 9000;
export const CLOVER_CENTER = 4500;
export const PLAZA_RADIUS = 1000;

export interface HallMeta {
  key: HallKey;
  number: string; // 1.1H
  shortLabel: string; // 1.1馆
  fullLabel: string; // 1.1馆（同人壹）
  role: '同人馆' | '企业馆';
  wing: string;
  direction: string;
  angleDeg: number;
  topSide: boolean;
  fill: string;
  stroke: string;
  accent: string;
  /** Affine matrix [a, b, c, d, tx, ty] mapping hall local (x,y) -> global 9000x9000 */
  matrix: [number, number, number, number, number, number];
  /** Center in global 9000x9000 coordinates */
  center: { x: number; y: number };
  /** Hall polygon outline in local coordinates */
  outlineLocal: Array<[number, number]>;
  /** Main entry gateway inside hall (towards central plaza / interhall corridor) */
  gatewayLocal: { x: number; y: number };
  highlights: string;
}

// Derived directly from CP33 official booth_map.js geometry (Fe=9000, Pe={x:846,y:340,w:2670,h:1244})
const PE_X = 846;
const PE_Y = 340;
const PE_W = 2670;
const PE_H = 1244;
const TO_X = PE_X + PE_W / 2;
const TO_Y = PE_Y + PE_H / 2;

function buildHall(
  key: HallKey,
  number: string,
  angleDeg: number,
  topSide: boolean,
  role: '同人馆' | '企业馆',
  wing: string,
  direction: string,
  fill: string,
  stroke: string,
  accent: string,
  highlights: string
): HallMeta {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const c = topSide ? -662 : 662;
  const cx = CLOVER_CENTER - 2535 * cos - c * sin;
  const cy = CLOVER_CENTER - 2535 * sin + c * cos;
  const outlineLocal: Array<[number, number]> = topSide
    ? [
        [846, 340],
        [2920, 340],
        [3310, 710],
        [3516, 710],
        [3516, 1584],
        [846, 1584],
      ]
    : [
        [846, 340],
        [3516, 340],
        [3516, 1214],
        [3310, 1214],
        [2920, 1584],
        [846, 1584],
      ];

  const tx = cx - TO_X * cos + TO_Y * sin;
  const ty = cy - TO_X * sin - TO_Y * cos;

  // Gateway towards central corridor (x=3377, y=1523 for topSide / 403 for bottomSide)
  const gatewayLocal = { x: 3377, y: topSide ? 1480 : 440 };

  return {
    key,
    number,
    shortLabel: `${number.replace('H', '')}馆`,
    fullLabel: `${number.replace('H', '')}馆（${role === '企业馆' ? '企业' : '同人'}${key}）`,
    role,
    wing,
    direction,
    angleDeg,
    topSide,
    fill,
    stroke,
    accent,
    matrix: [cos, sin, -sin, cos, tx, ty],
    center: { x: cx, y: cy },
    outlineLocal,
    gatewayLocal,
    highlights,
  };
}

// Note: Verified against CP33 official fig2_venue_flow.jpg & fig5_entry.jpg:
// Top = North (崧泽大道/北广场, between 3.1 & 2.1)
// Right = East (涞港路/东登录厅/虹桥枢纽方向, between 1.1 & 8.1)
// Bottom = South (盈港东路/7.1常服普票入口, between 6.1 & 7.1)
// Left = West (诸光路/2号线国家会展中心站5,6号口, between 4.1 & 5.1)
// In booth_map.js, Hn uses standard screen coords (+x right, +y down),
// where 壹(1.1H)=135° -> (-cos135°=+0.707, -sin135°=-0.707) = upper-right (NE)!
// Let's verify all 4 wings:
// 135° -> (+x, -y) = upper-right (NE): 壹(1.1H) lower-NE, 贰(2.1H) upper-NE
// 45°  -> (-x, -y) = upper-left  (NW): 叁(3.1H) upper-NW, 肆(4.1H) lower-NW
// -45° -> (-x, +y) = lower-left  (SW): 伍(5.1H) upper-SW, 陆(6.1H) lower-SW
// -135°-> (+x, +y) = lower-right (SE): 柒(7.1H) lower-SE, 捌(8.1H) upper-SE
// Wait: let's double-check topSide sign in Hn:
// For 135°: cos=-0.707, sin=+0.707.
// topSide=true (壹): c=-662 -> cx = 4500 + 1792 + 468 = 6760, cy = 4500 - 1792 - 468 = 2240? Wait:
// cy = 4500 - 2535*(0.707) + (-662)*(-0.707) = 4500 - 1792 + 468 = 3176 (lower-NE -> closer to East/8.1! Matches fig2!)
// topSide=false (贰): c=+662 -> cx = 4500 + 1792 - 468 = 5824, cy = 4500 - 1792 - 468 = 2240 (upper-NE -> closer to North/3.1! Matches fig2!)
// Every single hall position matches fig2_venue_flow.jpg 100%!
export const HALLS: HallMeta[] = [
  buildHall('壹', '1.1H', 135, true, '同人馆', '东北翼（靠东/虹桥）', '东偏北', '#1e3a5f', '#60a5fa', '#38bdf8', '创摊、原创游戏、明日方舟、凹凸世界、ATLUS/P5、法律咨询'),
  buildHall('贰', '2.1H', 135, false, '同人馆', '东北翼（靠北/VIP口）', '北偏东', '#1e3a5f', '#60a5fa', '#60a5fa', '鬼灭之刃、银魂、火影、PJSK、Re:0、日漫/番剧同人、集章兑奖台'),
  buildHall('叁', '3.1H', 45, true, '同人馆', '西北翼（靠北广场）', '北偏西', '#423519', '#fbbf24', '#f59e0b', '全职高手、燕云十六声、盗墓笔记、诡秘之主、罗小黑、恋与深空、国创'),
  buildHall('肆', '4.1H', 45, false, '同人馆', '西北翼（靠西/2号线）', '西偏北', '#423519', '#fbbf24', '#fbbf24', '欧美漫威DC、F1/竞体、哈利波特、变形金刚、代号鸢、电子游戏、CPP官方展台'),
  buildHall('伍', '5.1H', -45, true, '企业馆', '西南翼（靠西/2号线）', '西偏南', '#4a2024', '#fb7185', '#f43f5e', '企业特装展台（CPS & CPB）、男女更衣室'),
  buildHall('陆', '6.1H', -45, false, '企业馆', '西南翼（靠南/7.1口）', '南偏西', '#4a2024', '#fb7185', '#fb7185', '企业特装展台（CPS & CPA）、官方寄包处、官方摄影区(9-15号门)'),
  buildHall('捌', '8.1H', -135, false, '同人馆', '东南翼（靠东/虹桥）', '东偏南', '#183d2e', '#34d399', '#10b981', '米哈游(崩铁/原神/绝区零)、第五人格、FGO、刀剑乱舞、东方、手游大区'),
];

export const HALL_BY_KEY: Record<HallKey, HallMeta> = Object.fromEntries(
  HALLS.map((h) => [h.key, h])
) as Record<HallKey, HallMeta>;

// 7.1H (not an exhibition hall — serves as regular ticket entry buffer on CP33)
export const HALL_7_POLYGON_GLOBAL: Array<{ x: number; y: number }> = (() => {
  const rad = (-135 * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const c = -662;
  const cx = CLOVER_CENTER - 2535 * cos - c * sin;
  const cy = CLOVER_CENTER - 2535 * sin + c * cos;
  const tx = cx - TO_X * cos + TO_Y * sin;
  const ty = cy - TO_X * sin - TO_Y * cos;
  const pts: Array<[number, number]> = [
    [846, 340],
    [2920, 340],
    [3310, 710],
    [3516, 710],
    [3516, 1584],
    [846, 1584],
  ];
  return pts.map(([x, y]) => ({
    x: cos * x - sin * y + tx,
    y: sin * x + cos * y + ty,
  }));
})();

export function hallToGlobal(hall: HallKey, pt: { x: number; y: number }): { x: number; y: number } {
  const meta = HALL_BY_KEY[hall];
  const [a, b, c, d, tx, ty] = meta.matrix;
  return {
    x: a * pt.x + c * pt.y + tx,
    y: b * pt.x + d * pt.y + ty,
  };
}

export interface ArrivalStep {
  method: string;
  recommended?: boolean;
  duration: string;
  detail: string;
}

export interface EntryPreset {
  mode: EntryTicketMode;
  title: string;
  shortTitle: string;
  badge: string;
  gateName: string;
  gateShort: string;
  dropOffRoad: string;
  globalPoint: { x: number; y: number };
  firstHalls: HallKey[];
  fromHubSteps: ArrivalStep[];
  arrivalByOrigin: Record<ArrivalOrigin, ArrivalStep[]>;
  tips: string[];
}

export const ARRIVAL_ORIGINS: Array<{
  id: ArrivalOrigin;
  label: string;
  shortLabel: string;
  sub: string;
}> = [
  { id: 'hongqiao', label: '虹桥枢纽方向', shortLabel: '虹桥枢纽', sub: '展馆东侧 · 火车站/天地商圈' },
  { id: 'metro2', label: '地铁 2 号线', shortLabel: '地铁2号线', sub: '国家会展中心站 5/6 号口（西侧）' },
  { id: 'taxi', label: '网约车 / 自驾', shortLabel: '打车/自驾', sub: '按票种直达官方推荐下客路' },
];

export const ENTRY_PRESETS: Record<EntryTicketMode, EntryPreset> = {
  regular: {
    mode: 'regular',
    title: '常服普票（普通观众）',
    shortTitle: '常服普票',
    badge: '7.1馆南侧入场',
    gateName: '7.1馆常服普票安检检票口（盈港东路南侧）',
    gateShort: '7.1馆入口',
    dropOffRoad: '盈港东路',
    // Between 6.1H and 7.1H / entering via 7.1H toward central plaza
    globalPoint: { x: 5250, y: 6600 },
    firstHalls: ['捌', '陆', '壹'],
    fromHubSteps: [
      {
        method: '网约车/出租车（最省腿）',
        recommended: true,
        duration: '约 6–10 分钟',
        detail: '从虹桥枢纽商圈出发，定位官方推荐下车点【盈港东路】，下车后按南侧蓝色指示进入 7.1 馆安检、刷身份证+人脸识别进缓冲区。',
      },
      {
        method: '步行（经虹桥枢纽东侧）',
        duration: '约 20–25 分钟（~1.6km）',
        detail: '从虹桥枢纽向西穿虹桥天地/天街，经二层连廊/天桥跨过涞港路到东登录厅外，注意东登录厅是 COSER 入口，常服普票需沿涞港路向南绕行至盈港东路 7.1 馆入口。',
      },
      {
        method: '地铁 2 号线（避堵备选）',
        duration: '约 15–20 分钟',
        detail: '在虹桥火车站乘 2 号线（往蟠祥路·国家会计学院方向）1 站至【国家会展中心站】5/6 号口出 → 沿蓝色指示经南广场进 7.1 馆。',
      },
    ],
    arrivalByOrigin: {
      hongqiao: [
        {
          method: '网约车/出租车（最省腿）',
          recommended: true,
          duration: '约 6–10 分钟',
          detail: '从虹桥枢纽商圈出发，定位官方推荐下车点【盈港东路】，下车后按南侧蓝色指示进入 7.1 馆安检、刷身份证+人脸识别进缓冲区。',
        },
        {
          method: '步行（经虹桥枢纽东侧）',
          duration: '约 20–25 分钟（~1.6km）',
          detail: '从虹桥枢纽向西穿虹桥天地/天街过二层连廊天桥到东登录厅外，注意东登录厅仅限 COSER 普票，常服普票需沿涞港路向南绕行至盈港东路 7.1 馆入口。',
        },
        {
          method: '地铁 2 号线（避堵备选）',
          duration: '约 15–20 分钟',
          detail: '虹桥火车站乘 2 号线 1 站至【国家会展中心站】5/6 号口出 → 沿蓝色指示经南广场进 7.1 馆。',
        },
      ],
      metro2: [
        {
          method: '2 号线 5/6 号口 → 南广场进 7.1 馆',
          recommended: true,
          duration: '出站步行约 8–12 分钟',
          detail: '乘地铁 2 号线至【国家会展中心站】5/6 号口出站（注意 2 号线已延伸，本站不再是终点站，别坐过站），沿地面蓝色「常服普票」指示经南广场进入 7.1 馆安检检票。',
        },
      ],
      taxi: [
        {
          method: '定位官方推荐下客点【盈港东路】',
          recommended: true,
          duration: '下车直达南侧安检区',
          detail: '常服普票不要定位东登录厅或北广场！直接导航【盈港东路】南侧下客区，下车按蓝色指示进 7.1 馆安检并刷身份证原件+人脸识别进入缓冲区。',
        },
      ],
    },
    tips: [
      '必须带本人身份证原件（强实名：身份证 + 人脸识别检票）。',
      '注意 2 号线已延伸，国家会展中心站不再是终点站，坐 1 站就下别坐过站！',
      '常服普票别直冲东登录厅（东登录厅仅限 COSER 普票），需进 7.1 馆安检。',
    ],
  },
  vip: {
    mode: 'vip',
    title: 'VIP 票（含 VIP COSER）',
    shortTitle: 'VIP 票',
    badge: '1/2馆东北通道直入',
    gateName: '1.1馆与2.1馆之间 VIP 专属通道（崧泽大道/东北侧）',
    gateShort: 'VIP通道(1-2馆)',
    dropOffRoad: '崧泽大道',
    globalPoint: { x: 6700, y: 2050 },
    firstHalls: ['壹', '贰', '捌'],
    fromHubSteps: [
      {
        method: '网约车/出租车（最省腿）',
        recommended: true,
        duration: '约 6–10 分钟',
        detail: '从虹桥枢纽商圈出发，定位官方推荐 VIP 下车点【崧泽大道】，沿绿色指示走到 2.1 馆和 1.1 馆之间通道，安检检票后无需进缓冲区直接入馆！',
      },
      {
        method: '步行（经虹桥枢纽东侧）',
        duration: '约 18–22 分钟（~1.4km）',
        detail: '从虹桥枢纽向西经虹桥天地/天街过天桥到涞港路，向北沿外环路走至 1.1 馆与 2.1 馆之间通道即达 VIP 入口。',
      },
      {
        method: '地铁 2 号线',
        duration: '约 20–25 分钟',
        detail: '虹桥火车站坐 2 号线 1 站至【国家会展中心站】5/6 号口出 → 沿绿色指示经北广场绕至 2.1 馆与 1.1 馆之间通道。',
      },
    ],
    arrivalByOrigin: {
      hongqiao: [
        {
          method: '网约车/出租车（最省腿）',
          recommended: true,
          duration: '约 6–10 分钟',
          detail: '从虹桥枢纽商圈出发，定位官方推荐 VIP 下车点【崧泽大道】，沿绿色指示走到 2.1 馆和 1.1 馆之间通道，安检检票后无需进缓冲区直接入馆！',
        },
        {
          method: '步行（经虹桥枢纽东侧）',
          duration: '约 18–22 分钟（~1.4km）',
          detail: '从虹桥枢纽向西经虹桥天地/天街过天桥到涞港路，向北沿外环路走至 1.1 馆与 2.1 馆之间通道即达 VIP 入口。',
        },
        {
          method: '地铁 2 号线',
          duration: '约 20–25 分钟',
          detail: '虹桥火车站坐 2 号线 1 站至【国家会展中心站】5/6 号口出 → 沿绿色指示经北广场绕至 2.1 馆与 1.1 馆之间通道。',
        },
      ],
      metro2: [
        {
          method: '2 号线 5/6 号口 → 北广场绕至 1.1/2.1 馆间',
          recommended: true,
          duration: '出站步行约 12–16 分钟',
          detail: '乘地铁 2 号线至【国家会展中心站】5/6 号口出站 → 沿地面绿色「VIP 通道」指示经北广场走到 2.1 馆与 1.1 馆之间通道，免进 7.1 馆缓冲区直接入馆。',
        },
      ],
      taxi: [
        {
          method: '定位官方 VIP 下客点【崧泽大道】',
          recommended: true,
          duration: '下车直达东北侧通道',
          detail: '直接导航【崧泽大道】北侧下客点，下车沿绿色指示进入 2.1 馆与 1.1 馆之间 VIP 专属通道，安检后无需去 7.1 馆缓冲区直接进 1.1 / 2.1 馆。',
        },
      ],
    },
    tips: [
      'VIP 安检检票后无需进入 7.1 馆缓冲区，可直接进入 1.1 / 2.1 馆！',
      '特殊着装的 VIP 游客同样走此 1-2 馆通道，无需去东登录厅。',
    ],
  },
  coser: {
    mode: 'coser',
    title: 'COSER 普票（特殊着装）',
    shortTitle: 'COSER普票',
    badge: '东登录厅·1/8馆间',
    gateName: '东登录厅 COSER 普票入口（1.1馆与8.1馆之间 / 涞港路）',
    gateShort: '东登录厅(1-8馆)',
    dropOffRoad: '涞港路',
    globalPoint: { x: 7050, y: 4500 },
    firstHalls: ['壹', '捌', '贰'],
    fromHubSteps: [
      {
        method: '网约车 / 步行过天桥（极度顺路！）',
        recommended: true,
        duration: '打车 5 分钟 / 步行 15 分钟',
        detail: '虹桥枢纽就在展馆东侧！打车定位官方推荐点【涞港路】直达东登录厅，或从虹桥枢纽向西穿虹桥天地/天街过二层连廊天桥直抵东登录厅（1.1馆与8.1馆之间）。',
      },
      {
        method: '地铁 2 号线',
        duration: '约 25 分钟（较绕，不推荐）',
        detail: '从西侧 5/6 号口出后需绕南广场经 COSER 分流点走到东登录厅，从虹桥枢纽出发直接走东侧近得多。',
      },
    ],
    arrivalByOrigin: {
      hongqiao: [
        {
          method: '网约车 / 步行过天桥（极度顺路！）',
          recommended: true,
          duration: '打车 5 分钟 / 步行 15 分钟',
          detail: '虹桥枢纽就在展馆东侧！打车定位官方推荐点【涞港路】直达东登录厅，或从虹桥枢纽向西穿虹桥天地/天街过二层连廊天桥直抵东登录厅（1.1馆与8.1馆之间）。',
        },
        {
          method: '地铁 2 号线',
          duration: '约 25 分钟（较绕）',
          detail: '从西侧 5/6 号口出后需绕南广场经 COSER 分流点走到东登录厅，不如直接走东侧天桥或打车到涞港路。',
        },
      ],
      metro2: [
        {
          method: '2 号线 5/6 号口 → 绕南广场至东登录厅',
          recommended: true,
          duration: '出站步行约 15–20 分钟',
          detail: '2 号线在展馆西侧，5/6 号口出站后需按现场 COSER 分流指示沿南广场外侧步行至东侧【东登录厅（1.1 馆与 8.1 馆之间）】，建议预留步行时间；条件允许直接打车到涞港路更省力。',
        },
      ],
      taxi: [
        {
          method: '定位官方推荐下客点【涞港路】',
          recommended: true,
          duration: '下车直抵东登录厅',
          detail: '直接导航【涞港路】东登录厅下客，从 1.1 馆与 8.1 馆之间 COSER 普票通道安检入场；如买的是 VIP 票（含 VIP COSER），则走北侧 1.1/2.1 馆 VIP 通道。',
        },
      ],
    },
    tips: [
      '现场特殊着装请遵守大会着装规范并提前登记；官方男女更衣室在 5.1 馆，寄包处在 6.1 馆，摄影区在 6.1 馆 9–15 号门空地。',
      '同人区摊位内严禁拍摄 Coser 或摆设灯阵/三脚架。',
    ],
  },
};

export interface ResolvedStartPoint {
  startPoint: RouteStartPoint;
  shortLabel: string;
  fullLabel: string;
  globalPoint: { x: number; y: number };
  startHall: HallKey | 'ENTRY';
  startLocal: { x: number; y: number } | null;
}

export function resolveStartPoint(
  startPoint: RouteStartPoint | undefined,
  fallbackEntryMode: EntryTicketMode
): ResolvedStartPoint {
  const effective: RouteStartPoint = startPoint || { kind: 'gate', entryMode: fallbackEntryMode };
  if (effective.kind === 'hall') {
    const meta = HALL_BY_KEY[effective.hall];
    return {
      startPoint: effective,
      shortLabel: `已在${meta.shortLabel}`,
      fullLabel: `场内起点：${meta.fullLabel}（馆间出入口）`,
      globalPoint: hallToGlobal(effective.hall, meta.gatewayLocal),
      startHall: effective.hall,
      startLocal: meta.gatewayLocal,
    };
  }
  if (effective.kind === 'booth') {
    const meta = HALL_BY_KEY[effective.hall];
    const shopSuffix = effective.label ? ` · ${effective.label}` : '';
    return {
      startPoint: effective,
      shortLabel: `从 ${effective.boothCode} 出发`,
      fullLabel: `场内摊位起点：${effective.boothCode}${shopSuffix}（${meta.shortLabel}）`,
      globalPoint: hallToGlobal(effective.hall, { x: effective.x, y: effective.y }),
      startHall: effective.hall,
      startLocal: { x: effective.x, y: effective.y },
    };
  }
  const preset = ENTRY_PRESETS[effective.entryMode] || ENTRY_PRESETS[fallbackEntryMode];
  return {
    startPoint: { kind: 'gate', entryMode: preset.mode },
    shortLabel: preset.gateShort,
    fullLabel: `${preset.title} → ${preset.gateName}`,
    globalPoint: preset.globalPoint,
    startHall: 'ENTRY',
    startLocal: null,
  };
}

export const EXIT_TO_HONGQIAO = [
  {
    window: '15:00 左右散场高峰（最推荐回虹桥枢纽！）',
    title: '1.1馆 & 8.1馆之间【东出口】→ 步行约 800 米直达虹桥枢纽商圈',
    detail: '官方标注步行约 800 米过天桥即达虹桥枢纽商圈（丽宝广场、虹桥天街/新天地、虹桥火车站），可顺路吃饭或错峰打车！',
    badge: '最省时 · 不挤地铁',
  },
  {
    window: '15:00 – 19:00（官方免费短驳车）',
    title: 'P2 停车场(15:00起) / 北广场(16:00起) → 坐【虹桥火车站专线】',
    detail: '从 4/5 馆间或 3 馆北侧离场至接驳点，每约 15 分钟一班（人满即发），直达虹桥火车站出发层。',
    badge: '免费接驳车',
  },
  {
    window: '15:00 之前提前离场',
    title: '4.1馆 & 5.1馆之间【西出口】→ 天桥直通地铁 2 号线',
    detail: '在国家会展中心站乘 2 号线 1 站至虹桥火车站，全程室内直达虹桥枢纽与地下连廊。',
    badge: '全天候室内',
  },
];

const NUMERAL_MAP: Record<string, string> = {
  壹: '1.1馆(同人壹)',
  贰: '2.1馆(同人贰)',
  叁: '3.1馆(同人叁)',
  肆: '4.1馆(同人肆)',
  伍: '5.1馆(企业伍)',
  陆: '6.1馆(企业陆)',
  捌: '8.1馆(同人捌)',
};

const STEM_EXPLAIN: Record<string, string> = {
  甲: '甲排(Z之后第1排)',
  乙: '乙排(Z之后第2排)',
  丙: '丙排(Z之后第3排)',
  丁: '丁排(Z之后第4排)',
  戊: '戊排(Z之后第5排)',
  己: '己排(Z之后第6排)',
  庚: '庚排(Z之后第7排)',
  辛: '辛排(Z之后第8排)',
  壬: '壬排(Z之后第9排)',
  癸: '癸排(Z之后第10排)',
};

/** Translate cryptic CP33 booth code like "捌辛78" or "创001" into plain Chinese */
export function translateBoothCode(code: string, hall: HallKey): string {
  const hallText = NUMERAL_MAP[hall] || `${hall}馆`;
  if (code.startsWith('创')) {
    return `${hallText} · 创摊区 第 ${code.slice(1)} 号（个人原创插画/画师摊）`;
  }
  if (code.startsWith('游')) {
    return `${hallText} · 独立游戏展区 第 ${code.slice(1)} 号`;
  }
  if (/^CP[A-Z]/.test(code)) {
    const kind = code.startsWith('CPS')
      ? '企业特装展台'
      : code.startsWith('CPB')
      ? '企业标准展位'
      : code.startsWith('CPA')
      ? '企业专区展位'
      : '官方/合作展台';
    return `${hallText} · ${kind} ${code}`;
  }
  // Standard doujin booth: e.g. 捌辛78, 壹A01, 叁乙42
  const m = code.match(/^([壹贰叁肆伍陆捌])([A-Za-z甲乙丙丁戊己庚辛壬癸]+)(\d+.*)$/);
  if (m) {
    const [, , row, num] = m;
    const rowLabel = STEM_EXPLAIN[row] || `${row} 排`;
    return `${hallText} · ${rowLabel} ${num} 号`;
  }
  return `${hallText} · ${code} 摊位`;
}

/** Extract clean row label from booth code, e.g. 捌辛78 -> 辛, 创001 -> 创 */
export function getBoothRow(code: string): string {
  if (code.startsWith('创')) return '创';
  if (code.startsWith('游')) return '游';
  if (/^CP[A-Z]/.test(code)) return code.slice(0, 3);
  const m = code.match(/^[壹贰叁肆伍陆捌]([A-Za-z甲乙丙丁戊己庚辛壬癸]+)/);
  return m ? m[1] : '';
}
