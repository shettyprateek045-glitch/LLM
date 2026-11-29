"""AI Coding Assistant: generate, explain, debug, optimize, and test code."""

from __future__ import annotations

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
