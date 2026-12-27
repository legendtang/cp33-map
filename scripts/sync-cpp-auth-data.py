#!/usr/bin/env python3
"""
Sync authenticated ALLCPP CP33 commercial/enterprise booth bookings & official CP33 sample works
into static, PII-free JSON datasets for cp33-map:
  1. public/data/commercial-extra.json  (from logged-in /api/booking/group/list + /api/booking/session/list)
  2. public/data/cp33-samples.json      (from https://api.allcpp.cn/search/comic/sample/works + /hot)

Auth source (NEVER written to output or repo):
  - Env var CPP_COOKIE (raw Cookie header string), OR
  - --cookie-file (default: /Users/tt/github/cppticket/cpp_config.json)
"""

from __future__ import annotations

import argparse
import datetime
import html
import json
import os
import re
import sys
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import httpx

REPO_ROOT = Path("/Volumes/PortableSSD/github/cp33-map")
OUT_DIR = REPO_ROOT / "public" / "data"
BOOTHS_JSON = OUT_DIR / "booths.json"
DEFAULT_COOKIE_FILE = Path("/Users/tt/github/cppticket/cpp_config.json")

EVENT_MAIN_ID = 7454
IMAGE_CDN = "https://imagecdn3.allcpp.cn/upload"

BOOTH_CODE_RE = re.compile(r"(?<![A-Za-z0-9])(CP[ABCGS]\d{2})(?![0-9])", re.I)

# High-precision extractor for CP33 booth codes mentioned in ALLCPP promo posts/captions
PROMO_HALL_MAP = {
    "1.1": "壹", "1": "壹", "一": "壹", "壹": "壹",
    "2.1": "贰", "2": "贰", "二": "贰", "贰": "贰",
    "3.1": "叁", "3": "叁", "三": "叁", "叁": "叁",
    "4.1": "肆", "4": "肆", "四": "肆", "肆": "肆",
    "5.1": "伍", "5": "伍", "五": "伍", "伍": "伍",
    "6.1": "陆", "6": "陆", "六": "陆", "陆": "陆",
    "8.1": "捌", "8": "捌", "八": "捌", "捌": "捌",
}
PROMO_BOOTH_RE = re.compile(
    r"(?<![A-Za-z0-9])(CP[ABCGS]\d{2}|创\d{1,3}|游[A-Za-z]?\d{1,3}|[壹贰叁肆伍陆捌][A-Za-z甲乙丙丁戊己庚辛壬癸]\d{1,3})(?![0-9])"
    r"|([1234568](?:\.1)?|[一二三四五六八])(?:号?馆|[Hh])[\s\-_·:：—【\[（(]*([A-Za-z甲乙丙丁戊己庚辛壬癸])[\s\-]*(\d{1,3})(?![0-9])"
)
HTML_TAG_RE = re.compile(r"<[^>]+>")

# Explicit verified fallback map when booking location text uses booth name instead of code
LOCATION_ALIAS_MAP = {
    "《他予回声》展台": "CPS05",
    "他予回声": "CPS05",
}


def normalize_image_url(raw: str | None) -> str:
    s = str(raw or "").strip()
    if not s:
        return ""
    if s.startswith("http://") or s.startswith("https://"):
        return s
    if s.startswith("//"):
        return "https:" + s
    if s.startswith("/upload/"):
        return f"https://imagecdn3.allcpp.cn{s}"
    if s.startswith("/"):
        return f"{IMAGE_CDN}{s}"
    return f"{IMAGE_CDN}/{s}"


def load_cookies_from_args(cookie_file: Path) -> dict[str, str]:
    env_cookie = os.environ.get("CPP_COOKIE", "").strip()
    if env_cookie:
        out: dict[str, str] = {}
        for part in env_cookie.split(";"):
            if "=" in part:
                k, v = part.split("=", 1)
                if k.strip():
                    out[k.strip()] = v.strip()
        if out:
            return out

    if not cookie_file.exists():
        raise FileNotFoundError(f"未找到登录态配置文件: {cookie_file}（也可通过 CPP_COOKIE 环境变量传入）")

    raw = json.loads(cookie_file.read_text(encoding="utf-8"))
    cookies: dict[str, str] = {}
    if isinstance(raw, dict):
        if isinstance(raw.get("cookies"), dict):
            cookies.update({str(k): str(v) for k, v in raw["cookies"].items() if v is not None})
        elif isinstance(raw.get("cookies"), list):
            for c in raw["cookies"]:
                if isinstance(c, dict) and c.get("name"):
                    cookies[str(c["name"])] = str(c.get("value", ""))
        elif isinstance(raw.get("cookie"), str):
            for part in raw["cookie"].split(";"):
                if "=" in part:
                    k, v = part.split("=", 1)
                    if k.strip():
                        cookies[k.strip()] = v.strip()
        else:
            for k in ("token", "JSESSIONID", "MARS_CID"):
                if raw.get(k):
                    cookies[k] = str(raw[k])
    if not cookies:
        raise ValueError(f"无法从 {cookie_file} 解析有效 Cookie")
    return cookies


