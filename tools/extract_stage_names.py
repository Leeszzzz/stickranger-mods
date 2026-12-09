#!/usr/bin/env python3
"""
Extract each mod's stage-name table into a small JSON sidecar.

Why a build-time step instead of runtime scraping
-------------------------------------------------
The name list lives in a closure-local variable (`Kf`, `Uf`, ...), so it is not
reachable from the page once the game has loaded -- there is no `window.Kf`.
The only reliable source is the game text itself, and the bridge runs after the
page is live.

So the names are extracted once here and written next to each mod's entry file
as `sr-stages.json`. The bridge fetches it (same origin, tiny) and falls back to
level labels if a build has no sidecar. Adding a mod means re-running this
script; nothing about the UI has to change.

One sidecar per *entry file*, not per mod folder: a folder can bundle several
variants (RDB ships Mod/ and 4CAS_Mod/), and each has its own stage list. The
catalog's `path` is therefore the source of truth for what to scan.

Extraction is purely structural, no per-mod table:
  * a stage list is one string with many ';'-separated segments
  * each segment reads like a place name ("Town", "Beach Huts", "Meadow 1")
  * the longest qualifying string wins, which is always the stage list rather
    than an options/menu string
"""
import json
import os
import re
import sys

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
MODS = os.path.join(ROOT, 'mods')
CATALOG = os.path.join(ROOT, 'app', 'src', 'mods.js')


def entry_files():
    """Entry paths from the JS catalog (`path: '...'`), which is the one list
    that knows which file each mod actually launches.

    Hand-parsed rather than with one regex because paths contain apostrophes
    ("Ivan's SR Modded ..."), so a `'...'` match would end early. Both quote
    styles are accepted, and a stray quote of the *other* kind inside the string
    is fine.
    """
    with open(CATALOG, encoding='utf-8') as fh:
        lines = fh.readlines()

    paths = []
    for line in lines:
        m = re.search(r'\bpath\s*:\s*', line)
        if not m:
            continue
        rest = line[m.end():].lstrip()
        if rest[:1] in ('"', "'"):
            quote = rest[0]
            # Walk to the closing quote that is *not* preceded by a backslash.
            out = []
            i = 1
            while i < len(rest):
                c = rest[i]
                if c == quote and rest[i - 1] != '\\':
                    break
                out.append(c)
                i += 1
            paths.append(''.join(out))
    return [os.path.join(MODS, p) for p in paths]


def sibling_scripts(entry):
    """The entry file plus .js files sitting in the same directory."""
    here = os.path.dirname(entry)
    out = [entry] if os.path.exists(entry) else []
    try:
        for fn in sorted(os.listdir(here)):
            if fn.lower().endswith('.js'):
                out.append(os.path.join(here, fn))
    except OSError:
        pass
    return out


def string_segments(text):
    """Yield the contents of every double-quoted literal, in order."""
    i = 0
    n = len(text)
    while True:
        i = text.find('"', i)
        if i < 0:
            return
        j = text.find('"', i + 1)
        if j < 0:
            return
        # Skip an escaped quote inside the literal.
        if text[j - 1] == '\\':
            i = j + 1
            continue
        yield text[i + 1:j]
        i = j + 1


def looks_like_stage_name(seg):
    """A stage name: short, no code punctuation, starts with a letter or '!'."""
    if not (1 <= len(seg) <= 40):
        return False
    if seg != seg.strip():
        return False
    if any(c in seg for c in '{}()[]=<>+*/\\|@#$%^&'):
        return False
    return bool(re.match(r"^[A-Za-z!?]", seg))


# The class-name table is also a ';'-separated list and is longer than a tiny
# prototype's stage list, so it has to be excluded explicitly.
CLASS_TABLE_HEADS = ('Stickman;', 'Boxer;', 'Gladiator;')


