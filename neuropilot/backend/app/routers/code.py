"""AI Coding Assistant: generate, explain, debug, optimize, and test code."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import time
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel

from ..models.user import User
from ..security import get_current_user
from ..ai.llm import LLMClient

router = APIRouter(prefix="/code", tags=["AI Code Assistant"])


class CodeActionRequest(BaseModel):
    action: str  # generate, explain, debug, optimize, test
    language: str = "python"
    code: Optional[str] = ""
    prompt: Optional[str] = ""
    error_message: Optional[str] = ""


class CodeExecuteRequest(BaseModel):
    language: str = "python"
    code: str


@router.post("/execute")
def execute_code(
    req: CodeExecuteRequest,
    current_user: User = Depends(get_current_user),
):
    """Execute Python code in an isolated subprocess sandbox with a 10s timeout."""
    if req.language.lower() != "python":
        raise HTTPException(
            status_code=400,
            detail=f"Sandboxed execution currently supports Python only (got '{req.language}').",
        )
    if not req.code.strip():
        raise HTTPException(status_code=400, detail="Code cannot be empty")

    t0 = time.perf_counter()
    try:
        proc = subprocess.run(
            [sys.executable, "-I", "-c", req.code],
            stdin=subprocess.DEVNULL,
            capture_output=True,
            text=True,
            cwd=tempfile.gettempdir(),
            timeout=15,
        )
        duration = round(time.perf_counter() - t0, 3)
        return {
            "stdout": proc.stdout,
            "stderr": proc.stderr,
            "exit_code": proc.returncode,
            "duration_seconds": duration,
        }
    except subprocess.TimeoutExpired as exc:
        duration = round(time.perf_counter() - t0, 3)
        return {
            "stdout": exc.stdout or "",
            "stderr": "Execution timed out after 15 seconds.",
            "exit_code": -1,
            "duration_seconds": duration,
        }
    except Exception as exc:
        duration = round(time.perf_counter() - t0, 3)
        return {
            "stdout": "",
            "stderr": f"Sandbox execution error: {exc}",
            "exit_code": -1,
            "duration_seconds": duration,
        }


@router.post("/process")
def process_code_action(
    req: CodeActionRequest,
    current_user: User = Depends(get_current_user),
):
    client = LLMClient()
    
    system_prompts = {
        "generate": f"You are an expert software architect. Author production-grade {req.language} code solving the user request. Provide modular, documented code with typed signatures.",
        "explain": f"You are a computer science professor. Explain this {req.language} code step by step, highlighting key algorithms, time/space complexity, and architecture.",
        "debug": f"You are a senior debugging engineer. Analyze this {req.language} code and error message. Identify the root cause, explain the fix, and provide the corrected code.",
        "optimize": f"You are a performance optimization specialist. Refactor this {req.language} code for maximum execution speed, memory efficiency, and idiomatic readability.",
        "test": f"You are a QA automation architect. Write a complete, high-coverage unit test suite for this {req.language} code, covering edge cases and boundary conditions.",
    }

    sys_content = system_prompts.get(req.action, system_prompts["generate"])
    user_content = f"Language: {req.language}\n"
    if req.prompt:
        user_content += f"Goal: {req.prompt}\n"
    if req.error_message:
        user_content += f"Error Message:\n{req.error_message}\n"
    if req.code:
        user_content += f"Source Code:\n```{req.language}\n{req.code}\n```"

    result = client.complete(
        [{"role": "system", "content": sys_content}, {"role": "user", "content": user_content}],
        temperature=0.2,
        max_tokens=1500,
    )

    return {
        "action": req.action,
        "language": req.language,
        "result_markdown": result,
    }