def resolve_booth_code(location: str, project_name: str, com_booths: list[dict[str, Any]]) -> str:
    loc = str(location or "").strip()
    m = BOOTH_CODE_RE.search(loc)
    if m:
        return m.group(1).upper()

    for alias, code in LOCATION_ALIAS_MAP.items():
        if alias in loc or alias in str(project_name or ""):
            return code

    # Fuzzy match against known commercial booth shop names
    hay = f"{loc} {project_name}".lower()
    for b in com_booths:
        sn = str(b.get("sn") or "").strip()
        if len(sn) >= 2 and sn.lower() in hay:
            return str(b["c"]).upper()
    return ""


def classify_commercial_tier(code: str, sec_raw: str) -> str:
    c = code.upper()
    if c.startswith("CPS"):
        return "特装大展台"
    if c.startswith("CPB"):
        return "品牌商展"
    if c.startswith("CPA"):
        return "品牌工作室"
    if c.startswith("CPC"):
        return "作编交流/官方企划" if "作编" in sec_raw else "官方企划展位"
    if c.startswith("CPG"):
        return "官方放映/特设区"
    return "商业/企业摊"


def get_with_retry(cli: httpx.Client, url: str, params: dict[str, Any], tries: int = 3) -> httpx.Response:
    last_err: Exception | None = None
    for attempt in range(tries):
        try:
            return cli.get(url, params=params)
        except httpx.TimeoutException as e:
            last_err = e
            if attempt + 1 < tries:
                import time
                time.sleep(1.0 + attempt)
    assert last_err is not None
    raise last_err


def fetch_bookings(cli: httpx.Client, com_booths: list[dict[str, Any]]) -> dict[str, Any]:
    r_grp = get_with_retry(
        cli,
        "https://www.allcpp.cn/api/booking/group/list",
        {"eventMainId": EVENT_MAIN_ID},
    )
    if r_grp.status_code != 200:
        raise RuntimeError(f"/api/booking/group/list HTTP {r_grp.status_code}（请确认 ALLCPP 登录态有效）")
    g_json = r_grp.json()
    if not g_json.get("isSuccess"):
        raise RuntimeError(f"/api/booking/group/list failed: {g_json.get('message')}")
    groups = g_json.get("result") or []

    by_booth: dict[str, dict[str, Any]] = {}
    all_sessions_count = 0

    for g in groups:
        gid = g.get("id")
        gname = str(g.get("groupName") or f"G{gid}").strip()
        page = 1
        while True:
            r_ses = get_with_retry(
                cli,
                "https://www.allcpp.cn/api/booking/session/list",
                {"groupId": gid, "page": page, "pageSize": 200},
            )
            r_ses.raise_for_status()
            s_json = r_ses.json()
            res = s_json.get("result") or {}
            rows = res.get("data") or []
            if not rows:
                break

            for row in rows:
                loc = str(row.get("location") or "").strip()
                proj = str(row.get("projectName") or "").strip()
                booth_code = resolve_booth_code(loc, proj, com_booths)
                key = booth_code or f"LOC:{loc or proj}"
                entry = by_booth.setdefault(
                    key,
                    {
                        "boothCode": booth_code,
                        "locationRaw": loc,
                        "projects": [],
                        "covers": [],
                        "sessions": [],
                    },
                )
                if proj and proj not in entry["projects"]:
                    entry["projects"].append(proj)
                cover_url = normalize_image_url(row.get("coverUrl"))
                if cover_url and cover_url not in entry["covers"]:
                    entry["covers"].append(cover_url)

                tags = [t.strip() for t in str(row.get("sessionTags") or "").split(",") if t.strip()]
                entry["sessions"].append(
                    {
                        "id": int(row.get("id") or 0),
                        "group": gname,
                        "boothId": int(row.get("boothId") or 0),
                        "boothName": str(row.get("boothName") or "").strip(),
                        "projectName": proj,
                        "location": loc,
                        "timeText": str(row.get("sessionTimeText") or "").strip(),
                        "bookingOpenTime": str(row.get("bookingOpenTime") or "").strip(),
                        "detail": str(row.get("sessionDetail") or "").strip(),
                        "cover": cover_url,
                        "tags": tags,
                        "minAge": row.get("minAge"),
                        "maxAge": row.get("maxAge"),
                        "genderLimit": int(row.get("genderLimit") or 0),
                        "remainQuota": row.get("remainQuota"),
                    }
                )
                all_sessions_count += 1

            total = int(res.get("total") or 0)
            if page * 200 >= total or len(rows) < 200:
                break
            page += 1

    # Sort sessions chronologically inside each booth
    for entry in by_booth.values():
        entry["sessions"].sort(key=lambda s: (s["group"], s["timeText"], s["boothName"], s["id"]))

    return {
        "groups": [{"id": g.get("id"), "name": g.get("groupName")} for g in groups],
        "totalSessions": all_sessions_count,
        "byBooth": by_booth,
    }


