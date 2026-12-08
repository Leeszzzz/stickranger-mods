#!/usr/bin/env python3
"""Bulk-fetch a hackahobo Stick Ranger mod's data/ folder.

Sends HEAD/GET probes for every plausible asset name in parallel and keeps
only the files the server actually returns (HTTP 200). No directory listing
is available on the host, so enumeration is required -- but it is done
concurrently, so a mod's whole asset set lands in one pass.

Usage: python -I fetch_data.py <mod-base-url> <out-dir>
"""
import concurrent.futures as cf
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request

UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) ZCode-Fetch/1.0"

# Known-good static names seen in every SR mod's JS.
STATIC_NAMES = [
    "main_bg.png", "font.gif", "font_s.gif", "pl.gif", "icon.gif", "item.gif",
    "en.gif", "next.gif", "mag.gif", "title.gif", "ef.gif", "town.gif",
    "water.gif", "water2.gif", "tree.gif", "map.gif", "mt.gif", "map2.gif",
    "mt2.gif",
]


def candidate_names(js_text):
    names = set(STATIC_NAMES)
    # Asset names written out literally in the JS.
    names |= set(re.findall(r'"([A-Za-z0-9_\-]+\.(?:gif|png|mp3|ogg|wav|jpg|webp))"', js_text))
    # Numbered sprite sheets: st<N>.gif, gt<N>.gif.
    for prefix, hi in (("gt", 300), ("st", 400)):
        for i in range(hi + 1):
            names.add(f"{prefix}{i}.gif")
    return sorted(names)


def probe(base, name):
    url = f"{base}/data/{urllib.parse.quote(name)}"
    req = urllib.request.Request(url, headers={"User-Agent": UA})
    try:
        with urllib.request.urlopen(req, timeout=30) as r:
            if r.status == 200:
                return name, url, r.read()
    except (urllib.error.HTTPError, urllib.error.URLError, TimeoutError, OSError):
        pass
    return name, url, None


def main():
    if len(sys.argv) != 3:
        sys.exit(__doc__)
    base, outdir = sys.argv[1].rstrip("/"), sys.argv[2]
    js_candidates = [p for p in os.listdir(outdir) if p.endswith(".js")]
    js_text = ""
    for p in js_candidates:
        with open(os.path.join(outdir, p), "rb") as f:
            js_text += f.read().decode("latin-1")

    names = candidate_names(js_text)
    print(f"probing {len(names)} candidate names...", flush=True)

    datadir = os.path.join(outdir, "data")
    os.makedirs(datadir, exist_ok=True)
    found = []
    with cf.ThreadPoolExecutor(max_workers=24) as ex:
        futs = {ex.submit(probe, base, n): n for n in names}
        for fut in cf.as_completed(futs):
            name, url, blob = fut.result()
            if blob is not None:
                with open(os.path.join(datadir, name), "wb") as f:
                    f.write(blob)
                found.append((name, len(blob)))

    found.sort()
    print(f"\n{len(found)} files obtained:")
    for name, size in found:
        print(f"  {size:>9}  data/{name}")


if __name__ == "__main__":
    main()
