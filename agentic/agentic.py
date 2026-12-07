"""File handling for the agentic ITSM workflow.

python agentic.py claim <execution_id>  take one file from Inbox, write Handover/<execution_id>.json
python agentic.py finish <run_id>        write the report to Cleaned, or send the file to Review
"""
import json, os, re, shutil, sys, time, uuid, zipfile
from datetime import datetime
from pathlib import Path

BASE = Path(os.environ.get("AGENTIC_BASE") or Path.home() / ".n8n-files" / "Agentic")
INBOX, WORKING, CLEANED, REVIEW, PROCESSED = (BASE / n for n in ("Inbox", "Working", "Cleaned", "Review", "Processed"))
HANDOVER = BASE / "Handover"
STALE_MINUTES = 45


def safe_stem(name):
    return re.sub(r"[^A-Za-z0-9_-]+", "_", Path(name).stem)[:60] or "file"


def to_review(run, reason):
    info = json.loads((run / "info.json").read_text("utf-8")) if (run / "info.json").exists() else {}
    name = info.get("file", "unknown.xlsx")
    out = REVIEW / f"{safe_stem(name)}_{run.name}"
    out.mkdir(parents=True)
    if (run / "raw.xlsx").exists():
        shutil.copy2(run / "raw.xlsx", out / Path(name).name)
    (out / "WHY_REVIEW.md").write_text(reason, "utf-8")
    if (run / "result.json").exists():
        shutil.copy2(run / "result.json", out / "decision_log.json")
    shutil.rmtree(run)
    return out


def claim():
    for d in (INBOX, WORKING, CLEANED, REVIEW, PROCESSED):
        d.mkdir(parents=True, exist_ok=True)
    for run in WORKING.iterdir():  # runs that crashed halfway are never lost
        if run.is_dir() and time.time() - run.stat().st_mtime > STALE_MINUTES * 60:
            to_review(run, "# Needs review\n\nThe workflow stopped before it finished this file. Put the file back in Inbox to try again.\n")
    for f in sorted(INBOX.glob("*.xlsx"), key=lambda p: p.stat().st_mtime):
        if f.name.startswith("~$"):
            continue
        run = WORKING / (datetime.now().strftime("%Y%m%d_%H%M%S_") + uuid.uuid4().hex[:6])
        if not zipfile.is_zipfile(f) and time.time() - f.stat().st_mtime < 60:
            continue  # probably still being copied
        run.mkdir()
        try:
            os.replace(f, run / "raw.xlsx")
        except OSError:  # open in Excel: try again next minute
            run.rmdir()
            continue
        (run / "info.json").write_text(json.dumps({"file": f.name}), "utf-8")
        if not zipfile.is_zipfile(run / "raw.xlsx"):
            to_review(run, "# Needs review\n\nThis is not a readable Excel file.\n")
            continue
        return {"run_id": run.name, "file": f.name, "path": (run / "raw.xlsx").as_posix()}
    return {}


def bullets(items):
    return "\n".join(f"- {x}" for x in items) if items else "- None"


def finish(run_id):
    if not re.fullmatch(r"\d{8}_\d{6}_[0-9a-f]{6}", run_id):
        sys.exit("Bad run id")
    run = WORKING / run_id
    r = json.loads((run / "result.json").read_text("utf-8"))
    info = json.loads((run / "info.json").read_text("utf-8"))
    ai, log, m = r["ai"], r["log"], r["metrics"]
    trail = "\n".join(f"{i + 1}. {s}" for i, s in enumerate(ai["steps"])) or "- No completed steps"
    plan = r["plan"]
    changes = bullets([f'Column "{c["raw"]}" read as {c["standard"]}' for c in plan.get("column_map", []) if c["raw"] != c["standard"]]
                      + [f'{v["column"]}: "{v["raw"]}" changed to "{v["clean"]}"' for v in plan.get("value_map", [])])
    comment = ai["summary"] or "No AI comments for this file. Only the standard cleaning rules were used."
    if ai["unverified_numbers"]:
        comment += "\n\n**Check before sharing:** these numbers in the AI text were not found in the data results: " + ", ".join(ai["unverified_numbers"])
    if r["decision"] != "publish":
        out = to_review(run, f"# Needs review: {info['file']}\n\n## Why\n{bullets(r['reasons'])}\n\n## What the AI said\n{comment}\n\n"
                             f"## Changes it planned\n{changes}\n\n## What the agent did\n{trail}\n\nFix the file and put it back in Inbox.\n")
        return {"decision": "review", "folder": out.name}

    import pandas as pd
    from dashboard import draw
    out = CLEANED / f"{safe_stem(info['file'])}_{run_id}"
    tmp = run / "out"
    shutil.rmtree(tmp, ignore_errors=True)
    tmp.mkdir()
    df = pd.DataFrame(r["rows"], columns=r["columns"])
    with pd.ExcelWriter(tmp / "cleaned_incidents.xlsx", engine="openpyxl") as w:
        df.to_excel(w, index=False, sheet_name="Cleaned")
        for row in w.sheets["Cleaned"].iter_rows():
            for c in row:
                if c.data_type == "f":  # text starting with "=" must stay text
                    c.data_type = "s"
    draw(df, tmp / "ITSM_Dashboard.png")
    sla = "not available" if m["sla_missed_percent"] is None else f"{m['sla_missed']} of {m['resolved_with_sla']} ({m['sla_missed_percent']}%)"
    (tmp / "SDM_Summary.md").write_text(
        f"# ITSM incident summary\n\nSource file: {info['file']}\n\n## Key figures (calculated by code)\n"
        f"- Incidents: {m['incidents']}\n- Open or in progress: {m['open_or_in_progress']}\n- P1: {m['p1']}\n- Unassigned: {m['unassigned']}\n"
        f"- Missed SLA target: {sla}\n- Average resolution time: {m['average_resolution_hours']} hours\n\n## AI comments\n{comment}\n\n"
        f"## Data warnings\n{bullets(r['warnings'])}\n\n## Cleaning\n- Rows in: {log['rows_in']}\n- Duplicates removed: {log['duplicates_removed']}\n"
        f"- Text fixes: {log['text_fixed']}\n- Values renamed: {log['values_mapped']}\n- Blanks filled: {log['blanks_filled']}\n- Dates converted: {log['dates_converted']}\n- Rows out: {log['rows_out']}\n\n"
        f"## Changes chosen by the agent\n{changes}\n\n## What the agent did\n{trail}\n", "utf-8")
    (tmp / "decision_log.json").write_text(json.dumps({k: v for k, v in r.items() if k != "rows"}, indent=2, ensure_ascii=False), "utf-8")
    os.replace(tmp, out)
    os.replace(run / "raw.xlsx", PROCESSED / f"{safe_stem(info['file'])}_{run_id}.xlsx")
    shutil.rmtree(run)
    return {"decision": "publish", "folder": out.name}


def main():
    if sys.argv[1] == "finish":
        print(json.dumps(finish(sys.argv[2])))
        return
    # n8n on Windows loses printed output, so the claim is handed over in a file
    execution = sys.argv[2]
    if not re.fullmatch(r"[A-Za-z0-9_-]{1,40}", execution):
        sys.exit("Bad execution id")
    HANDOVER.mkdir(parents=True, exist_ok=True)
    for old in HANDOVER.glob("*.json"):
        if time.time() - old.stat().st_mtime > 3600:
            old.unlink()
    (HANDOVER / f"{execution}.json").write_text(json.dumps(claim()), "utf-8")


if __name__ == "__main__":
    main()