def split_sample_booth_codes(booth_no: str, valid_codes: set[str]) -> list[str]:
    """Split concatenated booth codes like '叁D77叁D78' into individual valid codes."""
    raw = booth_no.strip()
    if not raw:
        return []
    if raw in valid_codes:
        return [raw]
    tokens = re.findall(r"CP[ABCGS]\d{2}|[壹贰叁肆伍陆柒捌玖拾创][A-Za-z]?\d{1,3}", raw, re.IGNORECASE)
    matched = [t.upper() if t.upper().startswith("CP") else t for t in tokens if (t.upper() if t.upper().startswith("CP") else t) in valid_codes]
    return matched if matched else [raw]


def compact_image_path(raw: str | None) -> str:
    """Keep relative /YYYY/... path under IMAGE_CDN to save ~120 KB across 4,199 comic pages."""
    s = str(raw or "").strip()
    if not s:
        return ""
    if s.startswith(IMAGE_CDN):
        return s[len(IMAGE_CDN):]
    if s.startswith("/upload/"):
        return s[len("/upload"):]
    return s


def fetch_sample_pages_by_sort(cli: httpx.Client, sort_val: int) -> list[dict[str, Any]]:
    items_all: list[dict[str, Any]] = []
    page = 1
    page_size = 50
    while page <= 20:
        r = get_with_retry(
            cli,
            "https://api.allcpp.cn/search/comic/sample/works",
            {"eventMainId": EVENT_MAIN_ID, "size": page_size, "no": page, "sort": sort_val},
        )
        r.raise_for_status()
        res = (r.json().get("result") or {})
        items = res.get("items") or []
        if not items:
            break
        items_all.extend(items)
        total = int(res.get("total") or 0)
        if page * page_size >= total or len(items) < page_size:
            break
        page += 1
    return items_all


def fetch_cp33_samples(cli: httpx.Client, valid_codes: set[str]) -> dict[str, Any]:
    """Fetch ALL official CP33 original comic preview works (full pages + worksId + official rankings)."""
    by_booth: dict[str, list[dict[str, Any]]] = defaultdict(list)
    seen_ids_per_booth: dict[str, set[int]] = defaultdict(set)
    unique_work_ids: set[int] = set()
    hot_ids: set[int] = set()

    # 1. Official hot picks (sample/hot)
    try:
        r_hot = get_with_retry(
            cli,
            "https://api.allcpp.cn/search/comic/sample/hot",
            {"eventMainId": EVENT_MAIN_ID, "size": 20},
        )
        if r_hot.status_code == 200:
            for item in (r_hot.json().get("result") or []):
                did = int(item.get("doujinshiId") or 0)
                if did:
                    hot_ids.add(did)
    except Exception:
        pass

    # 2. Fetch all 3 official sort orders: 0=摊位号, 1=近期热门, 2=最近更新
    items_booth = fetch_sample_pages_by_sort(cli, 0)
    items_hot = fetch_sample_pages_by_sort(cli, 1)
    items_latest = fetch_sample_pages_by_sort(cli, 2)

    hot_rank_map = {
        int(it.get("doujinshiId") or 0): idx + 1
        for idx, it in enumerate(items_hot)
        if it.get("doujinshiId")
    }
    latest_rank_map = {
        int(it.get("doujinshiId") or 0): idx + 1
        for idx, it in enumerate(items_latest)
        if it.get("doujinshiId")
    }

    total_preview_pages = 0
    for idx, it in enumerate(items_booth):
        booth_no = str(it.get("boothNo") or "").strip()
        did = int(it.get("doujinshiId") or 0)
        if not booth_no or not did:
            continue

        cover = compact_image_path(it.get("doujinshiCover"))
        previews = [compact_image_path(p) for p in (it.get("previewImages") or []) if p]
        previews = [p for p in previews if p]
        target_codes = split_sample_booth_codes(booth_no, valid_codes)

        work_obj = {
            "id": did,
            "worksId": int(it.get("worksId") or 0),
            "boothNo": booth_no,
            "booths": target_codes,
            "title": str(it.get("title") or "").strip(),
            "desc": str(it.get("description") or "").strip()[:600],
            "cover": cover,
            "previews": previews,
            "tags": [str(t).strip() for t in (it.get("tags") or []) if str(t).strip()],
            "inter": str(it.get("inter") or "").strip(),
            "author": str(it.get("nickname") or "").strip(),
            "boothRank": idx + 1,
            "hotRank": hot_rank_map.get(did, 9999),
            "latestRank": latest_rank_map.get(did, 9999),
            "hotPick": did in hot_ids or bool(it.get("worksIsRecommend")),
        }
        if did not in unique_work_ids:
            total_preview_pages += len(previews)
            unique_work_ids.add(did)
        for target_code in target_codes:
            if did in seen_ids_per_booth[target_code]:
                continue
            seen_ids_per_booth[target_code].add(did)
            by_booth[target_code].append(work_obj)

    return {
        "eventMainId": EVENT_MAIN_ID,
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "imageBase": IMAGE_CDN,
        "planningUrl": "https://www.allcpp.cn/p/62439.do",
        "totalWorks": len(unique_work_ids),
        "totalBooths": len(by_booth),
        "totalPages": total_preview_pages,
        "byBooth": dict(by_booth),
    }


