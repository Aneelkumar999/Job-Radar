# AI-Assisted Job Discovery & Tracking Pipeline

A lightweight, **human-in-the-loop** automation pipeline that aggregates job postings from multiple open sources, removes duplicates and closed/ineligible listings, verifies links live, updates an Excel tracker with automatic follow-up formulas, and sends morning Telegram alerts.

> **Safety rule:** This pipeline **never** submits applications, **never** logs in to job portals, and **never** sends emails or messages to employers. A human reviews every shortlist and clicks Apply.

## Architecture

```mermaid
flowchart LR
  A["FreeHire REST API"] --> D["Merge & Deduplicate (merge_dedup.mjs)"]
  B["career-ops scanner"] --> D
  C["JobSpy (Indeed / Naukri)"] --> D
  D --> E["Live Link & Eligibility Check (check_liveness.mjs)"]
  E --> F["CV Fit Scoring & Review"]
  F --> G["Excel Tracker (update_tracker.py)"]
  F --> H["Telegram Alert (notify_telegram.mjs)"]
```

## What's Included

- **`scripts/fetch_freehire.mjs`** — Queries FreeHire's public REST API with country, seniority, and recency filters, removing unrelated domains and 2+ year roles.
- **`scripts/merge_dedup.mjs`** — Combines FreeHire, `career-ops`, and JobSpy outputs, normalizing company names and titles to drop cross-source duplicates.
- **`scripts/check_liveness.mjs`** — Performs live HTTP checks (plus FreeHire `closed_at` lookups) to catch `404`/expired postings and internal-only links (`_Internal`).
- **`scripts/update_tracker.py`** — Creates or appends to `tracker.xlsx` (`openpyxl`) with status dropdown validation, clickable hyperlinks, and auto-calculated **Day 3 / Day 7** follow-up formulas.
- **`scripts/notify_telegram.mjs`** — Sends a concise morning alert via the Telegram Bot API using credentials from `.env.telegram` (never hardcoded).

## Quick Start

```bash
# 1. Node.js >= 22 required
node scripts/fetch_freehire.mjs
node scripts/merge_dedup.mjs
node scripts/check_liveness.mjs

# 2. Python >= 3.10 for tracker & optional JobSpy
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt
.venv/Scripts/python scripts/update_tracker.py tracker.xlsx data/checked_jobs.json

# 3. Optional Telegram alerts
cp .env.example .env.telegram   # fill in your bot token & chat ID
node scripts/notify_telegram.mjs "Daily scan finished!"
```

## Credits

This project integrates three excellent open-source / public tools (none of them are vendored here):
- **[career-ops](https://github.com/career-ops-hq/career-ops)** — ATS PDF CV generation, fact-checking (`verify-cv-facts.mjs`), and portal scanning.
- **[FreeHire API](https://freehire.me/docs/api.md)** — Public job posting search API.
- **[JobSpy](https://github.com/speedyapply/JobSpy)** — Multi-board job scraper (configured for Indeed & Naukri).

## Privacy & Security

`.gitignore` excludes `.env.telegram`, `tracker.xlsx`, `cv.md`, generated PDFs, and raw scan outputs so secrets and personal data are never committed.
