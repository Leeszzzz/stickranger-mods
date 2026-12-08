#!/usr/bin/env python3
"""Extract minified JS function bodies by name using brace matching.

Usage: python -I extract_fn.py <file.js> <name> [<name> ...]
Prints each function's full source (signature + body), or a NOT FOUND line.
"""
import sys


def find_fn(src, name):
    """Return the source of function `name` or None."""
    out = []
    for head in (f"function {name}(", f"function {name} ("):
        start = src.find(head)
        if start == -1:
            continue
        brace = src.find("{", start)
        if brace == -1:
            continue
        depth, i = 0, brace
        in_str = None
        while i < len(src):
            ch = src[i]
            if in_str:
                if ch == "\\":
                    i += 2
                    continue
                if ch == in_str:
                    in_str = None
            elif ch in "\"'":
                in_str = ch
            elif ch == "{":
                depth += 1
            elif ch == "}":
                depth -= 1
                if depth == 0:
                    out.append(src[start:i + 1])
                    break
            i += 1
    return out


def main():
    if len(sys.argv) < 3:
        sys.exit(__doc__)
    path, names = sys.argv[1], sys.argv[2:]
    with open(path, "rb") as f:
        src = f.read().decode("latin-1")
    for name in names:
        found = find_fn(src, name)
        print(f"===== {name}: {len(found)} definition(s) =====")
        for body in found:
            print(body[:4000])
            if len(body) > 4000:
                print(f"... [{len(body)} chars total]")
        print()


if __name__ == "__main__":
    main()
