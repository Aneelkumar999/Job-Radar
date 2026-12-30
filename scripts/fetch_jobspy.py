"""Best-effort JobSpy scraper for India intern / fresher AI, ML, Python, Full-Stack & SDE roles.

Saves JSON records to data/jobspy_results.json (or OUT_FILE env var).
Never fails the whole pipeline if one board rate-limits or returns 403.
"""
import json
import os
from pathlib import Path

OUT_FILE = Path(os.environ.get("OUT_FILE", "data/jobspy_results.json"))
HOURS_OLD = int(os.environ.get("HOURS_OLD", "24"))
RESULTS_WANTED = int(os.environ.get("RESULTS_WANTED", "20"))
LOCATION = os.environ.get("LOCATION", "India")

QUERIES = [
    ("AI ML Intern", ["indeed", "linkedin"]),
    ("Software Developer Intern", ["indeed", "linkedin", "naukri"]),
    ("Python Developer Fresher", ["indeed", "naukri"]),
    ("Full Stack Developer Intern", ["indeed", "linkedin", "naukri"]),
    ("SDE Intern", ["indeed", "linkedin"]),
]


def main() -> None:
    OUT_FILE.parent.mkdir(parents=True, exist_ok=True)
    try:
        import pandas as pd
        from jobspy import scrape_jobs
    except ImportError as exc:
        print(f"JobSpy dependencies not installed ({exc}); writing empty results.")
        OUT_FILE.write_text("[]", encoding="utf-8")
        return

    all_dfs = []
    for term, sites in QUERIES:
        try:
            df = scrape_jobs(
                site_name=sites,
                search_term=term,
                location=LOCATION,
                results_wanted=RESULTS_WANTED,
                hours_old=HOURS_OLD,
                country_indeed="India",
            )
            count = len(df)
            print(f"[JobSpy] {term}: {count} rows")
            if count > 0:
                all_dfs.append(df)
        except Exception as exc:
            print(f"[JobSpy] {term} skipped due to error: {exc}")

    if all_dfs:
        merged = pd.concat(all_dfs, ignore_index=True)
        merged.to_json(OUT_FILE, orient="records", date_format="iso", indent=2)
        print(f"[JobSpy] Saved {len(merged)} rows to {OUT_FILE}")
    else:
        OUT_FILE.write_text("[]", encoding="utf-8")
        print(f"[JobSpy] Saved 0 rows to {OUT_FILE}")


if __name__ == "__main__":
    main()
