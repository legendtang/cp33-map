// Cloudflare Pages Function: CP33 exact circle works API + optional logged-in enrichment
// - Default (scope=cp33): uses official /allcpp/circle/allEventBenZi.do (exact CP33 sub_event_id=8244)
//   When optional Cloudflare Secret env.CPP_COOKIE is set, enriches with /allcpp/doujinshi/getEventMainDoujinshiList.do
//   (adding specs/price extras & multi-page samplePics directly!).
// - If scope=cp33 returns 0 works on page 1 (or scope=all is requested), falls back to /mobilepage/circle/allBenZi.do.

interface Env {
  CPP_COOKIE?: string;
}

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';
const IMAGE_CDN = 'https://imagecdn3.allcpp.cn/upload';

function normalizeImageUrl(raw: unknown): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  if (s.startsWith('//')) return `https:${s}`;
  if (s.startsWith('/upload/')) return `https://imagecdn3.allcpp.cn${s}`;
  if (s.startsWith('/')) return `${IMAGE_CDN}${s}`;
  return `${IMAGE_CDN}/${s}`;
}

function mapBenZiRow(r: any, confirmedCp33: boolean) {
  return {
    id: Number(r.doujinshiID ?? r.id ?? 0),
    name: String(r.name || '').trim(),
    type: String(r.typeName || '').trim(),
    theme: String(r.themeAlias || '').trim(),
    tags: String(r.tag || '')
      .split('|')
      .map((t: string) => t.trim())
      .filter(Boolean),
    intro: String(r.intro || '').trim().slice(0, 260),
    cover: normalizeImageUrl(r.coverPicUrl || r.doujinshiCoverUrl || ''),
    saleStatus: r.saleStatus ?? r.sellStatus ?? null,
    authors: Array.isArray(r.authorList)
      ? r.authorList.map((a: any) => String(a?.name || a?.nickname || '').trim()).filter(Boolean)
      : [],
    cppUrl: r.doujinshiID || r.id ? `https://www.allcpp.cn/d/${r.doujinshiID ?? r.id}.do` : '',
    confirmedCp33,
    source: confirmedCp33 ? 'event' : 'history',
  };
}

function mapAuthEventMainRow(r: any) {
  const extras: Array<{ name: string; value: string }> = [];
  if (Array.isArray(r.extraList)) {
    for (const ex of r.extraList) {
      const name = String(ex?.extraName || '').trim();
      const value = String(ex?.extraContent || '').trim();
      if (name && value) extras.push({ name, value });
    }
  }
  const samplePics: string[] = [];
  if (Array.isArray(r.samplePicList)) {
    for (const p of r.samplePicList) {
      const u = normalizeImageUrl(p?.orgUrl || p?.picUrl || p?.url || '');
      if (u && !samplePics.includes(u)) samplePics.push(u);
    }
  }
  const id = Number(r.id ?? r.doujinshiID ?? 0);
  return {
    id,
    name: String(r.name || '').trim(),
    type: String(r.typeName || '').trim(),
    theme: String(r.themeAlias || '').trim(),
    tags: String(r.tag || '')
      .split('|')
      .map((t: string) => t.trim())
      .filter(Boolean),
    intro: String(r.intro || '').trim().slice(0, 260),
    cover: normalizeImageUrl(r.coverPicUrl || ''),
    saleStatus: r.sellStatus ?? r.saleStatus ?? null,
    authors: Array.isArray(r.authorList)
      ? r.authorList.map((a: any) => String(a?.nickname || a?.name || '').trim()).filter(Boolean)
      : [],
    cppUrl: id ? `https://www.allcpp.cn/d/${id}.do` : '',
    confirmedCp33: true,
    source: 'event' as const,
    ...(extras.length > 0 ? { extras } : {}),
    ...(samplePics.length > 0 ? { samplePics: samplePics.slice(0, 10) } : {}),
  };
}

