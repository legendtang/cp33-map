// Cloudflare Pages Function: proxy CPP public doujinshi detail API (full intro, sample pics, specs)
interface Env {}

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const id = (url.searchParams.get('id') || '').trim();

  if (!/^\d{1,12}$/.test(id)) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Invalid doujinshi id' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const upstream = `https://www.allcpp.cn/allcpp/djs/detail.do?doujinshiID=${id}`;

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
        JSON.stringify({ ok: false, error: 'CPP detail upstream returned non-JSON', status: resp.status }),
        { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const r = parsed?.result;
    if (!r || typeof r !== 'object') {
      return new Response(
        JSON.stringify({ ok: false, error: '未找到该刊物的公开详情' }),
        { status: 404, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const cover = String(r.webCoverPicUrl || r.coverPicUrl || '').trim();
    const samples: string[] = [];
    if (cover) samples.push(cover);
    if (Array.isArray(r.samplePicList)) {
      for (const pic of r.samplePicList) {
        const u = String(pic?.orgUrl || pic?.url || '').trim();
        if (u && !samples.includes(u)) samples.push(u);
      }
    }

    const extras: Array<{ name: string; value: string }> = [];
    if (Array.isArray(r.doujinshiExtraList)) {
      for (const ex of r.doujinshiExtraList) {
        const name = String(ex?.extraName || '').trim();
        const value = String(ex?.extraContent || '').trim();
        if (name && value) extras.push({ name, value });
      }
    }

    const authors: string[] = [];
    for (const list of [r.authorList, r.otherAuthorList]) {
      if (Array.isArray(list)) {
        for (const a of list) {
          const n = String(a?.nickname || a?.name || '').trim();
          if (n && !authors.includes(n)) authors.push(n);
        }
      }
    }

    return new Response(
      JSON.stringify({
        ok: true,
        detail: {
          id: Number(r.doujinshiId || id),
          name: String(r.name || '').trim(),
          type: String(r.type || '').trim(),
          theme: String(r.themeAlias || '').trim(),
          intro: String(r.intro || '').trim(),
          tags: String(r.tag || '')
            .split('|')
            .map((t: string) => t.trim())
            .filter(Boolean),
          cover,
          images: samples,
          extras,
          authors,
          hotCount: Number(r.doujinshiHotCount || 0),
          sellStatus: r.sellStatus ?? null,
          cppUrl: `https://www.allcpp.cn/d/${r.doujinshiId || id}.do`,
        },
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
      JSON.stringify({ ok: false, error: err?.message || 'Upstream detail fetch failed' }),
      { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
};
