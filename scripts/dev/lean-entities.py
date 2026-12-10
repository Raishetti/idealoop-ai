"""Turns typeorm-model-generator output into lean, column-only entity classes.

- drops relation decorators/properties (joins are done explicitly in services)
- singular class names with an `Entity` suffix (Ideas -> IdeaEntity)
- non-optional fields (`!`), numeric columns converted to numbers, vector columns skipped
Usage: python3 lean-entities.py <generator out dir> <target dir>
"""
import os, re, sys

SRC, DST = sys.argv[1], sys.argv[2]
os.makedirs(DST, exist_ok=True)
IRREG = {"Ideas": "Idea", "Users": "User", "Roles": "Role", "Permissions": "Permission", "Departments": "Department",
         "IdeaCategories": "IdeaCategory", "StrategicThemes": "StrategicTheme", "SystemSettings": "SystemSetting",
         "AuditLogs": "AuditLog", "Notifications": "Notification", "IdeaStatusHistory": "IdeaStatusHistory",
         "EvaluationCriteria": "EvaluationCriterion", "AiAgentEvaluationCriteria": "AiAgentEvaluationCriterion",
         "IdeaSimilarities": "IdeaSimilarity", "IdeaApprovals": "IdeaApproval", "ImpactMeasurements": "ImpactMeasurement",
         "AiAgentCategories": "AiAgentCategory", "IdeaContributors": "IdeaContributor", "RolePermissions": "RolePermission",
         "UserRoles": "UserRole", "IdeaTags": "IdeaTag", "ImplementationUpdates": "ImplementationUpdate"}
def singular(n):
    if n in IRREG: return IRREG[n]
    if n.endswith("ies"): return n[:-3] + "y"
    if n.endswith("ses"): return n[:-2]
    if n.endswith("s"): return n[:-1]
    return n
RELATION = re.compile(r"@(ManyToOne|OneToMany|OneToOne|ManyToMany|JoinColumn|JoinTable|RelationId)\b")
index = []
for fn in sorted(os.listdir(SRC)):
    if not fn.endswith(".ts"): continue
    src = open(os.path.join(SRC, fn)).read()
    cls = fn[:-3]
    new = singular(cls) + "Entity"
    body = src.split("export class", 1)[1]
    head_decorators = src.split("export class", 1)[0]
    head_decorators = "\n".join(l for l in head_decorators.splitlines() if l.startswith("@Index") or l.startswith("@Entity") or l.startswith("  ") and False)
    # collect @Index blocks (may span lines) and @Entity line from the header
    hdr = src.split("export class", 1)[0]
    decos = re.findall(r"(@(?:Index|Entity)\((?:[^()]|\([^()]*\))*\))", hdr, re.S)
    members = re.findall(r"(  @\w+\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*\)\s*\n\s*public (\w+)\??: ([^;]+);)", body, re.S)
    out_members = []
    for block, name, typ in members:
        if RELATION.search(block): continue
        if '"USER-DEFINED"' in block: continue  # vector column: accessed with raw SQL only
        block = re.sub(r"public (\w+)\?:", r"public \1!:", block)
        if block.lstrip().startswith('@Column("numeric"') or block.lstrip().startswith('@Column("bigint"'):
            block = block.replace('@Column("numeric", {', '@Column("numeric", { transformer: numeric,', 1).replace('@Column("bigint", {', '@Column("bigint", { transformer: numeric,', 1)
            block = re.sub(r": string( \| null)?;", lambda m: ": number" + (m.group(1) or "") + ";", block)
        out_members.append(block)
    uses_numeric = any("transformer: numeric" in b for b in out_members)
    imports = ["Column", "Entity"] + (["Index"] if any(d.startswith("@Index") for d in decos) else [])
    text = f'import {{ {", ".join(imports)} }} from "typeorm";\n'
    if uses_numeric: text += 'import { numeric } from "./transformers";\n'
    text += "\n" + "\n".join(decos) + f"\nexport class {new} {{\n" + "\n\n".join(out_members) + "\n}\n"
    kebab = re.sub(r"(?<!^)(?=[A-Z])", "-", singular(cls)).lower()
    open(os.path.join(DST, f"{kebab}.entity.ts"), "w").write(text)
    index.append((new, kebab))
