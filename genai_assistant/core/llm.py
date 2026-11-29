"""Thin LLM client: retries, streaming, and streamed tool-call assembly.
Supports OpenAI-compatible APIs (Groq, OpenAI, Ollama) and native Google Gemini API.
"""

from __future__ import annotations

import json
import os
from typing import Iterator

import httpx
import openai
from openai import OpenAI

from .config import PROVIDERS, api_key_for


class MissingKeyError(RuntimeError):
    pass


class LLMClient:
    def __init__(self, provider: str, model: str | None = None,
                 api_key: str | None = None, timeout: float = 90.0) -> None:
        if provider not in PROVIDERS:
            raise ValueError(f"Unknown provider '{provider}'")
        cfg = PROVIDERS[provider]
        key = api_key or api_key_for(provider)
        if not key:
            raise MissingKeyError(
                f"No API key for {provider}. Add {cfg['key_env']}=... to your .env file."
            )
        self.provider = provider
        self.model = (model or "").strip() or cfg["default_model"]
        self.api_key = key
        self.timeout = timeout

        if self.provider == "gemini":
            self.base_url = cfg["base_url"].rstrip("/")
            self.client = None
        else:
            self.client = OpenAI(api_key=key, base_url=cfg["base_url"],
                                 max_retries=3, timeout=timeout)

    # ------------------------------------------------ Gemini Native Implementation
    def _gemini_format_tools(self, tools: list[dict] | None) -> list[dict] | None:
        if not tools:
            return None
        decls = []
        for t in tools:
            fn = t.get("function", t)
            params = fn.get("parameters", {})
            decls.append({
                "name": fn["name"],
                "description": fn.get("description", ""),
                "parameters": params,
            })
        return [{"function_declarations": decls}]

    def _gemini_format_messages(self, messages: list[dict]) -> tuple[dict | None, list[dict]]:
        system_instruction = None
        contents: list[dict] = []

        for m in messages:
            role = m["role"]
            if role == "system":
                system_instruction = {"parts": [{"text": m["content"]}]}
            elif role == "user":
                parts = []
                if m.get("image"):
                    img = m["image"]
                    parts.append({"inline_data": {"mime_type": img["mime_type"], "data": img["data"]}})
                parts.append({"text": m.get("content") or ""})
                contents.append({"role": "user", "parts": parts})
            elif role == "assistant":
                if m.get("_gemini_parts"):
                    contents.append({"role": "model", "parts": m["_gemini_parts"]})
                elif m.get("tool_calls"):
                    parts = []
                    if m.get("content"):
                        parts.append({"text": m["content"]})
                    for tc in m["tool_calls"]:
                        fn = tc.get("function", tc)
                        args = fn.get("arguments", "{}")
                        if isinstance(args, str):
                            try:
                                args = json.loads(args)
                            except Exception:
                                args = {}
                        part: dict = {
                            "functionCall": {
                                "name": fn.get("name", tc.get("name")),
                                "args": args,
                            }
                        }
                        if tc.get("thoughtSignature"):
                            part["thoughtSignature"] = tc["thoughtSignature"]
                        parts.append(part)
                    contents.append({"role": "model", "parts": parts})
                else:
                    contents.append({"role": "model", "parts": [{"text": m.get("content") or ""}]})
            elif role == "tool":
                call_name = m.get("tool_name") or m.get("name") or "tool"
                contents.append({
                    "role": "user",
                    "parts": [{
                        "functionResponse": {
                            "name": call_name,
                            "response": {"result": m.get("content", "")}
                        }
                    }]
                })
        return system_instruction, contents

    def _gemini_complete(self, messages: list[dict], temperature: float = 0.3,
                         max_tokens: int = 600) -> str:
        system, contents = self._gemini_format_messages(messages)
        url = f"{self.base_url}/models/{self.model}:generateContent?key={self.api_key}"
        payload: dict = {
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens}
        }
        if system:
            payload["system_instruction"] = system

        resp = httpx.post(url, json=payload, timeout=self.timeout)
        if resp.status_code != 200:
            raise RuntimeError(f"Gemini API error ({resp.status_code}): {resp.text}")
        data = resp.json()
        candidates = data.get("candidates", [])
        if not candidates:
            return ""
        parts = candidates[0].get("content", {}).get("parts", [])
        return "".join(p.get("text", "") for p in parts)

    def _gemini_stream(self, messages: list[dict], tools: list[dict] | None = None,
                       temperature: float = 0.5, max_tokens: int = 1500
                       ) -> Iterator[tuple[str, object]]:
        system, contents = self._gemini_format_messages(messages)
        url = f"{self.base_url}/models/{self.model}:streamGenerateContent?alt=sse&key={self.api_key}"
        payload: dict = {
            "contents": contents,
            "generationConfig": {"temperature": temperature, "maxOutputTokens": max_tokens}
        }
        if system:
            payload["system_instruction"] = system
        if tools:
            payload["tools"] = self._gemini_format_tools(tools)

        calls = []
        raw_parts = []
        with httpx.stream("POST", url, json=payload, timeout=self.timeout) as resp:
            if resp.status_code != 200:
                body = resp.read().decode("utf-8", errors="replace")
                raise RuntimeError(f"Gemini API error ({resp.status_code}): {body}")
            for line in resp.iter_lines():
                if line.startswith("data:"):
                    line_data = line[5:].strip()
                    if not line_data:
                        continue
                    try:
                        chunk = json.loads(line_data)
                    except json.JSONDecodeError:
                        continue
                    candidates = chunk.get("candidates", [])
                    if not candidates:
                        continue
                    parts = candidates[0].get("content", {}).get("parts", [])
                    for p in parts:
                        raw_parts.append(p)
                        if "text" in p and p["text"]:
                            yield "text", p["text"]
                        if "functionCall" in p:
                            fc = p["functionCall"]
                            call_id = fc.get("id") or f"call_{len(calls)}"
                            calls.append({
                                "id": call_id,
                                "name": fc.get("name"),
                                "arguments": json.dumps(fc.get("args", {})),
                                "thoughtSignature": p.get("thoughtSignature"),
                                "_raw_part": p,
                            })
        if calls:
            yield "tool_calls", calls
            yield "_gemini_raw_parts", raw_parts

    # ------------------------------------------------ Main Interface
    def complete(self, messages: list[dict], temperature: float = 0.3,
                 max_tokens: int = 600) -> str:
        if self.provider == "gemini":
            return self._gemini_complete(messages, temperature=temperature, max_tokens=max_tokens)
        resp = self.client.chat.completions.create(
            model=self.model, messages=messages,
            temperature=temperature, max_tokens=max_tokens,
        )
        return resp.choices[0].message.content or ""

    def stream(self, messages: list[dict], tools: list[dict] | None = None,
               temperature: float = 0.5, max_tokens: int = 1500
               ) -> Iterator[tuple[str, object]]:
        if self.provider == "gemini":
            yield from self._gemini_stream(messages, tools=tools, temperature=temperature,
                                           max_tokens=max_tokens)
            return

        kwargs: dict = dict(model=self.model, messages=messages, temperature=temperature,
                            max_tokens=max_tokens, stream=True)
        if tools:
            kwargs["tools"] = tools
            kwargs["tool_choice"] = "auto"

        calls: dict[int, dict] = {}
        for event in self.client.chat.completions.create(**kwargs):
            if not event.choices:
                continue
            delta = event.choices[0].delta
            if delta.content:
                yield "text", delta.content
            for tc in delta.tool_calls or []:
                idx = tc.index if tc.index is not None else len(calls)
                slot = calls.setdefault(idx, {"id": "", "name": "", "arguments": ""})
                if tc.id:
                    slot["id"] = tc.id
                if tc.function:
                    if tc.function.name and not slot["name"]:
                        slot["name"] = tc.function.name
                    if tc.function.arguments:
                        slot["arguments"] += tc.function.arguments
        if calls:
            yield "tool_calls", [calls[i] for i in sorted(calls)]


