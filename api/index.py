"""Vercel Serverless Function entrypoint for NeuroPilot FastAPI backend."""

import sys
from pathlib import Path

_ROOT_DIR = Path(__file__).resolve().parent.parent
if str(_ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(_ROOT_DIR))

from neuropilot.backend.app.main import app as _neuropilot_app  # noqa: E402

app = _neuropilot_app
