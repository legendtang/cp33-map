// Cloudflare Pages Function: Live logged-in CP33 full-exhibition doujinshi search (/api/doujinshi/search.do)
// Requires Cloudflare Pages Secret `CPP_COOKIE` (never committed to repo).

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

export const onRequestGet: PagesFunction<Env> = async (context) => {
  const cookie = (context.env?.CPP_COOKIE || '').trim();
  if (!cookie) {
    return new Response(
      JSON.stringify({
        ok: false,
        requiresAuth: true,
        error: '全展实时搜刊需要配置 Cloudflare Secret CPP_COOKIE',
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  }

  const url = new URL(context.request.url);
  const MAX_PAGE = 20;
  const q = (url.searchParams.get('q') || '').trim();
  const page = Math.max(1, Math.min(MAX_PAGE, Number(url.searchParams.get('page') || '1') || 1));
  const pageSize = Math.max(1, Math.min(30, Number(url.searchParams.get('pageSize') || '20') || 20));
  const orderBy = url.searchParams.get('orderBy') === '1' ? 1 : 0;

  if (!q || q.length > 60) {
    return new Response(
      JSON.stringify({ ok: false, error: '请输入 1-60 字关键词' }),
      { status: 400, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }

  const upstream = `https://www.allcpp.cn/api/doujinshi/search.do?eventId=8244&keyword=${encodeURIComponent(
    q
  )}&orderBy=${orderBy}&pageIndex=${page}&pageSize=${pageSize}`;

  try {
    const resp = await fetch(upstream, {
      headers: {
        'User-Agent': UA,
        Accept: 'application/json',
        errorWrap: 'json',
        Referer: 'https://www.allcpp.cn/allcpp/event/eventdoujinshi.do?event=7454',
        Cookie: cookie,
      },
    });
    const text = (await resp.text()).trim();
    if (!resp.ok || !text || text.startsWith('<')) {
      return new Response(
        JSON.stringify({ ok: false, error: `CPP 搜刊接口返回 HTTP ${resp.status}（可能登录态失效）` }),
        { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
      );
    }

    const parsed: any = JSON.parse(text);
    const res = parsed?.result || {};
    const list: any[] = Array.isArray(res.list) ? res.list : [];
    const works = list.map((r: any) => {
      const evList: any[] = Array.isArray(r.eventList) ? r.eventList : [];
      const cp33Ev =
        evList.find((e: any) => Number(e?.eventID) === 8244 || Number(e?.eventMainId) === 7454) ||
        evList[0] ||
        null;
      const rawPos = String(cp33Ev?.position || '').trim();
      const authors: string[] = Array.isArray(r.authorList)
        ? r.authorList
            .map((a: any) => String(a?.authorName || a?.nickname || '').trim())
            .filter(Boolean)
        : [];
      if (authors.length === 0 && r.nickname) {
        authors.push(String(r.nickname).trim());
      }
      return {
        id: Number(r.doujinshiId || 0),
        name: String(r.doujinshiName || '').trim(),
        type: String(r.type || '').trim(),
        theme: String(r.themeAlias || '').trim(),
        tags: String(r.tag || '')
          .split('|')
          .map((t: string) => t.trim())
          .filter(Boolean),
        cover: normalizeImageUrl(r.coverPicUrl),
        circleId: String(cp33Ev?.circleId || r.circleID || '').trim(),
        circleName: String(cp33Ev?.circleName || r.circleName || '').trim(),
        boothCode: rawPos,
        boothName: String(cp33Ev?.positionName || '').trim(),
        authors,
        nickname: String(r.nickname || '').trim(),
        hotCount: Number(r.hotCount || 0),
        sellStatus: r.sellStatusCode ?? null,
        sellStatusLabel: String(r.sellStatus || '').trim(),
        cppUrl: r.doujinshiId ? `https://www.allcpp.cn/d/${r.doujinshiId}.do` : '',
      };
    });

    return new Response(
      JSON.stringify({
        ok: true,
        q,
        total: Number(res.total || works.length),
        page,
        pageSize,
        hasMore: page < MAX_PAGE && page * pageSize < Number(res.total || 0) && works.length === pageSize,
        works,
      }),
      {
        status: 200,
        headers: {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'public, max-age=300, s-maxage=300',
          'Access-Control-Allow-Origin': '*',
        },
      }
    );
  } catch (err: any) {
    return new Response(
      JSON.stringify({ ok: false, error: err?.message || 'Search upstream failed' }),
      { status: 502, headers: { 'Content-Type': 'application/json; charset=utf-8' } }
    );
  }
};