async function fetchJson(url: string, cookie?: string, ttl = 1800): Promise<any | null> {
  const headers: Record<string, string> = {
    'User-Agent': UA,
    Accept: 'application/json',
    errorWrap: 'json',
    Referer: 'https://cp.allcpp.cn/',
  };
  if (cookie) {
    headers.Cookie = cookie;
    headers.Origin = 'https://cp.allcpp.cn';
  }
  const resp = await fetch(url, {
    headers,
    cf: cookie
      ? undefined
      : ({
          cacheEverything: true,
          cacheTtl: ttl,
        } as RequestInitCfProperties),
  });
  if (!resp.ok) return null;
  const text = (await resp.text()).trim();
  if (!text || text.startsWith('<')) return null;
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const circleId = (url.searchParams.get('circleId') || '').trim();
  const scope = (url.searchParams.get('scope') || 'cp33').trim().toLowerCase() === 'all' ? 'all' : 'cp33';
  const page = Math.max(1, Math.min(20, Number(url.searchParams.get('page') || '1') || 1));
  const pageSize = Math.max(1, Math.min(50, Number(url.searchParams.get('pageSize') || '30') || 30));

  if (!/^\d{1,12}$/.test(circleId)) {
    return new Response(JSON.stringify({ ok: false, error: 'Invalid circleId' }), {
      status: 400,
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });
  }

  const cppCookie = (context.env?.CPP_COOKIE || '').trim();

  try {
    // 1. Exact CP33 registered works (prefer logged-in enriched endpoint when CPP_COOKIE secret is configured)
    if (scope === 'cp33') {
      if (cppCookie) {
        const authUrl = `https://www.allcpp.cn/allcpp/doujinshi/getEventMainDoujinshiList.do?eventmainid=7454&circleid=${circleId}&pageindex=${page}&pagesize=${pageSize}`;
        const authParsed = await fetchJson(authUrl, cppCookie, 600);
        const authRes = authParsed?.result;
        if (authRes && Array.isArray(authRes.list) && authRes.list.length > 0) {
          const works = authRes.list.map(mapAuthEventMainRow);
          return new Response(
            JSON.stringify({
              ok: true,
              circleId,
              scope: 'cp33',
              authEnriched: true,
              fallbackHistory: false,
              total: Number(authRes.total || works.length),
              page,
              pageCount: Number(authRes.pageCount || Math.ceil(Number(authRes.total || works.length) / pageSize) || 1),
              works,
              note: '来自 CPP 登录态精确接口 getEventMainDoujinshiList.do（CP33 官方登记参展刊物，含规格与试阅图）',
            }),
            {
              status: 200,
              headers: {
                'Content-Type': 'application/json; charset=utf-8',
                'Cache-Control': 'public, max-age=600, s-maxage=600',
                'Access-Control-Allow-Origin': '*',
              },
            }
          );
        }
      }

      const eventUrl = `https://www.allcpp.cn/allcpp/circle/allEventBenZi.do?circle_id=${circleId}&sub_event_id=8244&page=${page}&pageSize=${pageSize}`;
      const evParsed = await fetchJson(eventUrl, undefined, 1800);
      const evRes = evParsed?.result || {};
      const evRows = Array.isArray(evRes.rows) ? evRes.rows : [];
      if (evRows.length > 0 || page > 1) {
        const works = evRows.map((r: any) => mapBenZiRow(r, true));
        return new Response(
          JSON.stringify({
            ok: true,
            circleId,
            scope: 'cp33',
            authEnriched: false,
            fallbackHistory: false,
            total: Number(evRes.total || works.length),
            page: Number(evRes.page || page),
            pageCount: Number(evRes.pageCount || Math.ceil(Number(evRes.total || works.length) / pageSize) || 1),
            works,
            note: '来自 CPP 官方场地图接口 allEventBenZi.do（CP33 精确登记参展刊物）',
          }),
          {
            status: 200,
            headers: {
              'Content-Type': 'application/json; charset=utf-8',
              'Cache-Control': 'public, max-age=1800, s-maxage=1800',
              'Access-Control-Allow-Origin': '*',
            },
          }
        );
      }
    }

    // 2. Full history endpoint (explicit scope=all OR automatic fallback when CP33 sub-event has 0 linked works)
    const histUrl = `https://www.allcpp.cn/mobilepage/circle/allBenZi.do?circle_id=${circleId}&sub_event_id=8244&page=${page}&pageSize=${pageSize}`;
    const histParsed = await fetchJson(histUrl, undefined, 1800);
    if (!histParsed) {
      return new Response(
        JSON.stringify({ ok: false, error: 'CPP upstream returned non-JSON response' }),
        { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const result = histParsed?.result || {};
    const rows = Array.isArray(result.rows) ? result.rows : [];
    const works = rows.map((r: any) => mapBenZiRow(r, false));

    return new Response(
      JSON.stringify({
        ok: true,
        circleId,
        scope: 'all',
        authEnriched: false,
        fallbackHistory: scope === 'cp33',
        total: Number(result.total || works.length),
        page: Number(result.page || page),
        pageCount: Number(result.pageCount || Math.ceil(Number(result.total || works.length) / pageSize) || 1),
        works,
        note:
          scope === 'cp33'
            ? '该社团暂未在 CP33 子活动下单独绑定刊物，以下自动回退展示社团历史公开刊物供参考'
            : '来自 CPP 公开接口 allBenZi.do（社团全部历史公开刊物记录）',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=1800, s-maxage=1800',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ ok: false, error: err?.message || 'Upstream fetch failed' }),
      { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
};
