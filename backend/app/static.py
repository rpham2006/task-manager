"""Serves the built React site, so the whole app is one deployable."""

from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse


def mount_frontend(app: FastAPI, root: Path) -> None:
    root = root.resolve()
    index = root / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    def site(path: str) -> FileResponse:
        if path == "api" or path.startswith("api/"):
            raise HTTPException(404, "Not found")  # an unknown API route must not turn into the web page
        candidate = (root / path).resolve()
        # Only files inside the site folder are served; ../ tricks fall through to the home page.
        if candidate.is_file() and root in candidate.parents:
            return FileResponse(candidate)
        return FileResponse(index)  # any other address is a page the React router handles