def friendly_error(exc: Exception) -> str:
    """Turn provider exceptions into messages a user can act on."""
    if isinstance(exc, MissingKeyError):
        return str(exc)
    if isinstance(exc, openai.AuthenticationError):
        return "The API key was rejected. Check the key in your .env file."
    if isinstance(exc, openai.RateLimitError):
        return "Rate limit reached for this provider. Wait a minute or switch provider/model."
    if isinstance(exc, openai.NotFoundError):
        return "Model not found. Check the model name in Settings."
    if isinstance(exc, openai.APIConnectionError):
        return "Couldn't reach the provider. Check your internet (or that Ollama is running)."
    if isinstance(exc, openai.BadRequestError):
        msg = str(exc)
        if "tool" in msg.lower():
            return ("This model rejected the tool call. Turn off 'Tools' in Settings "
                    "or choose a model that supports function calling.")
        return f"The provider rejected the request: {msg[:300]}"
    err_str = str(exc)
    if "Gemini API error" in err_str:
        if "403" in err_str or "API_KEY_INVALID" in err_str:
            return "Gemini API key is invalid or lacks permission. Check Google AI Studio."
        if "429" in err_str or "RESOURCE_EXHAUSTED" in err_str:
            return "Gemini free rate limit reached. Please wait a moment."
        return f"Google Gemini Error: {err_str[:250]}"
    return f"Unexpected error: {exc}"
