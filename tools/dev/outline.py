#!/usr/bin/env python3
"""Table of contents of source files: every declaration with line number and first doc line.

    python3 tools/dev/outline.py core/src/helm.rs app/src/flight      # files or folders
    python3 tools/dev/outline.py --brief core/src app/src             # one line per file

Reads the sources every time, so it cannot be out of date.
"""
import re
import sys
from pathlib import Path

RUST = re.compile(r"^(\s*)(pub(?:\([a-z]+\))? )?(?:const |async )*(fn|struct|enum|trait|const|static|type|mod|impl)\b(.*)")
TS = re.compile(r"^(\s*)(export (?:default )?)?(?:abstract |async |declare )*(function|class|interface|type|const|enum)\s+(\w+)(.*)")
METHOD = re.compile(r"^  (?!(?:if|for|while|switch|return|await|super|catch)\b)((?:private |protected |public |static |abstract |override |readonly |async |get |set )*[\w]+\??)(<.*?>)?\(.*[{;]$")
SKIP = {"node_modules", "generated", "dist", "target"}


def about(lines, i):
    """First line of the comment above line i."""
    doc = []
    j = i - 1
    while j >= 0 and re.match(r"^\s*(///|//|/\*\*|\*|#\[|@)", lines[j]):
        if not re.match(r"^\s*(#\[|@)", lines[j]):
            doc.append(re.sub(r"^\s*(///|//|/\*\*|\*/|\*)\s?|\*/\s*$", "", lines[j]).strip())
        j -= 1
    return doc[-1] if doc else ""


def head(lines):
    text = []
    for line in lines:
        m = re.match(r"^(//!|//)\s?(.*)", line)
        if not m:
            break
        if not m[2] and text:
            break
        text.append(m[2])
    return " ".join(text)


def outline(path, brief):
    lines = path.read_text().splitlines()
    print(f"{path} ({len(lines)}): {head(lines)[:400 if not brief else 150]}")
    if brief:
        return
    klass = False
    for i, line in enumerate(lines):
        if path.suffix == ".rs":
            m = RUST.match(line)
            if not m or len(m[1]) > 4 or (m[3] in ("const", "mod") and m[1]):
                continue
        else:
            klass = bool(re.match(r"^(export )?(abstract )?class ", line)) or (klass and not line.startswith("}"))
            m = TS.match(line)
            top = m and not m[1] and (m[2] or m[3] != "const" or "=>" in line)
            if not top and not (klass and METHOD.match(line)):
                continue
        sign = line.rstrip(" {").strip()
        doc = about(lines, i)
        print(f"{i + 1:5} {'  ' if line.startswith(' ') else ''}{sign[:120]}{'  // ' + doc[:110] if doc else ''}")


def main():
    args = [a for a in sys.argv[1:] if a != "--brief"]
    if not args:
        sys.exit(__doc__)
    for a in map(Path, args):
        if not a.exists():
            sys.exit(f"{a}: not found")
        files = [a] if a.is_file() else sorted(
            f for f in a.rglob("*") if f.suffix in (".rs", ".ts", ".tsx") and not SKIP & set(f.parts))
        for f in files:
            outline(f, "--brief" in sys.argv)


try:
    main()
except BrokenPipeError:
    sys.stderr.close()
