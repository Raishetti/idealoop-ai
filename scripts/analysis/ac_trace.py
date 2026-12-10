"""Builds the acceptance-criteria traceability table: every AC in acceptance-criteria.md and the automated
tests that reference it by id (test names and comments in backend/test, backend/src/**/*.spec.ts,
frontend/src/**/*.test.tsx and e2e/*.py). Criteria without a reference are listed for manual evidence.

Usage: python3 -I scripts/analysis/ac_trace.py <repo-root>   -> JSON on stdout
"""
import json, pathlib, re, sys

root = pathlib.Path(sys.argv[1])
doc = (root / "docs/02-information-gathering/acceptance-criteria.md").read_text()
acs = []
for line in doc.splitlines():
    m = re.match(r"^\| (AC-[0-9A-Z]+\.[0-9]+) \| (.*) \| ([A-Z, ]+) \|\s*$", line)
    if m:
        acs.append({"id": m.group(1), "text": m.group(2).strip(), "levels": m.group(3).strip()})

files = [*root.glob("backend/test/*.ts"), *root.glob("backend/src/**/*.spec.ts"), *root.glob("frontend/src/**/*.test.tsx"), *root.glob("e2e/*.py")]
refs = {a["id"]: [] for a in acs}
for f in files:
    for n, line in enumerate(f.read_text().splitlines(), 1):
        for ac in re.findall(r"AC-[0-9A-Z]+\.[0-9]+", line):
            # expand "AC-10.1/10.2" style shorthand
            if ac in refs:
                refs[ac].append(f"{f.relative_to(root)}:{n}")
        for base, rest in re.findall(r"(AC-[0-9A-Z]+)\.[0-9]+((?:/[0-9]+\.[0-9]+|/[0-9]+)+)", line):
            for part in rest.strip("/").split("/"):
                ac = f"AC-{part}" if "." in part else f"{base}.{part}"
                if ac in refs and f"{f.relative_to(root)}:{n}" not in refs[ac]:
                    refs[ac].append(f"{f.relative_to(root)}:{n}")
for a in acs:
    a["tests"] = sorted(set(refs[a["id"]]))
print(json.dumps(acs, indent=1))
