"""Check app and test syntax without creating bytecode or importing dependencies."""
import ast
from pathlib import Path

root = Path(__file__).resolve().parents[1]
files = [root / "app.py", root / "gunicorn.conf.py", *sorted((root / "tests").glob("*.py")), Path(__file__).resolve()]
for file in files:
    ast.parse(file.read_text(encoding="utf-8"), filename=str(file))
    print(f"Syntax OK: {file.relative_to(root)}")