open(os.path.join(DST, "transformers.ts"), "w").write(
    'import { ValueTransformer } from "typeorm";\n\n/** PostgreSQL numeric/bigint arrive as strings; expose them as numbers. */\n'
    'export const numeric: ValueTransformer = {\n  to: (v: number | null | undefined) => v,\n  from: (v: string | null) => (v === null || v === undefined ? v : Number(v)),\n};\n')
idx = "".join(f'import {{ {n} }} from "./{k}.entity";\n' for n, k in index)
idx += "\nexport const ENTITIES = [\n" + "".join(f"  {n},\n" for n, _ in index) + "];\n\nexport {\n" + "".join(f"  {n},\n" for n, _ in index) + "};\n"
open(os.path.join(DST, "index.ts"), "w").write(idx)
print(len(index), "entities")

# ── Pass 2: reconcile with the live schema (DB is the source of truth) ──
if len(sys.argv) > 3:
    import subprocess, json as _json
    dsn = sys.argv[3]
    q = ("select json_agg(json_build_object('t',table_name,'c',column_name,'dt',data_type,'udt',udt_name,'n',is_nullable) order by table_name, ordinal_position) "
         "from information_schema.columns where table_schema='public'")
    cols = _json.loads(subprocess.check_output(["psql", dsn, "-Atc", q]).decode())
    bytable = {}
    for c in cols: bytable.setdefault(c["t"], []).append(c)
    TS = {"uuid": "string", "text": "string", "citext": "string", "boolean": "boolean", "integer": "number", "smallint": "number",
          "jsonb": "any", "timestamp with time zone": "Date", "date": "string", "bytea": "Buffer", "numeric": "number", "bigint": "number"}
    camel = lambda s: re.sub(r"_([a-z])", lambda m: m.group(1).upper(), s)
    added = 0
    for fn in os.listdir(DST):
        if not fn.endswith(".entity.ts"): continue
        p = os.path.join(DST, fn); t = open(p).read()
        t = re.sub(r"@Index\((?:[^()]|\([^()]*\))*\)\n", "", t, flags=re.S)
        t = re.sub(r",?\s*unique: true", "", t)
        t = t.replace("import { Column, Entity, Index }", "import { Column, Entity }")
        table = re.search(r'@Entity\("(\w+)"', t).group(1)
        have = set(re.findall(r'name: "(\w+)"', t))
        extra = []
        for c in bytable.get(table, []):
            if c["c"] in have or c["udt"] == "vector": continue
            nullable = c["n"] == "YES"
            if c["dt"] == "ARRAY":
                base = {"_uuid": "uuid", "_text": "text"}[c["udt"]]
                deco = f'  @Column("{base}", {{ name: "{c["c"]}", array: true }})'
                typ = "string[]"
            elif c["dt"] == "USER-DEFINED":
                deco = f'  @Column("enum", {{ name: "{c["c"]}", enumName: "{c["udt"]}", nullable: {str(nullable).lower()} }})'
                typ = "string"
            else:
                tr = " transformer: numeric," if c["dt"] in ("numeric", "bigint") else ""
                deco = f'  @Column("{c["dt"]}", {{{tr} name: "{c["c"]}", nullable: {str(nullable).lower()} }})'
                typ = TS.get(c["dt"], "any")
            extra.append(f'{deco}\n  public {camel(c["c"])}!: {typ}{" | null" if nullable else ""};')
            added += 1
        if extra:
            if "transformer: numeric" in "".join(extra) and "./transformers" not in t:
                t = t.replace('from "typeorm";\n', 'from "typeorm";\nimport { numeric } from "./transformers";\n', 1)
            t = t.rstrip().rstrip("}") + "\n\n" + "\n\n".join(extra) + "\n}\n"
        open(p, "w").write(t)
    # tables with no entity file (none expected)
    names = {re.search(r'@Entity\("(\w+)"', open(os.path.join(DST, f)).read()).group(1) for f in os.listdir(DST) if f.endswith(".entity.ts")}
    print("added columns:", added, "| tables without entity:", sorted(set(bytable) - names))
