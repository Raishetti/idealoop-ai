"""Lexical similarity proxy for the 8 IdeaLoop sample ideas.

Embedding text follows ai-architecture.md §5.1 (title + description; expected impact excluded).
Real MiniLM embeddings were not reachable from this workspace, so this is a TF-IDF proxy.
"""
import itertools
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.metrics.pairwise import cosine_similarity

IDEAS = {
    "IDEA-001": ("Automated QA Environment Booking Bot", "A Slack bot that lets QA engineers reserve staging servers in 2-hour blocks and auto-releases them if idle, preventing accidental overwrites during regression runs."),
    "IDEA-002": ("Shared Staging Server Scheduler in Teams", "Build a calendar booking tool inside Microsoft Teams so developers and testers can lock test environments before deploying branches and avoid clashing."),
    "IDEA-003": ("Smart Staging Lock & Auto-Teardown", "Integrate CI/CD pipelines with a lightweight lock manager that blocks deployments to staging if active automated tests are running, and spins down idle containers at night."),
    "IDEA-004": ("AI-Assisted Database Migration Reviewer", "Scan SQL migration scripts in pull requests to flag missing indexes, table-locking ALTER statements, and rollback risks before DBA approval."),
    "IDEA-005": ("One-Click Client Holiday & Leave Sync", "Parse outgoing OOO emails and calendar invites to flag mismatches between internal HRMS leave records and client billing sheets before month-end invoicing."),
    "IDEA-006": ("Free Coffee Machine on 3rd Floor", "Install an espresso machine near the east wing pantry so people don't have to walk downstairs."),
    "IDEA-007": ("Automated PII Masking for Lower Environments", "An automated data-sanitization pipeline that masks customer emails, phone numbers, and PAN/Aadhaar fields whenever production snapshots are cloned to QA."),
    "IDEA-008": ("App Idea", "We should use AI to write unit tests automatically for old code."),
}

ids = list(IDEAS)
texts = [f"{t}. {d}" for t, d in IDEAS.values()]
for label, kw in [("word 1-2gram", dict(ngram_range=(1, 2), stop_words="english", sublinear_tf=True)),
                  ("char 3-5gram", dict(analyzer="char_wb", ngram_range=(3, 5), sublinear_tf=True))]:
    m = cosine_similarity(TfidfVectorizer(**kw).fit_transform(texts))
    print(f"\n## {label}")
    print("pair      " + "  ".join(i[-3:] for i in ids))
    for i, a in enumerate(ids):
        print(a[-3:] + "       " + "  ".join(f"{m[i, j]:.2f}" if i != j else " -- " for j in range(len(ids))))
    print("top pairs:", sorted(((round(m[i, j], 2), ids[i][-3:] + "-" + ids[j][-3:]) for i, j in itertools.combinations(range(8), 2)), reverse=True)[:8])
