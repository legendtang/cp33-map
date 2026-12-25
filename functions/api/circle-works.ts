// Cloudflare Pages Function: proxy CPP public circle works API with edge caching & CORS
interface Env {}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const circleId = (url.searchParams.get('circleId') || '').trim();
  const page = Math.max(1, Math.min(20, Number(url.searchParams.get('page') || '1') || 1));
  const pageSize = Math.max(1, Math.min(50, Number(url.searchParams.get('pageSize') || '30') || 30));

  if (!/^\d{1,12}$/.test(circleId)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Invalid circleId' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const upstream = `https://www.allcpp.cn/mobilepage/circle/allBenZi.do?circle_id=${circleId}&sub_event_id=8244&page=${page}&pageSize=${pageSize}`;

  try {
    const resp = await fetch(upstream, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'application/json',
      },
      cf: {
        cacheEverything: true,
        cacheTtl: 1800,
      } as RequestInitCfProperties,
    });

    const text = await resp.text();
    let parsed: any = null;
    try {
      parsed = JSON.parse(text);
    } catch {
      return new Response(
        JSON.stringify({ ok: false, error: 'CPP upstream returned non-JSON response', status: resp.status }),
        { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const result = parsed?.result || {};
    const rows = Array.isArray(result.rows) ? result.rows : [];
    const works = rows.map((r: any) => ({
      id: r.doujinshiID ?? 0,
      name: String(r.name || '').trim(),
      type: String(r.typeName || '').trim(),
      theme: String(r.themeAlias || '').trim(),
      tags: String(r.tag || '')
        .split('|')
        .map((t: string) => t.trim())
        .filter(Boolean),
      intro: String(r.intro || '').trim().slice(0, 260),
      cover: r.coverPicUrl || '',
      saleStatus: r.saleStatus ?? null,
      authors: Array.isArray(r.authorList)
        ? r.authorList.map((a: any) => String(a?.name || '').trim()).filter(Boolean)
        : [],
      cppUrl: r.doujinshiID ? `https://www.allcpp.cn/d/${r.doujinshiID}.do` : '',
    }));

    return new Response(
      JSON.stringify({
        ok: true,
        circleId,
        total: Number(result.total || works.length),
        page: Number(result.page || page),
        pageCount: Number(result.pageCount || 1),
        works,
        note: '来自 CPP 公开接口 allBenZi.do（社团参展刊物记录，现场现货以摊主为准）',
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
