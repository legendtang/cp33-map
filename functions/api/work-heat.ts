// Cloudflare Pages Function: batched edge-cached CPP doujinshiHotCount fetcher
interface Env {}

const MAX_IDS_PER_BATCH = 16;

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const url = new URL(context.request.url);
  const rawIds = (url.searchParams.get('ids') || '').trim();
  const ids = Array.from(
    new Set(
      rawIds
        .split(',')
        .map((s) => s.trim())
        .filter((s) => /^\d{1,12}$/.test(s))
    )
  ).slice(0, MAX_IDS_PER_BATCH);

  if (ids.length === 0) {
    return new Response(
      JSON.stringify({ ok: false, error: 'Missing valid numeric ids' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const heats: Record<string, number> = {};

  await Promise.all(
    ids.map(async (id) => {
      const upstream = `https://www.allcpp.cn/allcpp/djs/detail.do?doujinshiID=${id}`;
      try {
        const resp = await fetch(upstream, {
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
            Accept: 'application/json',
          },
          cf: {
            cacheEverything: true,
            cacheTtl: 3600,
          } as RequestInitCfProperties,
        });
        if (!resp.ok) return;
        const parsed: any = await resp.json();
        const r = parsed?.result;
        if (r && typeof r.doujinshiHotCount === 'number' && Number.isFinite(r.doujinshiHotCount)) {
          heats[id] = r.doujinshiHotCount;
        }
      } catch {
        // Ignore individual upstream errors so partial batch still succeeds
      }
    })
  );

  return new Response(
    JSON.stringify({ ok: true, heats }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=1800, s-maxage=1800',
        'Access-Control-Allow-Origin': '*',
      },
    }
  );
};