def extract_promo_booth_codes(text: str, valid_codes: set[str]) -> list[str]:
    found: list[str] = []
    for m in PROMO_BOOTH_RE.finditer(text or ""):
        if m.group(1):
            tok = m.group(1)
            if tok[:2].upper() == "CP":
                tok = tok.upper()
            elif len(tok) >= 2 and tok[0] in "壹贰叁肆伍陆捌":
                tok = tok[0] + tok[1].upper() + tok[2:]
            elif tok.startswith("游") and len(tok) >= 2 and tok[1].isalpha():
                tok = "游" + tok[1].upper() + tok[2:]
            cands = [tok]
            if tok.startswith("创") and len(tok[1:]) < 3:
                cands.append("创" + tok[1:].zfill(3))
            elif tok[0] in "壹贰叁肆伍陆捌" and len(tok) == 3:
                cands.append(tok[:2] + "0" + tok[2])
            for c in cands:
                if c in valid_codes and c not in found:
                    found.append(c)
                    break
        else:
            hk = PROMO_HALL_MAP.get(m.group(2))
            if hk:
                let = m.group(3).upper()
                num = m.group(4)
                for n in (num, num.zfill(2)):
                    c = f"{hk}{let}{n}"
                    if c in valid_codes and c not in found:
                        found.append(c)
                        break
    return found


def strip_html(raw: str | None) -> str:
    s = html.unescape(HTML_TAG_RE.sub(" ", str(raw or "")))
    s = re.sub(r"\s+", " ", s).strip()
    return s


