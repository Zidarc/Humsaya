"""Rebuild backend/data/sources.json: the official government websites AskPakistan's
public directory (pakistangov.online/directory) lists, grouped by category.

Usage: python scripts/fetch_sources.py [saved_directory.html]
Stdlib only. With no argument it downloads the live page.
"""
import html
import json
import re
import sys
import urllib.request
from datetime import date
from pathlib import Path

URL = "https://pakistangov.online/directory"
OUT = Path(__file__).resolve().parent.parent / "backend" / "data" / "sources.json"

SECTION = re.compile(r'<section id="([^"]+)"[^>]*><h2[^>]*>(.*?)</h2>(.*?)</section>', re.S)
ENTRY = re.compile(
    r'<a href="([^"]+)"[^>]*><span[^>]*>(.*?)</span><span[^>]*><span class="truncate">(.*?)</span>'
    r'<span[^>]*>(\d+)<!-- --> pages</span>', re.S)


def parse(page: str) -> list[dict]:
    sites = []
    for cat_id, cat_name, body in SECTION.findall(page):
        for url, name, domain, pages in ENTRY.findall(body):
            url = html.unescape(url)
            # Drop ASP.NET session ids like /(S(abc))/ so links stay stable.
            url = re.sub(r"/\((?:X\(1\))?S\([^)]*\)\)", "", url)
            sites.append({
                "name": html.unescape(name).strip(),
                "domain": domain.strip(),
                "url": url,
                "category": html.unescape(cat_name).strip(),
                "category_id": cat_id,
                "pages_indexed_by_askpakistan": int(pages),
            })
    return sites


def main() -> None:
    if len(sys.argv) > 1:
        page = Path(sys.argv[1]).read_text(encoding="utf-8")
    else:
        req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0"})
        page = urllib.request.urlopen(req, timeout=30).read().decode("utf-8")
    sites = parse(page)
    assert len(sites) > 100, f"parser found only {len(sites)} sites; page layout changed?"
    OUT.write_text(json.dumps({
        "source": URL,
        "retrieved": date.today().isoformat(),
        "note": "Official websites listed in AskPakistan's public directory. Used as the allow-list of official domains.",
        "sites": sites,
    }, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
    print(f"{len(sites)} sites in {len({s['category'] for s in sites})} categories -> {OUT}")


if __name__ == "__main__":
    main()
