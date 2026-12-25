import type { CompactBooth, EntryTicketMode, RouteStop, SectionInfo } from '../types';

export interface CompactSyncPayload {
  /** Entry ticket mode */
  m: EntryTicketMode;
  /** Stops: [boothCode, done (0|1), wantedWorks[]] */
  s: Array<[string, 0 | 1, string[]?]>;
}

/** Encode route plan into a compact UTF-8-safe URL hash for PC -> Phone/iPad transfer */
export function encodePlanHash(entryMode: EntryTicketMode, stops: RouteStop[]): string {
  const payload: CompactSyncPayload = {
    m: entryMode,
    s: stops.map((st) =>
      st.wantedWorks && st.wantedWorks.length > 0
        ? [st.boothCode, st.done ? 1 : 0, st.wantedWorks.slice(0, 8)]
        : [st.boothCode, st.done ? 1 : 0]
    ),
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

/** Decode a #plan=... URL hash back into EntryTicketMode + full RouteStop[] */
export function decodePlanHash(
  hash: string,
  boothByCode: Map<string, CompactBooth>,
  sections: SectionInfo[]
): { entryMode: EntryTicketMode; stops: RouteStop[] } | null {
  if (!hash || !hash.startsWith('#plan=')) return null;
  try {
    const raw = hash.slice('#plan='.length).trim();
    if (!raw) return null;
    const b64 = raw.replace(/-/g, '+').replace(/_/g, '/');
    const pad = b64.length % 4 === 0 ? '' : '='.repeat(4 - (b64.length % 4));
    const bin = atob(b64 + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) {
      bytes[i] = bin.charCodeAt(i);
    }
    const parsed = JSON.parse(new TextDecoder().decode(bytes)) as CompactSyncPayload;
    if (!parsed || !Array.isArray(parsed.s)) return null;

    const entryMode: EntryTicketMode =
      parsed.m === 'vip' || parsed.m === 'coser' || parsed.m === 'regular' ? parsed.m : 'regular';

    const stops: RouteStop[] = [];
    const seen = new Set<string>();
    for (let i = 0; i < parsed.s.length; i++) {
      const entry = parsed.s[i];
      if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;
      const code = entry[0].toUpperCase();
      if (seen.has(code)) continue;
      const booth = boothByCode.get(code);
      if (!booth) continue;
      seen.add(code);
      const sec = sections[booth.si];
      const wanted = Array.isArray(entry[2])
        ? entry[2].map((w) => String(w || '').trim()).filter(Boolean).slice(0, 8)
        : undefined;
      stops.push({
        id: `${booth.c}-sync-${i}`,
        boothCode: booth.c,
        hall: booth.h,
        shopName: booth.sn,
        circleName: booth.cn,
        sectionRaw: sec?.raw || '',
        sectionPlain: sec?.plain || '',
        ip: sec?.ip || sec?.raw || booth.c,
        x: booth.x + booth.w / 2,
        y: booth.y + booth.ht / 2,
        done: entry[1] === 1,
        ...(wanted && wanted.length > 0 ? { wantedWorks: wanted } : {}),
      });
    }
    return { entryMode, stops };
  } catch {
    return null;
  }
}