def fetch_cp33_tag_promos(cli: httpx.Client, valid_codes: set[str]) -> dict[str, Any]:
    """
    Crawl ALLCPP works.allcpp.cn CP33/COMICUP33 tagged & searched图文 posts,
    match posts mentioning verified CP33 booth codes, and group by booth code.
    """
    raw_works: dict[int, dict[str, Any]] = {}

    def ingest_items(items: list[dict[str, Any]], strict_cp33: bool) -> None:
        for row in items:
            w = row.get("works") if isinstance(row, dict) and "works" in row else row
            if not isinstance(w, dict):
                continue
            wid = int(w.get("id") or 0)
            if not wid or wid in raw_works:
                continue
            # Filter out very old posts (pre-2026) when createTime is an ISO string like '2026-12-26T10:26:18.000+0000'
            ctime_raw = str(w.get("createTime") or "").strip()
            if ctime_raw and len(ctime_raw) >= 4 and ctime_raw[:4].isdigit() and int(ctime_raw[:4]) < 2026:
                continue
            tags = [str(t.get("tag") if isinstance(t, dict) else t).strip() for t in (w.get("tags") or [])]
            tags = [t for t in tags if t]
            title = str(w.get("name") or "").strip()
            foreword = strip_html(w.get("foreword"))
            content = strip_html(w.get("content"))
            theme = str(w.get("theme") or "").strip()
            blob = " ".join([title, foreword, content, theme, " ".join(tags)])
            if strict_cp33:
                low = blob.lower()
                if not any(k in low for k in ("cp33", "comicup33", "comicup 33")):
                    continue
            codes = extract_promo_booth_codes(blob, valid_codes)
            if not codes:
                continue

            pics_raw = w.get("pics") or []
            pics: list[str] = []
            for p in pics_raw:
                u = ""
                if isinstance(p, dict):
                    if isinstance(p.get("pic"), dict) and p["pic"].get("picUrl"):
                        u = str(p["pic"]["picUrl"])
                    elif p.get("picUrl"):
                        u = str(p["picUrl"])
                if u:
                    cu = compact_image_path(u)
                    if cu and cu not in pics:
                        pics.append(cu)

            summary_parts = [p for p in (foreword, content) if p]
            snippet = " ".join(summary_parts)[:360]
            user = w.get("user") if isinstance(w.get("user"), dict) else {}
            raw_works[wid] = {
                "id": wid,
                "title": title or (snippet[:36] + ("…" if len(snippet) > 36 else "")) or "CP33 摊宣图文",
                "author": str(user.get("nickname") or "").strip(),
                "booths": codes,
                "snippet": snippet,
                "pics": pics[:12],
                "tags": tags[:10],
                "inter": str(w.get("inter") or "").strip(),
                "hotCount": int(w.get("hotCount") or 0),
                "likeCount": int(w.get("likeCount") or 0),
                "createTime": ctime_raw[:19],
                "url": f"https://cp.allcpp.cn/comic/{wid}" if w.get("type") == 0 else f"https://cp.allcpp.cn/works/{wid}",
            }

    # 1. Exact tags: CP33, COMICUP33 (both pic wt=0 and text/mixed wt=1)
    for tag in ("CP33", "COMICUP33"):
        for wt in (0, 1):
            for page in range(1, 8):
                try:
                    r = get_with_retry(
                        cli,
                        "https://works.allcpp.cn/search/tag/getSerialAndWorksPageList",
                        {"index": page, "order": 0, "search": "", "size": 50, "tag": tag, "worksType": wt},
                    )
                    if r.status_code != 200:
                        break
                    j = r.json()
                    rows = j.get("data") or j.get("list") or []
                    if not rows:
                        break
                    ingest_items(rows, strict_cp33=False)
                    if page * 50 >= int(j.get("total") or 0) or len(rows) < 50:
                        break
                except Exception:
                    break

    # 2. Full-text search for CP33 promo posts ("CP33", "COMICUP33")
    for kw, max_pages in (("CP33", 25), ("COMICUP33", 8)):
        for wt in (0, 1):
            for page in range(1, max_pages + 1):
                try:
                    r = get_with_retry(
                        cli,
                        "https://works.allcpp.cn/search/works/getListByPage",
                        {"index": page, "order": 0, "search": kw, "size": 50, "worksType": wt},
                    )
                    if r.status_code != 200:
                        break
                    j = r.json()
                    rows = j.get("list") or j.get("data") or []
                    if not rows:
                        break
                    ingest_items(rows, strict_cp33=True)
                    if page * 50 >= int(j.get("total") or 0) or len(rows) < 50:
                        break
                except Exception:
                    break

    by_booth: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in sorted(raw_works.values(), key=lambda x: (-x["hotCount"], -x["likeCount"], x["createTime"]), reverse=False):
        for code in item["booths"]:
            by_booth[code].append(item)

    return {
        "eventMainId": EVENT_MAIN_ID,
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "imageBase": IMAGE_CDN,
        "source": "ALLCPP works.allcpp.cn CP33/COMICUP33 tag & search图文摊宣",
        "totalPromos": len(raw_works),
        "totalBooths": len(by_booth),
        "byBooth": dict(by_booth),
    }


def fetch_official_theme_aliases(cli: httpx.Client, sections: list[dict[str, Any]]) -> dict[str, Any]:
    """Fetch 1,329 official CP33 themes/streets and map sub-street aliases onto existing section indices."""
    r = get_with_retry(
        cli,
        "https://www.allcpp.cn/api/theme/getsectiontypealllist.do",
        {"eventId": 8244},
    )
    r.raise_for_status()
    j = r.json()
    rows = j.get("result") if isinstance(j, dict) else j
    if not isinstance(rows, list):
        rows = []

    by_ip: dict[str, int] = {}
    by_raw: dict[str, int] = {}
    existing_terms: set[str] = set()
    for idx, s in enumerate(sections):
        raw_l = str(s.get("raw") or "").strip().lower()
        ip_l = str(s.get("ip") or "").strip().lower()
        if raw_l:
            by_raw.setdefault(raw_l, idx)
            existing_terms.add(raw_l)
        if ip_l:
            by_ip.setdefault(ip_l, idx)
            existing_terms.add(ip_l)
            core = re.sub(r"（[^）]*）|\([^)]*\)", "", ip_l).strip()
            if core:
                by_ip.setdefault(core, idx)
        for a in (s.get("aliases") or []):
            al = str(a).strip().lower()
            if al:
                existing_terms.add(al)

    extra_by_section: dict[str, list[str]] = defaultdict(list)
    mapped_count = 0
    for row in rows:
        name = str(row.get("name") or "").strip()
        if not name:
            continue
        nl = name.lower()
        if nl in existing_terms:
            continue
        # Map "IP-subStreet" to matching IP/raw section
        parts = [p.strip() for p in re.split(r"[-—/／]", name) if p.strip()]
        target_idx = None
        if parts:
            p0 = parts[0].lower()
            if p0 in by_ip:
                target_idx = by_ip[p0]
            elif p0 in by_raw:
                target_idx = by_raw[p0]
        if target_idx is not None:
            k = str(target_idx)
            if name not in extra_by_section[k]:
                extra_by_section[k].append(name)
                mapped_count += 1
            if len(parts) >= 2 and len(parts[1]) >= 2 and parts[1].lower() not in existing_terms:
                if parts[1] not in extra_by_section[k]:
                    extra_by_section[k].append(parts[1])

    return {
        "eventId": 8244,
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "totalOfficialThemes": len(rows),
        "mappedAliasCount": mapped_count,
        "bySectionIndex": dict(extra_by_section),
    }


