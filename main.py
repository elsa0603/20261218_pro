import os
import subprocess
import sys
from pathlib import Path


def run_with_project_python() -> int:
    script = Path(__file__).resolve()
    venv = script.parent / ".venv"
    python = venv / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.is_file() or Path(sys.prefix).resolve() == venv.resolve():
        print("找不到 FastAPI 或 Uvicorn。請先在專案資料夾執行 uv --no-cache sync --locked。", file=sys.stderr)
        return 1

    try:
        return subprocess.call([str(python), str(script), *sys.argv[1:]])
    except KeyboardInterrupt:
        return 130


try:
    from src._20261218_pro import app as app
    from src._20261218_pro import main
except ModuleNotFoundError as error:
    if __name__ != "__main__" or error.name not in {"fastapi", "uvicorn"}:
        raise
    raise SystemExit(run_with_project_python()) from None


if __name__ == "__main__":
    main()
