"""Create or append shortlisted jobs to tracker.xlsx with Day 3 / Day 7 formulas.

Usage:
    python scripts/update_tracker.py <tracker.xlsx> <jobs.json>

Each item in jobs.json should contain:
    {"company": "...", "role": "...", "link": "...", "status": "Not applied", "note": "..."}
"""
import json
import sys
from pathlib import Path
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

HEADERS = [
    "Company",
    "Role",
    "Link",
    "Applied Date",
    "Reply Status",
    "Day 3 Follow Up",
    "Day 7 Follow Up",
    "Interview Date",
    "Next Action",
]

THIN = Side(border_style="thin", color="CBD5E1")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)
LINK_FONT = Font(name="Calibri", size=10, color="1D4ED8", underline="single")
BODY_FONT = Font(name="Calibri", size=10, color="111827")


def init_workbook():
    wb = Workbook()
    ws = wb.active
    ws.title = "Job Tracker"
    header_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    header_fill = PatternFill(start_color="1F2937", end_color="1F2937", fill_type="solid")
    ws.append(HEADERS)
    for col_idx in range(1, len(HEADERS) + 1):
        cell = ws.cell(1, col_idx)
        cell.font = header_font
        cell.fill = header_fill
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
    ws.row_dimensions[1].height = 28
    dv = DataValidation(
        type="list",
        formula1='"Not applied,Applied - Waiting,Replied,Interview,Offer,Rejected,Ghosted"',
        allow_blank=True,
    )
    ws.add_data_validation(dv)
    dv.add("E2:E200")
    for i, w in enumerate([26, 44, 42, 14, 18, 16, 16, 15, 48], start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.freeze_panes = "A2"
    return wb


def main():
    if len(sys.argv) != 3:
        raise SystemExit("Usage: python scripts/update_tracker.py <tracker.xlsx> <jobs.json>")
    tracker_path = Path(sys.argv[1])
    jobs = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))

    wb = load_workbook(tracker_path) if tracker_path.exists() else init_workbook()
    ws = wb.active

    existing_urls = {
        str(ws.cell(r, 3).value or "").split("?")[0].lower().strip()
        for r in range(2, ws.max_row + 1)
    }

    added = 0
    for j in jobs:
        link = str(j.get("link") or "").strip()
        if link and link.split("?")[0].lower() in existing_urls:
            continue
        r = ws.max_row + 1
        ws.cell(r, 1, j.get("company", ""))
        ws.cell(r, 2, j.get("role", ""))
        lc = ws.cell(r, 3, link)
        if link:
            lc.hyperlink = link
            lc.font = LINK_FONT
        ws.cell(r, 4, None).number_format = "yyyy-mm-dd"
        ws.cell(r, 5, j.get("status", "Not applied"))
        ws.cell(r, 6, f'=IF(ISNUMBER(D{r}),D{r}+3,"")').number_format = "yyyy-mm-dd"
        ws.cell(r, 7, f'=IF(ISNUMBER(D{r}),D{r}+7,"")').number_format = "yyyy-mm-dd"
        ws.cell(r, 8, None).number_format = "yyyy-mm-dd"
        ws.cell(r, 9, j.get("note", ""))
        for col_idx in range(1, 10):
            cell = ws.cell(r, col_idx)
            if col_idx != 3:
                cell.font = BODY_FONT
            cell.border = BORDER
            cell.alignment = Alignment(
                horizontal="center" if col_idx in (4, 5, 6, 7, 8) else "left",
                vertical="center",
                wrap_text=True,
            )
        ws.row_dimensions[r].height = 24
        if link:
            existing_urls.add(link.split("?")[0].lower())
        added += 1

    ws.auto_filter.ref = f"A1:I{ws.max_row}"
    wb.save(tracker_path)
    print(f"Added {added} new row(s) to {tracker_path} (total rows: {ws.max_row})")


if __name__ == "__main__":
    main()