BOOTH_TOKEN_RE = re.compile(
    r"CP[ABCGS]\d{2}|创\d{1,3}|游[A-Za-z]?\d{1,3}|[壹贰叁肆伍陆捌][A-Za-z甲乙丙丁戊己庚辛壬癸]\d{1,3}",
    re.I,
)
ALLCPP_TYPE_IDS = [36, 37, 38, 39, 40, 50, 51, 52, 43, 44, 45, 46, 48, 49, 53, 54]
ALLCPP_SELL_STATUSES = [0, 1, 2, 3, 4]
ALLCPP_IDEA_TYPES = [0, 1, 2]
SEARCH_WINDOW_CAP = 10000
SEARCH_PAGE_SIZE = 40


def fetch_cp33_booth_heat(
    headers: dict[str, str],
    cookies: dict[str, str],
    booths: list[dict[str, Any]],
) -> dict[str, Any]:
    """Fetch 100%-coverage peak CPP hotCount per CP33 booth by partitioning /api/doujinshi/search.do
    across all 16 official typeIds (sub-splitting buckets >= 10,000 by sellStatus and ideaType)."""
    import math
    import threading

    valid_upper: dict[str, str] = {str(b["c"]).upper(): str(b["c"]) for b in booths if b.get("c")}
    cid_to_codes: dict[str, list[str]] = defaultdict(list)
    for b in booths:
        cid = str(b.get("cid") or "").strip()
        code = str(b.get("c") or "").strip()
        if cid and code:
            cid_to_codes[cid].append(code)

    search_headers = dict(headers)
    search_headers["Referer"] = "https://www.allcpp.cn/allcpp/event/eventdoujinshi.do?event=7454"

    thread_local = threading.local()
    clients: list[httpx.Client] = []
    clients_lock = threading.Lock()

    def get_client() -> httpx.Client:
        cli = getattr(thread_local, "cli", None)
        if cli is None:
            cli = httpx.Client(http2=True, headers=search_headers, cookies=cookies, timeout=18.0)
            thread_local.cli = cli
            with clients_lock:
                clients.append(cli)
        return cli

    def probe_total(extra_params: dict[str, Any]) -> int:
        cli = get_client()
        params = {
            "eventId": 8244,
            "keyword": "",
            "orderBy": 1,
            "pageIndex": 1,
            "pageSize": 1,
            **extra_params,
        }
        r = get_with_retry(cli, "https://www.allcpp.cn/api/doujinshi/search.do", params, tries=4)
        r.raise_for_status()
        d = r.json()
        res = d.get("result") if isinstance(d, dict) else None
        return int(res.get("total") or 0) if isinstance(res, dict) else 0

    def plan_buckets() -> list[tuple[dict[str, Any], int]]:
        """Build disjoint query buckets, each under the 10k ES window cap whenever possible."""
        buckets: list[tuple[dict[str, Any], int]] = []
        for tid in ALLCPP_TYPE_IDS:
            base_p = {"typeIds": tid}
            total = probe_total(base_p)
            if total == 0:
                continue
            if total < SEARCH_WINDOW_CAP:
                buckets.append((base_p, total))
                continue
            for ss in ALLCPP_SELL_STATUSES:
                ss_p = {"typeIds": tid, "sellStatus": ss}
                ss_total = probe_total(ss_p)
                if ss_total == 0:
                    continue
                if ss_total < SEARCH_WINDOW_CAP:
                    buckets.append((ss_p, ss_total))
                    continue
                for it in ALLCPP_IDEA_TYPES:
                    it_p = {"typeIds": tid, "sellStatus": ss, "ideaType": it}
                    it_total = probe_total(it_p)
                    if it_total == 0:
                        continue
                    buckets.append((it_p, it_total))
                    if it_total >= SEARCH_WINDOW_CAP:
                        # Dual-order fallback only if a triple-split leaf still hits 10k
                        buckets.append(({**it_p, "orderBy": 0}, SEARCH_WINDOW_CAP))
        return buckets

    peak_by_booth: dict[str, int] = {}
    seen_work_ids: set[int] = set()
    pages_ok = 0
    pages_err = 0
    total_pages = 0

    def fetch_page(bucket_params: dict[str, Any], page_idx: int) -> list[dict[str, Any]]:
        cli = get_client()
        params = {
            "eventId": 8244,
            "keyword": "",
            "orderBy": 1,
            "pageIndex": page_idx,
            "pageSize": SEARCH_PAGE_SIZE,
            **bucket_params,
        }
        r = get_with_retry(cli, "https://www.allcpp.cn/api/doujinshi/search.do", params, tries=4)
        r.raise_for_status()
        d = r.json()
        res = d.get("result") if isinstance(d, dict) else None
        lst = res.get("list") if isinstance(res, dict) else None
        return lst if isinstance(lst, list) else []

    try:
        buckets = plan_buckets()
        tasks: list[tuple[dict[str, Any], int]] = []
        for bp, btotal in buckets:
            n_pages = min(250, max(1, math.ceil(btotal / SEARCH_PAGE_SIZE)))
            for pi in range(1, n_pages + 1):
                tasks.append((bp, pi))
        total_pages = len(tasks)
        print(
            f"[booth-heat] Planned {len(buckets)} buckets, {total_pages} pages across 16 CP33 categories...",
            flush=True,
        )

        with ThreadPoolExecutor(max_workers=12) as pool:
            futs = {pool.submit(fetch_page, bp, pi): (bp, pi) for bp, pi in tasks}
            done_cnt = 0
            for fut in as_completed(futs):
                done_cnt += 1
                try:
                    rows = fut.result()
                    pages_ok += 1
                except Exception:
                    pages_err += 1
                    continue
                for r in rows:
                    did = int(r.get("doujinshiId") or 0)
                    if did > 0:
                        seen_work_ids.add(did)
                    hot = r.get("hotCount")
                    if not isinstance(hot, (int, float)) or hot < 0:
                        continue
                    hot_int = int(hot)
                    ev_list = r.get("eventList") if isinstance(r.get("eventList"), list) else []
                    cp33_evs = [
                        e for e in ev_list
                        if isinstance(e, dict) and (int(e.get("eventID") or 0) == 8244 or int(e.get("eventMainId") or 0) == 7454)
                    ]
                    if not cp33_evs:
                        continue
                    matched_codes: set[str] = set()
                    for ev in cp33_evs:
                        pos = str(ev.get("position") or "").strip()
                        if pos:
                            for tok in BOOTH_TOKEN_RE.findall(pos):
                                canon = valid_upper.get(tok.upper())
                                if canon:
                                    matched_codes.add(canon)
                        if not matched_codes:
                            cid = str(ev.get("circleId") or r.get("circleID") or "").strip()
                            for c in cid_to_codes.get(cid, ()):
                                matched_codes.add(c)
                    for code in matched_codes:
                        key = code.upper()
                        prev = peak_by_booth.get(key)
                        if prev is None or hot_int > prev:
                            peak_by_booth[key] = hot_int
                if done_cnt % 300 == 0 or done_cnt == total_pages:
                    print(
                        f"[booth-heat] Progress {done_cnt}/{total_pages} pages "
                        f"(ok={pages_ok} err={pages_err} works={len(seen_work_ids)} booths={len(peak_by_booth)})",
                        flush=True,
                    )
    finally:
        for c in clients:
            try:
                c.close()
            except Exception:
                pass

    # Sort keys descending by heat for readability & compact gzip compression
    sorted_by_booth = dict(sorted(peak_by_booth.items(), key=lambda kv: (-kv[1], kv[0])))
    return {
        "eventId": 8244,
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "ALLCPP /api/doujinshi/search.do (eventId=8244, 16-category full bucketed scan)",
        "pagesPlanned": total_pages,
        "pagesOk": pages_ok,
        "pagesErr": pages_err,
        "worksScanned": len(seen_work_ids),
        "boothCount": len(sorted_by_booth),
        "byBooth": sorted_by_booth,
    }


