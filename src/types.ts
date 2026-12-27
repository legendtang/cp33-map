export type HallKey = '壹' | '贰' | '叁' | '肆' | '伍' | '陆' | '捌';

export type EntryTicketMode = 'regular' | 'vip' | 'coser';

export type ArrivalOrigin = 'hongqiao' | 'metro2' | 'taxi';

export type RouteStartPoint =
  | { kind: 'gate'; entryMode: EntryTicketMode }
  | { kind: 'hall'; hall: HallKey }
  | { kind: 'booth'; boothCode: string; hall: HallKey; x: number; y: number; label?: string };

export interface CompactBooth {
  /** Booth code, e.g. 捌辛78, 创001, CPS45 */
  c: string;
  /** Hall key, e.g. 捌 */
  h: HallKey;
  /** Scaled x coordinate (0..3864) */
  x: number;
  /** Scaled y coordinate (0..1849.5) */
  y: number;
  /** Scaled width */
  w: number;
  /** Scaled height */
  ht: number;
  /** CPP circle ID */
  cid: string;
  /** Circle name (社团名) */
  cn: string;
  /** Shop / booth display name (摊名) */
  sn: string;
  /** Section ID index into sections array */
  si: number;
  /** 1 = commercial booth (CP*), 0 = doujin/creator booth */
  com?: 1;
}

export interface SampleWork {
  id: number;
  name: string;
  type: string;
  theme: string;
  tag: string;
  circleId: string;
}

export interface SectionInfo {
  /** Exact raw businessSectionName from CP33 official map */
  raw: string;
  /** Plain-Chinese understandable IP / fandom name */
  ip: string;
  /** Plain-Chinese explanation of sub-street / CP / jargon */
  plain: string;
  /** Search aliases (English, abbreviations, character names, nicknames) */
  aliases: string[];
  /** Category tag, e.g. 游戏 / 动漫 / 小说 / 欧美 / 特摄 / 原创 / 企划 / 综合 */
  cat: string;
  /** Verified themes observed from CPP allBenZi.do sampling */
  verifiedThemes: string[];
  /** Verified tags observed from CPP allBenZi.do sampling */
  verifiedTags: string[];
  /** Representative publications sampled from CPP */
  samples: SampleWork[];
  /** Booth count in CP33 */
  count: number;
  /** Hall keys where this section appears */
  halls: HallKey[];
  /** Accent hex color for map rendering */
  color: string;
  /** Whether translation was verified via CPP API or curated dictionary */
  verified: boolean;
}

export interface ServicePoint {
  h: HallKey;
  x: number;
  y: number;
  w: number;
  ht: number;
  name: string;
}

export interface ObstacleRect {
  h: HallKey;
  x: number;
  y: number;
  w: number;
  ht: number;
  name?: string;
}

export interface ActivityItem {
  kind: 'enterpriseStamp' | 'doujinStamp' | 'postage';
  title: string;
  booths: string[];
  condition: string;
  reward?: string;
  extra?: string;
}

export interface CommercialBookingSession {
  id: number;
  group: string;
  boothId: number;
  boothName: string;
  projectName: string;
  location: string;
  timeText: string;
  bookingOpenTime: string;
  detail: string;
  cover: string;
  tags: string[];
  minAge: number | null;
  maxAge: number | null;
  genderLimit: number;
  remainQuota: number | null;
}

export interface CommercialBoothBookingGroup {
  boothCode: string;
  locationRaw: string;
  projects: string[];
  covers: string[];
  sessions: CommercialBookingSession[];
}

export interface CommercialExtraData {
  eventMainId: number;
  updatedAt: string;
  source: string;
  groups: Array<{ id: number; name: string }>;
  totalSessions: number;
  bookingBoothCount: number;
  commercialBoothCount: number;
  tiers: Record<string, string>;
  bookingsByBooth: Record<string, CommercialBoothBookingGroup>;
}

export interface Cp33SampleWork {
  id: number;
  worksId?: number;
  boothNo?: string;
  booths?: string[];
  title: string;
  desc: string;
  cover: string;
  previews: string[];
  tags: string[];
  inter: string;
  author: string;
  boothRank?: number;
  hotRank?: number;
  latestRank?: number;
  wannaBuy?: number;
  hotPick?: boolean;
}

export interface Cp33SamplesData {
  eventMainId: number;
  updatedAt: string;
  imageBase?: string;
  planningUrl?: string;
  totalWorks: number;
  totalBooths: number;
  totalPages?: number;
  byBooth: Record<string, Cp33SampleWork[]>;
}

