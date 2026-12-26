import type {
  CompactBooth,
  EntryTicketMode,
  HallKey,
  RouteStartPoint,
  RouteStop,
  SectionInfo,
  StopStatus,
  WorkItemMeta,
} from '../types';

const VALID_HALL_KEYS = new Set<HallKey>(['壹', '贰', '叁', '肆', '伍', '陆', '捌']);

export interface CompactSyncPayload {
  /** Schema version (omitted in v1, 2 in v2) */
  v?: number;
  /** Entry ticket mode */
  m: EntryTicketMode;
  /** Optional custom in-venue start point: ['h', HallKey] or ['b', boothCode] */
  st?: ['h', HallKey] | ['b', string];
  /** Stops: [boothCode, done (0|1), wantedWorks[]?] */
  s: Array<[string, 0 | 1, string[]?]>;
  /** Favorited / selected IP group IDs */
  ips?: string[];
  /** Selected sub-section indices */
  secs?: number[];
}

export interface BackupStopRecord {
  boothCode: string;
  hall?: string;
  shopName?: string;
  ip?: string;
  done?: boolean;
  status?: StopStatus;
  budgetYuan?: number;
  note?: string;
  wantedWorks?: string[];
  workMeta?: Record<string, WorkItemMeta>;
}

export interface BackupFilePayload {
  app: 'cp33-map';
  version: 2;
  exportedAt: string;
  entryMode: EntryTicketMode;
  routeStart?: RouteStartPoint;
  selectedIpIds: string[];
  selectedSectionIndices: number[];
  stops: BackupStopRecord[];
}

export interface DecodedPlan {
  entryMode: EntryTicketMode;
  routeStart?: RouteStartPoint;
  stops: RouteStop[];
  selectedIpIds: string[];
  selectedSectionIndices: number[];
  skippedBooths: number;
}

export type ParseImportResult =
  | { ok: true; source: 'link' | 'json'; data: DecodedPlan }
  | { ok: false; error: string };

function normalizeEntryMode(val: unknown): EntryTicketMode {
  return val === 'vip' || val === 'coser' || val === 'regular' ? val : 'regular';
}

function normalizeRouteStart(
  val: unknown,
  fallbackEntryMode: EntryTicketMode,
  boothByCode: Map<string, CompactBooth>
): RouteStartPoint {
  if (Array.isArray(val) && val.length >= 2) {
    if (val[0] === 'h' && typeof val[1] === 'string' && VALID_HALL_KEYS.has(val[1] as HallKey)) {
      return { kind: 'hall', hall: val[1] as HallKey };
    }
    if (val[0] === 'b' && typeof val[1] === 'string') {
      const b = boothByCode.get(val[1].trim().toUpperCase());
      if (b) {
        return {
          kind: 'booth',
          boothCode: b.c,
          hall: b.h,
          x: b.x + b.w / 2,
          y: b.y + b.ht / 2,
          label: b.sn || b.cn || undefined,
        };
      }
    }
  }
  if (val && typeof val === 'object' && !Array.isArray(val)) {
    const obj = val as Record<string, unknown>;
    if (obj.kind === 'gate') {
      return { kind: 'gate', entryMode: normalizeEntryMode(obj.entryMode ?? fallbackEntryMode) };
    }
    if (obj.kind === 'hall' && typeof obj.hall === 'string' && VALID_HALL_KEYS.has(obj.hall as HallKey)) {
      return { kind: 'hall', hall: obj.hall as HallKey };
    }
    if (obj.kind === 'booth' && typeof obj.boothCode === 'string') {
      const b = boothByCode.get(obj.boothCode.trim().toUpperCase());
      if (b) {
        return {
          kind: 'booth',
          boothCode: b.c,
          hall: b.h,
          x: b.x + b.w / 2,
          y: b.y + b.ht / 2,
          label: b.sn || b.cn || undefined,
        };
      }
    }
  }
  return { kind: 'gate', entryMode: fallbackEntryMode };
}