def main() -> int:
    ap = argparse.ArgumentParser(description="Sync ALLCPP logged-in commercial booth & CP33 sample datasets")
    ap.add_argument("--cookie-file", default=str(DEFAULT_COOKIE_FILE))
    ap.add_argument("--heat-only", action="store_true", help="Only sync public/data/booth-heat.json")
    args = ap.parse_args()

    booths = json.loads(BOOTHS_JSON.read_text(encoding="utf-8"))
    sections = json.loads((OUT_DIR / "sections.json").read_text(encoding="utf-8"))
    com_booths = [b for b in booths if b.get("com") == 1]

    cookies = load_cookies_from_args(Path(args.cookie_file))
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
        "Accept": "application/json",
        "errorWrap": "json",
        "Origin": "https://cp.allcpp.cn",
        "Referer": "https://cp.allcpp.cn/",
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    heat_data = fetch_cp33_booth_heat(headers, cookies, booths)
    heat_path = OUT_DIR / "booth-heat.json"
    pages_planned = int(heat_data.get("pagesPlanned") or 0)
    min_pages_ok = max(400, int(pages_planned * 0.9))
    min_booth_count = 7000
    if pages_planned == 0 or heat_data["pagesOk"] < min_pages_ok or heat_data["boothCount"] < min_booth_count:
        print(
            f"ERROR: booth-heat sync incomplete "
            f"(pagesOk={heat_data['pagesOk']}/{min_pages_ok}, planned={pages_planned}, "
            f"pagesErr={heat_data['pagesErr']}, booths={heat_data['boothCount']}/{min_booth_count}); "
            f"preserving existing {heat_path.name}",
            file=sys.stderr,
        )
        return 1
    tmp_heat_path = heat_path.with_suffix(".json.tmp")
    tmp_heat_path.write_text(json.dumps(heat_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    tmp_heat_path.replace(heat_path)
    print(f"Synced booth-heat.json:       {heat_path.stat().st_size/1024:.1f} KB | "
          f"booths={heat_data['boothCount']} works={heat_data['worksScanned']} "
          f"pagesOk={heat_data['pagesOk']} pagesErr={heat_data['pagesErr']}")
    if args.heat_only:
        return 0

    valid_codes = {b["c"] for b in booths}
    with httpx.Client(http2=True, headers=headers, cookies=cookies, timeout=15.0) as cli:
        bookings_data = fetch_bookings(cli, com_booths)
        samples_data = fetch_cp33_samples(cli, valid_codes)
        promos_data = fetch_cp33_tag_promos(cli, valid_codes)
        theme_aliases_data = fetch_official_theme_aliases(cli, sections)

    # Build commercial booth metadata table (all 226 commercial booths)
    tier_map: dict[str, str] = {}
    for b in com_booths:
        sec_raw = sections[b["si"]]["raw"] if 0 <= b["si"] < len(sections) else ""
        tier_map[b["c"]] = classify_commercial_tier(b["c"], sec_raw)

    commercial_payload = {
        "eventMainId": EVENT_MAIN_ID,
        "updatedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "ALLCPP logged-in /api/booking/group/list + /api/booking/session/list",
        "groups": bookings_data["groups"],
        "totalSessions": bookings_data["totalSessions"],
        "bookingBoothCount": len(bookings_data["byBooth"]),
        "commercialBoothCount": len(com_booths),
        "tiers": tier_map,
        "bookingsByBooth": bookings_data["byBooth"],
    }

    OUT_DIR.mkdir(parents=True, exist_ok=True)
    com_path = OUT_DIR / "commercial-extra.json"
    smp_path = OUT_DIR / "cp33-samples.json"
    prm_path = OUT_DIR / "booth-promos.json"
    thm_path = OUT_DIR / "theme-aliases.json"
    com_path.write_text(json.dumps(commercial_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    smp_path.write_text(json.dumps(samples_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    prm_path.write_text(json.dumps(promos_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    thm_path.write_text(json.dumps(theme_aliases_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Synced commercial-extra.json: {com_path.stat().st_size/1024:.1f} KB | "
          f"bookingBooths={commercial_payload['bookingBoothCount']} sessions={commercial_payload['totalSessions']} "
          f"tiers={len(tier_map)}")
    print(f"Synced cp33-samples.json:     {smp_path.stat().st_size/1024:.1f} KB | "
          f"sampleBooths={samples_data['totalBooths']} sampleWorks={samples_data['totalWorks']} pages={samples_data['totalPages']}")
    print(f"Synced booth-promos.json:     {prm_path.stat().st_size/1024:.1f} KB | "
          f"promoBooths={promos_data['totalBooths']} promos={promos_data['totalPromos']}")
    print(f"Synced theme-aliases.json:    {thm_path.stat().st_size/1024:.1f} KB | "
          f"officialThemes={theme_aliases_data['totalOfficialThemes']} mapped={theme_aliases_data['mappedAliasCount']} sections={len(theme_aliases_data['bySectionIndex'])}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