export interface BoothPromoPost {
  id: number;
  title: string;
  author: string;
  booths: string[];
  snippet: string;
  pics: string[];
  tags: string[];
  inter: string;
  hotCount: number;
  likeCount: number;
  createTime: string;
  url: string;
}

export interface BoothPromosData {
  eventMainId: number;
  updatedAt: string;
  imageBase?: string;
  source: string;
  totalPromos: number;
  totalBooths: number;
  byBooth: Record<string, BoothPromoPost[]>;
}

export interface ThemeAliasesData {
  eventId: number;
  updatedAt: string;
  totalOfficialThemes: number;
  mappedAliasCount: number;
  bySectionIndex: Record<string, string[]>;
}

export interface LiveVenueNotice {
  ok: boolean;
  notice: string;
  timestamp: number;
  gates: Record<string, boolean>;
}

export interface LiveSearchWork {
  id: number;
  name: string;
  type: string;
  theme: string;
  tags: string[];
  cover: string;
  circleId: string;
  circleName: string;
  boothCode: string;
  boothName: string;
  authors: string[];
  nickname: string;
  hotCount: number;
  sellStatus: number | null;
  sellStatusLabel: string;
  cppUrl: string;
}

export interface LiveWork {
  id: number;
  worksId?: number;
  name: string;
  type: string;
  theme: string;
  tags: string[];
  intro: string;
  cover: string;
  saleStatus: number | null;
  authors: string[];
  cppUrl: string;
  /** True when directly confirmed under CP33 sub_event_id=8244 / official CP33 sample list */
  confirmedCp33?: boolean;
  /** Data source marker */
  source?: 'event' | 'history' | 'sample';
  /** Extra specs/prices when enriched by auth endpoint */
  extras?: Array<{ name: string; value: string }>;
  /** Extra preview pages (from official CP33 samples or auth endpoint) */
  samplePics?: string[];
  /** Official CP33 wannaBuy count when available */
  wannaBuy?: number;
}

export interface WorkDetail {
  id: number;
  name: string;
  type: string;
  theme: string;
  intro: string;
  tags: string[];
  cover: string;
  images: string[];
  extras: Array<{ name: string; value: string }>;
  authors: string[];
  hotCount: number;
  sellStatus: number | null;
  cppUrl: string;
}

export type StopStatus = 'todo' | 'bought' | 'soldout';

export interface WorkItemMeta {
  /** Estimated price in CNY (¥) */
  price?: number;
  /** Per-work field status */
  status?: StopStatus;
  /** Short field note (pickup time, freebie condition, pickup code, etc.) */
  note?: string;
}

export interface RouteStop {
  id: string;
  boothCode: string;
  hall: HallKey;
  shopName: string;
  circleName: string;
  sectionRaw: string;
  sectionPlain: string;
  ip: string;
  x: number;
  y: number;
  done: boolean;
  /** Rich field status (todo / bought / soldout); synced with done for backward compatibility */
  status?: StopStatus;
  /** Optional booth-level estimated budget in CNY (¥) when no per-work prices are set */
  budgetYuan?: number;
  /** Optional booth-level note (e.g. open time / pickup code / self-proof requirement) */
  note?: string;
  /** Optional list of specific publication/work names bookmarked at this booth */
  wantedWorks?: string[];
  /** Optional per-work price / status / note keyed by work name */
  workMeta?: Record<string, WorkItemMeta>;
}

export interface PlannedLeg {
  fromLabel: string;
  toLabel: string;
  fromHall: HallKey | 'ENTRY';
  toHall: HallKey;
  distanceMeters: number;
  minutes: number;
  sameHall: boolean;
  globalPoints: Array<{ x: number; y: number }>;
  hallPoints?: Array<{ x: number; y: number }>;
  hint: string;
}

export interface PlannedRoute {
  entryMode: EntryTicketMode;
  startPoint: RouteStartPoint;
  startLabel: string;
  startGlobalPoint: { x: number; y: number };
  orderedStops: RouteStop[];
  legs: PlannedLeg[];
  totalMeters: number;
  totalMinutes: number;
  hallSequence: HallKey[];
}

export interface JargonTerm {
  term: string;
  meaning: string;
  category: '展馆与摊位号' | '刊物与周边' | '买本与社团' | 'CP与街道黑话' | '入场与现场';
  example?: string;
}
