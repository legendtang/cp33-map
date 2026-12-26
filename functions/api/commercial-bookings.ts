// Cloudflare Pages Function: Live logged-in ALLCPP commercial/enterprise booth booking sessions proxy
// Requires Cloudflare Pages Secret `CPP_COOKIE` (never committed to repo).
// When CPP_COOKIE is unset, returns { ok: false, fallback: 'static' } so the frontend seamlessly uses /data/commercial-extra.json.

interface Env {
  CPP_COOKIE?: string;
}

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IMAGE_CDN = 'https://imagecdn3.allcpp.cn/upload';
const EVENT_MAIN_ID = '7454';
const BOOTH_CODE_RE = /(?<![A-Za-z0-9])(CP[ABCGS]\d{2})(?![0-9])/i;

const LOCATION_ALIAS_MAP: Record<string, string> = {
  '《他予回声》展台': 'CPS05',
  他予回声: 'CPS05',
};

function normalizeImageUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('/upload/')) return `https://imagecdn3.allcpp.cn${s}`;
  if (s.startsWith('/')) return `${IMAGE_CDN}${s}`;
  return `${IMAGE_CDN}/${s}`;
}

function resolveBoothCode(location: string, projectName: string): string {
  const loc = String(location || '').trim();
  const m = loc.match(BOOTH_CODE_RE);
  if (m) return m[1].toUpperCase();
  for (const [alias, code] of Object.entries(LOCATION_ALIAS_MAP)) {
    if (loc.includes(alias) || String(projectName || '').includes(alias)) return code;
  }
  return '';
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cookie = (context.env?.CPP_COOKIE || '').trim();
  if (!cookie) {
    return new Response(
      JSON.stringify({
        ok: false,
        fallback: 'static',
        error: '未配置实时登录态 Secret（CPP_COOKIE），当前展示已同步的官方登录态快照数据',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=120',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }

  const url = new URL(context.request.url);
  const filterBooth = (url.searchParams.get('boothCode') || '').trim().toUpperCase();

  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'application/json',
    errorWrap: 'json',
    Origin: 'https://cp.allcpp.cn',
    Referer: 'https://cp.allcpp.cn/',
    Cookie: cookie,
  };

  try {
    const gResp = await fetch(
      `https://www.allcpp.cn/api/booking/group/list?eventMainId=${EVENT_MAIN_ID}`,
      { headers }
    );
    if (!gResp.ok) {
      return new Response(
        JSON.stringify({
          ok: false,
          fallback: 'static',
          error: `CPP 预约接口返回 HTTP ${gResp.status}（可能登录态已过期）`,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }
    const gJson: any = await gResp.json();
    const groups: Array<{ id: number; groupName: string }> = Array.isArray(gJson?.result)
      ? gJson.result
      : [];

    const byBooth: Record<string, any> = {};
    let totalSessions = 0;

    await Promise.all(
      groups.map(async (g) => {
        const sResp = await fetch(
          `https://www.allcpp.cn/api/booking/session/list?groupId=${g.id}&page=1&pageSize=200`,
          { headers }
        );
        if (!sResp.ok) return;
        const sJson: any = await sResp.json();
        const rows: any[] = Array.isArray(sJson?.result?.data) ? sJson.result.data : [];
        for (const row of rows) {
          const loc = String(row.location || '').trim();
          const proj = String(row.projectName || '').trim();
          const code = resolveBoothCode(loc, proj);
          if (filterBooth && code !== filterBooth) continue;
          const key = code || `LOC:${loc || proj}`;
          if (!byBooth[key]) {
            byBooth[key] = {
              boothCode: code,
              locationRaw: loc,
              projects: [],
              covers: [],
              sessions: [],
            };
          }
          const entry = byBooth[key];
          if (proj && !entry.projects.includes(proj)) entry.projects.push(proj);
          const cover = normalizeImageUrl(row.coverUrl);
          if (cover && !entry.covers.includes(cover)) entry.covers.push(cover);
          const tags = String(row.sessionTags || '')
            .split(',')
            .map((t: string) => t.trim())
            .filter(Boolean);
          entry.sessions.push({
            id: Number(row.id || 0),
            group: String(g.groupName || '').trim(),
            boothId: Number(row.boothId || 0),
            boothName: String(row.boothName || '').trim(),
            projectName: proj,
            location: loc,
            timeText: String(row.sessionTimeText || '').trim(),
            bookingOpenTime: String(row.bookingOpenTime || '').trim(),
            detail: String(row.sessionDetail || '').trim(),
            cover,
            tags,
            minAge: row.minAge ?? null,
            maxAge: row.maxAge ?? null,
            genderLimit: Number(row.genderLimit || 0),
            remainQuota: row.remainQuota ?? null,
          });
          totalSessions += 1;
        }
      })
    );

    for (const entry of Object.values(byBooth)) {
      entry.sessions.sort((a: any, b: any) =>
        `${a.group}|${a.timeText}|${a.boothName}|${a.id}`.localeCompare(
          `${b.group}|${b.timeText}|${b.boothName}|${b.id}`
        )
      );
    }

    return new Response(
      JSON.stringify({
        ok: true,
        live: true,
        updatedAt: new Date().toISOString(),
        totalSessions,
        bookingsByBooth: byBooth,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=60, s-maxage=60',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ ok: false, fallback: 'static', error: err?.message || 'Live fetch failed' }),
      { status: 200, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
};
