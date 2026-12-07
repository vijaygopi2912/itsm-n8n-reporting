"""Move processed raw files from ITSMRAW to Processed.

Usage: python move_processed.py <base64 of a JSON list of file names>
Names are base64-encoded so a file name can never be run as a shell command.
Only the files the workflow actually read are moved.
"""
import base64, json, shutil, sys
from datetime import datetime
from pathlib import Path

BASE = Path(sys.argv[2]) if len(sys.argv) > 2 else Path.home() / ".n8n-files"
RAW, DONE = BASE / "ITSMRAW", BASE / "Processed"

names = json.loads(base64.b64decode(sys.argv[1]).decode("utf-8"))
DONE.mkdir(exist_ok=True)
stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
moved = []
for name in names:
    if not name or Path(name).name != name or not name.lower().endswith(".xlsx"):
        sys.exit(f"Refusing unexpected file name: {name!r}")
    src = RAW / name
    target = DONE / f"{src.stem}_{stamp}{src.suffix}"
    shutil.move(str(src), str(target))
    moved.append(target.name)
print(json.dumps({"moved": moved}))