def extract_stages(path):
    """Return the stage-name list found in one file, or None."""
    try:
        with open(path, encoding='utf-8', errors='replace') as fh:
            text = fh.read()
    except OSError:
        return None

    best = None
    for seg in string_segments(text):
        if seg.startswith(CLASS_TABLE_HEADS):
            continue
        parts = seg.split(';')
        # A prototype build can ship as few as two stages ("Town;Opening St.").
        if len(parts) < 2:
            continue
        ok = sum(1 for p in parts if looks_like_stage_name(p))
        if ok / len(parts) < 0.8:
            continue
        if best is None or len(parts) > len(best):
            best = parts

    return best


# ---------------------------------------------------------------- topology

# A stage row in the game's map table looks like
#   [x, y, type, nextA, nextB]
# x/y are 8-pixel map coordinates; type 0 = normal, 1 = boss/teleport node;
# nextA/nextB are the stage indices this stage opens (<=0 means none).
ROW_RE = re.compile(
    r'\[\s*(-?\d+)\s*,\s*(-?\d+)\s*,\s*(\d+)\s*,\s*(-?\d+)\s*,\s*(-?\d+)\s*\]'
)

MAP_X_MAX = 512     # the map canvas is 512x384 at 8px per tile
MAP_Y_MAX = 400


def extract_topology(path, stage_count):
    """
    Return one [x, y, type, nextA, nextB] row per stage, in index order.

    The table is found by *shape*, not by name: it is the run of 5-number rows
    whose first two columns fall inside the map canvas and whose row count
    matches the stage count. That run is what the game itself walks to draw the
    connecting lines and to decide which stage a win unlocks.
    """
    try:
        with open(path, encoding='utf-8', errors='replace') as fh:
            text = fh.read()
    except OSError:
        return None

    rows = []
    for m in ROW_RE.finditer(text):
        x, y, t, a, b = (int(g) for g in m.groups())
        rows.append((x, y, t, a, b))

    if not rows:
        return None

    # Keep the longest window whose coordinates are plausible map positions.
    best = []
    cur = []
    for row in rows:
        x, y = row[0], row[1]
        if 0 <= x <= MAP_X_MAX and 0 <= y <= MAP_Y_MAX:
            cur.append(row)
        else:
            if len(cur) > len(best):
                best = cur
            cur = []
    if len(cur) > len(best):
        best = cur

    if len(best) < stage_count:
        return None

    # Trim to the stage count from the start: the name list and the table are
    # generated together, so row i is stage i.
    best = best[:stage_count]
    return [list(r) for r in best]



def main():
    written = 0
    skipped = []

    # One entry per mod file; several entries may share a folder (RDB ships two).
    seen_dirs = {}
    for entry in entry_files():
        if not os.path.exists(entry):
            skipped.append((os.path.relpath(entry, MODS), 'entry missing'))
            continue

        stages = None
        src_path = None
        for path in sibling_scripts(entry):
            got = extract_stages(path)
            if got:
                stages, src_path = got, path
                break

        if not stages:
            skipped.append((os.path.relpath(entry, MODS), 'no stage list'))
            continue

        topo = extract_topology(src_path, len(stages))

        out = os.path.join(os.path.dirname(entry), 'sr-stages.json')
        if seen_dirs.get(out):
            print(f'{len(stages):4d} stages  {os.path.relpath(out, MODS)}  (shared)')
            continue

        payload = {'names': stages}
        if topo:
            # [x, y, type, nextA, nextB] per stage; the map draws from this.
            payload['map'] = topo
        with open(out, 'w', encoding='utf-8') as fh:
            json.dump(payload, fh, ensure_ascii=False, separators=(',', ':'))
        seen_dirs[out] = True
        mark = 'map' if topo else 'names only'
        print(f'{len(stages):4d} stages  {mark:9}  {os.path.relpath(out, MODS)}')
        written += 1

    print(f'\n{written} sidecars written')
    for name, why in skipped:
        print(f'  skipped {name}: {why}')


if __name__ == '__main__':
    sys.exit(main())
