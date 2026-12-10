"""Lexical fallback with the seeded domain glossary (ADR-030), applied before TF-IDF.
Usage: python3 -I synonyms.py <similarity.py> <lexical-glossary.json>
"""
import itertools, json, re, sys

src = open(sys.argv[1]).read().split("ids = list(IDEAS)")[0]
ns = {}; exec(src, ns)
IDEAS = ns["IDEAS"]
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

groups = json.load(open(sys.argv[2]))["groups"]
pairs = sorted(((t.lower(), g["canonical"]) for g in groups for t in g["terms"]), key=lambda p: -len(p[0]))

def norm(text):
    text = text.lower()
    for term, canon in pairs:
        text = re.sub(r"(?<![\w-])" + re.escape(term) + r"(?![\w-])", f" {canon} ", text)
    return text

ids = list(IDEAS)
texts = [norm(f"{t}. {d}") for t, d in IDEAS.values()]
m = cosine_similarity(TfidfVectorizer(stop_words="english", sublinear_tf=True, token_pattern=r"(?u)\b\w\w+\b").fit_transform(texts))
res = sorted(((round(float(m[i, j]), 2), ids[i][-3:] + "-" + ids[j][-3:]) for i, j in itertools.combinations(range(8), 2)), reverse=True)
print(res[:12])
cluster = {"001-002", "001-003", "002-003"}
lo = min(s for s, p in res if p in cluster); hi = max(s for s, p in res if p not in cluster)
print(f"lowest cluster pair {lo}, highest other pair {hi}, margin {round(lo - hi, 2)}")
