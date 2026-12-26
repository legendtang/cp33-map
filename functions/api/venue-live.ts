// Cloudflare Pages Function: Live public ALLCPP CP33 booth-map notice & hall gate switches
// Proxies https://www.allcpp.cn/booth_map_api/notice + /booth_map_api/switch with 60s edge cache.

const UA =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

export const onRequestGet: PagesFunction = async () => {
  const headers = {
    'User-Agent': UA,
    Accept: 'application/json',
    Origin: 'https://cp.allcpp.cn',
    Referer: 'https://cp.allcpp.cn/mobile/booth-map?eventId=7454',
  };

  try {
    const [noticeRes, switchRes] = await Promise.all([
      fetch('https://www.allcpp.cn/booth_map_api/notice?eventId=7454', { headers }),
      fetch('https://www.allcpp.cn/booth_map_api/switch?eventId=7454', { headers }),
    ]);

    let notice = '';
    let timestamp = 0;
    if (noticeRes.ok) {
      const nj: any = await noticeRes.json().catch(() => null);
      if (nj && typeof nj.message === 'string') {
        notice = nj.message.trim();
        timestamp = Number(nj.timestamp || 0);
      }
    }

    let gates: Record<string, boolean> = {};
    if (switchRes.ok) {
      const sj: any = await switchRes.json().catch(() => null);
      if (sj && sj.gates && typeof sj.gates === 'object') {
        gates = sj.gates;
      }
    }

    return new Response(
      JSON.stringify({
        ok: Boolean(notice || Object.keys(gates).length > 0),
        eventId: 7454,
        notice,
        timestamp,
        gates,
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
      JSON.stringify({ ok: false, error: err?.message || 'Upstream failed' }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }
};
