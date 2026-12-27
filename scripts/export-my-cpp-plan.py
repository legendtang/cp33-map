#!/usr/bin/env python3
"""
Local-only personal ALLCPP CP33 wishlist + followed-circles exporter for cp33-map.

Reads your local ALLCPP cookies (CPP_COOKIE env var or --cookie-file, NEVER uploaded or printed),
fetches:
  1. Your CP33 wishlisted publications (/allcpp/djswb/myWannaBuyList.do?eventID=8244)
  2. Your followed circles (/api/collect/getMyCollectCircleList.do) that have a CP33 booth
Matches them against public/data/booths.json and outputs a standard cp33-map v2 Backup JSON
that you can import directly in cp33-map -> 路线 -> 导入 / 备份.

Usage:
  /Users/tt/github/RanaRun/.venv/bin/python scripts/export-my-cpp-plan.py -o ~/Desktop/my-cp33-plan.json
"""

from __future__ import annotations

import argparse
import datetime
import json
import os
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

import httpx

REPO_ROOT = Path(__file__).resolve().parent.parent
BOOTHS_JSON = REPO_ROOT / "public" / "data" / "booths.json"
SECTIONS_JSON = REPO_ROOT / "public" / "data" / "sections.json"
DEFAULT_COOKIE_FILE = Path("/Users/tt/github/cppticket/cpp_config.json")
SUB_EVENT_ID = 8244


def load_cookies(cookie_file: Path) -> dict[str, str]:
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
                if isinstance(c, dict) and c.get("name") and c.get("value") is not None:
                    cookies[str(c["name"])] = str(c["value"])
    if not cookies:
        raise ValueError(f"未能从 {cookie_file} 解析有效 cookies")
    return cookies


def fetch_wanna_buy(cli: httpx.Client) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    page = 1
    while page <= 50:
        r = cli.get(
            "https://www.allcpp.cn/allcpp/djswb/myWannaBuyList.do",
            params={
                "orderBy": 1,
                "pageNo": page,
                "pageSize": 50,
                "eventID": SUB_EVENT_ID,
                "status": -1,
                "djsType": -1,
            },
        )
        r.raise_for_status()
        res = (r.json().get("result") or {})
        rows = res.get("list") or []
        if not rows:
            break
        items.extend(rows)
        page_count = int(res.get("pageCount") or 1)
        if page >= page_count:
            break
        page += 1
    return items


def fetch_followed_circles(cli: httpx.Client) -> list[dict[str, Any]]:
    items: list[dict[str, Any]] = []
    page = 1
    while page <= 50:
        r = cli.get(
            "https://www.allcpp.cn/api/collect/getMyCollectCircleList.do",
            params={"pageindex": page, "pagesize": 50},
        )
        r.raise_for_status()
        res = (r.json().get("result") or {})
        rows = res.get("list") or []
        if not rows:
            break
        items.extend(rows)
        page_count = int(res.get("pageCount") or 1)
        if page >= page_count:
            break
        page += 1
    return items


def main() -> int:
    ap = argparse.ArgumentParser(description="Export personal ALLCPP CP33 wishlist & followed circles to cp33-map backup JSON")
    ap.add_argument("--cookie-file", default=str(DEFAULT_COOKIE_FILE))
    ap.add_argument("--entry-mode", default="regular", choices=["regular", "vip", "coser"])
    ap.add_argument("-o", "--output", default="-", help="Output JSON path ('-' for stdout)")
    args = ap.parse_args()

    booths = json.loads(BOOTHS_JSON.read_text(encoding="utf-8"))
    sections = json.loads(SECTIONS_JSON.read_text(encoding="utf-8"))

    booths_by_circle: dict[str, list[dict[str, Any]]] = defaultdict(list)
    booth_by_code: dict[str, dict[str, Any]] = {}
    for b in booths:
        booth_by_code[b["c"].upper()] = b
        cid = str(b.get("cid") or "").strip()
        if cid:
            booths_by_circle[cid].append(b)

    cookies = load_cookies(Path(args.cookie_file))
    headers = {
        "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36",
        "Accept": "application/json",
        "errorWrap": "json",
        "Origin": "https://cp.allcpp.cn",
        "Referer": "https://cp.allcpp.cn/",
    }

    with httpx.Client(http2=True, headers=headers, cookies=cookies, timeout=15.0) as cli:
        wanna_items = fetch_wanna_buy(cli)
        followed_circles = fetch_followed_circles(cli)

    stops_by_code: dict[str, dict[str, Any]] = {}

    def ensure_stop(b: dict[str, Any], note_hint: str = "") -> dict[str, Any]:
        code = b["c"]
        if code not in stops_by_code:
            sec = sections[b["si"]] if 0 <= b["si"] < len(sections) else {}
            stops_by_code[code] = {
                "boothCode": code,
                "hall": b["h"],
                "shopName": b.get("sn") or b.get("cn") or "",
                "ip": sec.get("ip") or sec.get("raw") or "",
                "done": False,
                "status": "todo",
                "wantedWorks": [],
                **({"note": note_hint} if note_hint else {}),
            }
        return stops_by_code[code]

    matched_wanna = 0
    for item in wanna_items:
        title = str(item.get("doujinshiName") or item.get("name") or "").strip()
        cid = str(item.get("circleId") or item.get("circleID") or "").strip()
        pos = str(item.get("position") or "").strip().upper()
        target_booths: list[dict[str, Any]] = []
        if pos and pos in booth_by_code:
            target_booths = [booth_by_code[pos]]
        elif cid and cid in booths_by_circle:
            target_booths = booths_by_circle[cid][:1]
        if not target_booths:
            continue
        matched_wanna += 1
        stop = ensure_stop(target_booths[0])
        if title and title not in stop["wantedWorks"]:
            stop["wantedWorks"].append(title)

    matched_circles = 0
    for c in followed_circles:
        cid = str(c.get("circleId") or c.get("id") or "").strip()
        if not cid or cid not in booths_by_circle:
            continue
        matched_circles += 1
        ensure_stop(booths_by_circle[cid][0], note_hint="来自 CPP 关注社团")

    payload = {
        "app": "cp33-map",
        "version": 2,
        "exportedAt": datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "entryMode": args.entry_mode,
        "selectedIpIds": [],
        "selectedSectionIndices": [],
        "stops": list(stops_by_code.values()),
    }

    text = json.dumps(payload, ensure_ascii=False, indent=2)
    if args.output == "-":
        print(text)
    else:
        out_path = Path(args.output).expanduser()
        out_path.parent.mkdir(parents=True, exist_ok=True)
        out_path.write_text(text, encoding="utf-8")
        print(
            f"Exported {len(payload['stops'])} CP33 stops "
            f"(wishlist={matched_wanna}/{len(wanna_items)}, followed_circles={matched_circles}/{len(followed_circles)}) -> {out_path}",
            file=sys.stderr,
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
