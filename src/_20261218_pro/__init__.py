import os
import re
from pathlib import Path
from urllib.parse import quote

import uvicorn
from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


STATIC_DIR = Path(__file__).resolve().parent / "static"
IMAGE_DIR = STATIC_DIR / "images"
IMAGE_EXTENSIONS = {".jpg", ".jpeg", ".png", ".webp", ".avif", ".gif"}
DEMO_TITLES = {
    "01-lake.jpg": "山湖倒影",
    "02-forest.jpg": "林間薄霧",
    "03-desert.jpg": "沙漠曲線",
    "04-stars.jpg": "山巔星夜",
}

app = FastAPI(title="手勢偵測", docs_url=None, redoc_url=None, openapi_url=None)


@app.get("/")
def index() -> FileResponse:
    return FileResponse(STATIC_DIR / "index.html")


@app.get("/healthz")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/slides")
def slides() -> list[dict[str, str]]:
    if not IMAGE_DIR.is_dir():
        return []

    images = sorted(IMAGE_DIR.iterdir(), key=lambda path: (path.name.casefold(), path.name))
    return [
        {
            "title": DEMO_TITLES.get(image.name) or re.sub(r"^\d+[-_ ]+", "", image.stem),
            "url": f"/static/images/{quote(image.name)}",
        }
        for image in images
        if image.suffix.lower() in IMAGE_EXTENSIONS and image.is_file()
    ]


app.mount("/static", StaticFiles(directory=STATIC_DIR), name="static")


def main() -> None:
    port = os.environ.get("PORT")
    uvicorn.run(app, host="0.0.0.0" if port else "127.0.0.1", port=int(port or "8000"))