function normalizeWanted(val: unknown): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of val) {
    const s = String(item ?? '').trim();
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function normalizeIpIds(val: unknown, validIpIds?: Set<string>): string[] {
  if (!Array.isArray(val)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of val) {
    if (typeof item !== 'string') continue;
    const s = item.trim();
    if (!s || seen.has(s)) continue;
    if (validIpIds && !validIpIds.has(s)) continue;
    seen.add(s);
    out.push(s);
  }
  return out;
}

function normalizeSectionIndices(val: unknown, maxLen: number): number[] {
  if (!Array.isArray(val)) return [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const item of val) {
    const n = typeof item === 'number' ? item : Number(item);
    if (!Number.isInteger(n) || n < 0 || n >= maxLen || seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

function normalizeStatus(val: unknown, fallbackDone: boolean): StopStatus {
  if (val === 'todo' || val === 'bought' || val === 'soldout') return val;
  return fallbackDone ? 'bought' : 'todo';
}

function normalizePrice(val: unknown): number | undefined {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0 || n > 1000000) return undefined;
  return Math.round(n * 100) / 100;
}

function normalizeWorkMeta(val: unknown): Record<string, WorkItemMeta> | undefined {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return undefined;
  const out: Record<string, WorkItemMeta> = {};
  for (const [k, raw] of Object.entries(val as Record<string, unknown>)) {
    const key = k.trim();
    if (!key || !raw || typeof raw !== 'object') continue;
    const obj = raw as Record<string, unknown>;
    const meta: WorkItemMeta = {};
    const price = normalizePrice(obj.price);
    if (price !== undefined) meta.price = price;
    if (obj.status === 'todo' || obj.status === 'bought' || obj.status === 'soldout') {
      meta.status = obj.status;
    }
    if (typeof obj.note === 'string' && obj.note.trim()) {
      meta.note = obj.note.trim().slice(0, 120);
    }
    if (meta.price !== undefined || meta.status || meta.note) {
      out[key] = meta;
    }
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

function buildRouteStop(
  booth: CompactBooth,
  sections: SectionInfo[],
  index: number,
  done: boolean,
  wanted: string[],
  extras?: {
    status?: StopStatus;
    budgetYuan?: number;
    note?: string;
    workMeta?: Record<string, WorkItemMeta>;
  }
): RouteStop {
  const sec = sections[booth.si];
  const status = extras?.status ?? (done ? 'bought' : 'todo');
  return {
    id: `${booth.c}-sync-${Date.now()}-${index}`,
    boothCode: booth.c,
    hall: booth.h,
    shopName: booth.sn,
    circleName: booth.cn,
    sectionRaw: sec?.raw || '',
    sectionPlain: sec?.plain || '',
    ip: sec?.ip || sec?.raw || booth.c,
    x: booth.x + booth.w / 2,
    y: booth.y + booth.ht / 2,
    done: status === 'bought',
    ...(status !== 'todo' ? { status } : {}),
    ...(extras?.budgetYuan !== undefined ? { budgetYuan: extras.budgetYuan } : {}),
    ...(extras?.note ? { note: extras.note } : {}),
    ...(wanted.length > 0 ? { wantedWorks: wanted } : {}),
    ...(extras?.workMeta ? { workMeta: extras.workMeta } : {}),
  };
}

/** Encode route plan + selected IP/section favorites into a compact UTF-8-safe #plan=... URL hash */
export function encodePlanHash(
  entryMode: EntryTicketMode,
  stops: RouteStop[],
  selectedIpIds: Iterable<string> = [],
  selectedSectionIndices: Iterable<number> = [],
  routeStart?: RouteStartPoint
): string {
  const ips = Array.from(new Set(Array.from(selectedIpIds).filter((x) => typeof x === 'string' && x.trim())));
  const secs = Array.from(new Set(Array.from(selectedSectionIndices).filter((n) => Number.isInteger(n) && n >= 0)));
  const st: CompactSyncPayload['st'] =
    routeStart?.kind === 'hall'
      ? ['h', routeStart.hall]
      : routeStart?.kind === 'booth'
      ? ['b', routeStart.boothCode]
      : undefined;
  const payload: CompactSyncPayload = {
    v: 2,
    m: routeStart?.kind === 'gate' ? routeStart.entryMode : entryMode,
    ...(st ? { st } : {}),
    s: stops.map((stItem) =>
      stItem.wantedWorks && stItem.wantedWorks.length > 0
        ? [stItem.boothCode, stItem.done ? 1 : 0, normalizeWanted(stItem.wantedWorks)]
        : [stItem.boothCode, stItem.done ? 1 : 0]
    ),
    ...(ips.length > 0 ? { ips } : {}),
    ...(secs.length > 0 ? { secs } : {}),
  };
  const json = JSON.stringify(payload);
  const bytes = new TextEncoder().encode(json);
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  const b64 = btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
  return `#plan=${b64}`;
}

/** Extract base64url payload from #plan=..., full URL, shared chat message containing URL, or raw token */
function extractPlanToken(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const hashMatch = trimmed.match(/#plan=([A-Za-z0-9_-]+)/);
  if (hashMatch && hashMatch[1]) return hashMatch[1];
  if (/^[A-Za-z0-9_-]{8,}$/.test(trimmed)) return trimmed;
  return null;
}

/** Decode a #plan=... URL hash (or full URL / raw token) back into DecodedPlan */
export function decodePlanHash(
  input: string,
  boothByCode: Map<string, CompactBooth>,
  sections: SectionInfo[],
  validIpIds?: Set<string>
): DecodedPlan | null {
  const token = extractPlanToken(input);
  if (!token) return null;
  try {
    const b64 = token.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as CompactSyncPayload;
    if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.s)) return null;

    const entryMode = normalizeEntryMode(parsed.m);
    const routeStart = normalizeRouteStart(parsed.st, entryMode, boothByCode);
    const stops: RouteStop[] = [];
    const seen = new Set<string>();
    let skippedBooths = 0;

    for (let i = 0; i < parsed.s.length; i++) {
      const entry = parsed.s[i];
      if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
      const code = entry[0].trim().toUpperCase();
      if (!code || seen.has(code)) continue;
      const booth = boothByCode.get(code);
      if (!booth) {
        skippedBooths += 1;
        continue;
      }
      seen.add(code);
      const wanted = normalizeWanted(entry[2]);
      stops.push(buildRouteStop(booth, sections, i, entry[1] === 1, wanted));
    }

    const selectedIpIds = normalizeIpIds(parsed.ips, validIpIds);
    const selectedSectionIndices = normalizeSectionIndices(parsed.secs, sections.length);

    return { entryMode, routeStart, stops, selectedIpIds, selectedSectionIndices, skippedBooths };
  } catch {
    return null;
  }
}

/** Build a human-readable JSON backup file covering route stops, wanted works, ticket mode & IP/section favorites */
export function exportBackupJson(params: {
  entryMode: EntryTicketMode;
  routeStart?: RouteStartPoint;
  stops: RouteStop[];
  selectedIpIds: Iterable<string>;
  selectedSectionIndices: Iterable<number>;
}): string {
  const payload: BackupFilePayload = {
    app: 'cp33-map',
    version: 2,
    exportedAt: new Date().toISOString(),
    entryMode: params.entryMode,
    ...(params.routeStart ? { routeStart: params.routeStart } : {}),
    selectedIpIds: Array.from(new Set(Array.from(params.selectedIpIds).filter((x) => typeof x === 'string' && x.trim()))),
    selectedSectionIndices: Array.from(
      new Set(Array.from(params.selectedSectionIndices).filter((n) => Number.isInteger(n) && n >= 0))
    ),
    stops: params.stops.map((st) => ({
      boothCode: st.boothCode,
      hall: st.hall,
      shopName: st.shopName || st.circleName || '',
      ip: st.ip,
      done: Boolean(st.done),
      ...(st.status ? { status: st.status } : {}),
      ...(typeof st.budgetYuan === 'number' ? { budgetYuan: st.budgetYuan } : {}),
      ...(st.note ? { note: st.note } : {}),
      wantedWorks: st.wantedWorks && st.wantedWorks.length > 0 ? normalizeWanted(st.wantedWorks) : [],
      ...(st.workMeta && Object.keys(st.workMeta).length > 0 ? { workMeta: st.workMeta } : {}),
    })),
  };
  return JSON.stringify(payload, null, 2);
}

/** Build timestamped local filename for exported backup JSON */
export function buildBackupFilename(now = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  return `cp33-plan-${stamp}.json`;
}

/** Unified parser supporting JSON backup files, raw RouteStop[] JSON, #plan=... links, full URLs, or raw sync tokens */
export function parseBackupInput(
  rawInput: string,
  boothByCode: Map<string, CompactBooth>,
  sections: SectionInfo[],
  validIpIds?: Set<string>
): ParseImportResult {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return { ok: false, error: '请先选择 JSON 备份文件，或粘贴同步链接 / JSON 内容。' };
  }

  // 1. Try JSON backup format
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    try {
      const parsed = JSON.parse(trimmed);
      let entryMode: EntryTicketMode = 'regular';
      let routeStart: RouteStartPoint | undefined;
      let rawStops: unknown[] = [];
      let selectedIpIds: string[] = [];
      let selectedSectionIndices: number[] = [];

      if (Array.isArray(parsed)) {
        rawStops = parsed;
      } else if (parsed && typeof parsed === 'object') {
        const obj = parsed as Record<string, unknown>;
        // Also support someone pasting raw CompactSyncPayload JSON
        if (Array.isArray(obj.s) && !Array.isArray(obj.stops)) {
          entryMode = normalizeEntryMode(obj.m);
          routeStart = normalizeRouteStart(obj.st, entryMode, boothByCode);
          selectedIpIds = normalizeIpIds(obj.ips, validIpIds);
          selectedSectionIndices = normalizeSectionIndices(obj.secs, sections.length);
          const stops: RouteStop[] = [];
          const seen = new Set<string>();
          let skippedBooths = 0;
          for (let i = 0; i < obj.s.length; i++) {
            const entry = obj.s[i];
            if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
            const code = entry[0].trim().toUpperCase();
            if (!code || seen.has(code)) continue;
            const booth = boothByCode.get(code);
            if (!booth) {
              skippedBooths += 1;
              continue;
            }
            seen.add(code);
            stops.push(buildRouteStop(booth, sections, i, entry[1] === 1, normalizeWanted(entry[2])));
          }
          if (stops.length === 0 && selectedIpIds.length === 0 && selectedSectionIndices.length === 0) {
            return { ok: false, error: '备份内容里没有有效的 CP33 摊位或 IP 收藏记录。' };
          }
          return {
            ok: true,
            source: 'json',
            data: { entryMode, routeStart, stops, selectedIpIds, selectedSectionIndices, skippedBooths },
          };
        }

        entryMode = normalizeEntryMode(obj.entryMode);
        routeStart = obj.routeStart
          ? normalizeRouteStart(obj.routeStart, entryMode, boothByCode)
          : { kind: 'gate', entryMode };
        if (Array.isArray(obj.stops)) rawStops = obj.stops;
        selectedIpIds = normalizeIpIds(obj.selectedIpIds, validIpIds);
        selectedSectionIndices = normalizeSectionIndices(obj.selectedSectionIndices, sections.length);
      } else {
        return { ok: false, error: 'JSON 格式不符合 CP33 备份规范。' };
      }

      const stops: RouteStop[] = [];
      const seen = new Set<string>();
      let skippedBooths = 0;

      for (let i = 0; i < rawStops.length; i++) {
        const item = rawStops[i];
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const codeRaw = typeof rec.boothCode === 'string' ? rec.boothCode : typeof rec.c === 'string' ? rec.c : '';
        const code = codeRaw.trim().toUpperCase();
        if (!code || seen.has(code)) continue;
        const booth = boothByCode.get(code);
        if (!booth) {
          skippedBooths += 1;
          continue;
        }
        seen.add(code);
        const status = normalizeStatus(rec.status, Boolean(rec.done));
        const budgetYuan = normalizePrice(rec.budgetYuan);
        const note = typeof rec.note === 'string' && rec.note.trim() ? rec.note.trim().slice(0, 120) : undefined;
        const workMeta = normalizeWorkMeta(rec.workMeta);
        stops.push(
          buildRouteStop(booth, sections, i, status === 'bought', normalizeWanted(rec.wantedWorks), {
            status,
            budgetYuan,
            note,
            workMeta,
          })
        );
      }

      if (stops.length === 0 && selectedIpIds.length === 0 && selectedSectionIndices.length === 0) {
        return {
          ok: false,
          error:
            skippedBooths > 0
              ? `未能匹配到有效的 CP33 摊号（跳过 ${skippedBooths} 条无效记录）。`
              : 'JSON 文件里没有可导入的路线摊位或 IP 收藏。',
        };
      }

      return {
        ok: true,
        source: 'json',
        data: { entryMode, routeStart, stops, selectedIpIds, selectedSectionIndices, skippedBooths },
      };
    } catch {
      return { ok: false, error: 'JSON 解析失败，请检查文件是否完整未被截断。' };
    }
  }

  // 2. Try #plan=... sync link / full URL / raw token
  const decoded = decodePlanHash(trimmed, boothByCode, sections, validIpIds);
  if (
    decoded &&
    (decoded.stops.length > 0 || decoded.selectedIpIds.length > 0 || decoded.selectedSectionIndices.length > 0)
  ) {
    return { ok: true, source: 'link', data: decoded };
  }

  return {
    ok: false,
    error: '无法识别该内容：请粘贴完整的「同步链接」（含 #plan=...）、同步口令，或上传 CP33 导出的 .json 文件。',
  };
}
