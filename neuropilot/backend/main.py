"""Top-level FastAPI entrypoint for Vercel and ASGI servers."""

from app.main import app as _neuropilot_app

app = _neuropilot_app
