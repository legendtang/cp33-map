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
import json
import os
import re
import sys
from collections import defaultdict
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


def main() -> int:
    ap = argparse.ArgumentParser(description="Sync ALLCPP logged-in commercial booth & CP33 sample datasets")
    ap.add_argument("--cookie-file", default=str(DEFAULT_COOKIE_FILE))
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

    valid_codes = {b["c"] for b in booths}
    with httpx.Client(http2=True, headers=headers, cookies=cookies, timeout=15.0) as cli:
        bookings_data = fetch_bookings(cli, com_booths)
        samples_data = fetch_cp33_samples(cli, valid_codes)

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
    com_path.write_text(json.dumps(commercial_payload, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
    smp_path.write_text(json.dumps(samples_data, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")

    print(f"Synced commercial-extra.json: {com_path.stat().st_size/1024:.1f} KB | "
          f"bookingBooths={commercial_payload['bookingBoothCount']} sessions={commercial_payload['totalSessions']} "
          f"tiers={len(tier_map)}")
    print(f"Synced cp33-samples.json:     {smp_path.stat().st_size/1024:.1f} KB | "
          f"sampleBooths={samples_data['totalBooths']} sampleWorks={samples_data['totalWorks']}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
