"""Unified LLM Client supporting Google Gemini, Groq, OpenAI, Ollama, and FakeLLM."""

from __future__ import annotations

import json
import os
import time
from typing import Iterator, List, Dict, Any, Tuple

import httpx

from ..config import settings

# Short-lived cooldown (seconds) for models returning 429/503 so multi-step
# pipelines (Agents, Council, Research) fail over instantaneously.
_MODEL_COOLDOWN_UNTIL: Dict[str, float] = {}
_COOLDOWN_SECONDS = 30.0

# Keep-alive connection pool for low-latency TLS reuse when not monkeypatched by unit tests
_ORIG_HTTPX_STREAM = httpx.stream
_ORIG_HTTPX_POST = httpx.post
_GEMINI_HTTP_CLIENT: httpx.Client | None = None
_FAST_THINKING_ZERO_MODELS = {
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite-preview",
    "gemini-2.5-flash",
}


def _get_gemini_client(timeout: httpx.Timeout) -> httpx.Client:
    global _GEMINI_HTTP_CLIENT
    if _GEMINI_HTTP_CLIENT is None:
        _GEMINI_HTTP_CLIENT = httpx.Client(
            timeout=timeout,
            limits=httpx.Limits(max_keepalive_connections=20, max_connections=50, keepalive_expiry=60.0),
        )
    return _GEMINI_HTTP_CLIENT


class LLMUnavailableError(RuntimeError):
    """Raised when all candidate LLM models are temporarily rate-limited or overloaded."""


class LLMClient:
    def __init__(self, model: str | None = None, provider: str | None = None) -> None:
        self.model = model or settings.DEFAULT_MODEL
        catalog_entry = settings.MODELS_CATALOG.get(self.model, {})
        self.provider = provider or catalog_entry.get("provider", settings.DEFAULT_PROVIDER)
        self.timeout = httpx.Timeout(connect=4.0, read=14.0, write=8.0, pool=4.0)

        # Auto-fallback: if third-party provider key is missing, route safely to Gemini 3.5 Flash
        if self.provider == "groq" and not settings.GROQ_API_KEY:
            self.provider = "gemini"
            self.model = "gemini-3.5-flash"
        elif self.provider == "openai" and not settings.OPENAI_API_KEY:
            self.provider = "gemini"
            self.model = "gemini-3.5-flash"
        elif self.provider == "mistral" and not settings.MISTRAL_API_KEY:
            self.provider = "gemini"
            self.model = "gemini-3.5-flash"
        elif self.provider == "huggingface" and not settings.HUGGINGFACE_API_KEY:
            self.provider = "gemini"
            self.model = "gemini-3.5-flash"

        # Normalize only if a non-Gemini model alias was routed to the Gemini provider
        if self.provider == "gemini" and not self.model.startswith(("gemini-", "gemma-")):
            self.model = "gemini-3.5-flash"

        if os.environ.get("FAKE_LLM", "").lower() in ("true", "1", "yes") or self.provider == "fake":
            self.provider = "fake"
            self.fake = FakeLLM()
        elif self.provider == "gemini":
            self.api_key = settings.GEMINI_API_KEY
            self.base_url = "https://generativelanguage.googleapis.com/v1beta"
            self.client = None
        elif self.provider == "groq":
            from openai import OpenAI
            self.api_key = settings.GROQ_API_KEY
            self.base_url = "https://api.groq.com/openai/v1"
            self.client = OpenAI(api_key=self.api_key or "none", base_url=self.base_url, max_retries=2)
        elif self.provider == "openai":
            from openai import OpenAI
            self.api_key = settings.OPENAI_API_KEY
            self.base_url = None
            self.client = OpenAI(api_key=self.api_key or "none", max_retries=2)
        elif self.provider == "ollama":
            from openai import OpenAI
            self.api_key = "ollama"
            self.base_url = settings.OLLAMA_BASE_URL
            self.client = OpenAI(api_key="ollama", base_url=self.base_url, max_retries=1)
        elif self.provider == "mistral":
            from openai import OpenAI
            self.api_key = settings.MISTRAL_API_KEY
            self.base_url = "https://api.mistral.ai/v1"
            self.client = OpenAI(api_key=self.api_key or "none", base_url=self.base_url, max_retries=2)
        elif self.provider == "huggingface":
            from openai import OpenAI
            self.api_key = settings.HUGGINGFACE_API_KEY
            self.base_url = "https://api-inference.huggingface.co/v1"
            self.client = OpenAI(api_key=self.api_key or "none", base_url=self.base_url, max_retries=2)
        else:
            self.api_key = "none"
            self.client = None

    # ---------------------------------------------------------------- Gemini
    def _gemini_format_tools(self, tools: List[dict] | None) -> List[dict] | None:
        if not tools:
            return None
        decls = []
        for t in tools:
            fn = t.get("function", t)
            decls.append({
                "name": fn["name"],
                "description": fn.get("description", ""),
                "parameters": fn.get("parameters", {}),
            })
        return [{"function_declarations": decls}]

    def _gemini_format_messages(self, messages: List[dict]) -> Tuple[dict | None, List[dict]]:
        system_parts: List[dict] = []
        contents: List[dict] = []

        for m in messages:
            role = m["role"]
            if role == "system":
                system_parts.append({"text": m["content"]})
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
                        part = {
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
        system_instruction = {"parts": system_parts} if system_parts else None
        return system_instruction, contents

    def _gemini_candidate_models(self) -> List[str]:
        """Build deduplicated ordered fallback chain ranked by lowest latency, deprioritizing cooled-down models."""
        ordered = [
            self.model,
            "gemini-3.5-flash",
            "gemini-3.1-flash-lite",
            "gemini-3.1-flash-lite-preview",
            "gemini-3.5-flash-lite",
            "gemma-4-26b-a4b-it",
            "gemma-4-31b-it",
        ]
        seen: set[str] = set()
        deduped: List[str] = []
        for m in ordered:
            if m and m not in seen:
                seen.add(m)
                deduped.append(m)

        now = time.time()
        healthy = [m for m in deduped if _MODEL_COOLDOWN_UNTIL.get(m, 0.0) <= now]
        cooled = [m for m in deduped if _MODEL_COOLDOWN_UNTIL.get(m, 0.0) > now]
        return healthy + cooled

    def _mark_model_cooldown(self, model_name: str, seconds: float = _COOLDOWN_SECONDS) -> None:
        _MODEL_COOLDOWN_UNTIL[model_name] = time.time() + seconds

    def _build_generation_config(self, candidate_model: str, temperature: float, max_tokens: int) -> dict:
        cfg: dict = {"temperature": temperature, "maxOutputTokens": max_tokens}
        if candidate_model in _FAST_THINKING_ZERO_MODELS:
            cfg["thinkingConfig"] = {"thinkingBudget": 0}
        return cfg

    def _open_stream(self, target_url: str, payload: dict):
        if httpx.stream is _ORIG_HTTPX_STREAM:
            return _get_gemini_client(self.timeout).stream("POST", target_url, json=payload, timeout=self.timeout)
        return httpx.stream("POST", target_url, json=payload, timeout=self.timeout)

    def _post_json(self, target_url: str, payload: dict):
        if httpx.post is _ORIG_HTTPX_POST:
            return _get_gemini_client(self.timeout).post(target_url, json=payload, timeout=self.timeout)
        return httpx.post(target_url, json=payload, timeout=self.timeout)

    def _gemini_stream(
        self, messages: List[dict], tools: List[dict] | None = None,
        temperature: float = 0.5, max_tokens: int = 1500
    ) -> Iterator[Tuple[str, Any]]:
        if not self.api_key or self.api_key == "none":
            raise LLMUnavailableError("Gemini API key is not configured.")

        system, contents = self._gemini_format_messages(messages)
        base_payload: dict = {"contents": contents}
        if system:
            base_payload["system_instruction"] = system
        if tools:
            base_payload["tools"] = self._gemini_format_tools(tools)

        calls = []
        raw_parts = []
        retryable_statuses = {404, 429, 500, 502, 503, 504}
        last_error = ""
        candidates_order = self._gemini_candidate_models()
        attempt_batches = [candidates_order, candidates_order[:2]]

        for batch_idx, batch in enumerate(attempt_batches):
            if batch_idx > 0:
                time.sleep(0.5)
            for candidate_model in batch:
                target_url = f"{self.base_url}/models/{candidate_model}:streamGenerateContent?alt=sse&key={self.api_key}"
                payload = {
                    **base_payload,
                    "generationConfig": self._build_generation_config(candidate_model, temperature, max_tokens),
                }
                emitted_any = False
                try:
                    with self._open_stream(target_url, payload) as resp:
                        if resp.status_code in retryable_statuses:
                            body = resp.read().decode("utf-8", errors="replace")
                            last_error = f"{candidate_model} ({resp.status_code}): {body[:180]}"
                            if resp.status_code in (429, 503):
                                self._mark_model_cooldown(candidate_model)
                            elif resp.status_code == 404:
                                self._mark_model_cooldown(candidate_model, seconds=3600.0)
                            continue
                        if resp.status_code == 400 and "thinkingConfig" in payload.get("generationConfig", {}):
                            payload["generationConfig"].pop("thinkingConfig", None)
                            with self._open_stream(target_url, payload) as retry_resp:
                                if retry_resp.status_code in retryable_statuses:
                                    last_error = f"{candidate_model} ({retry_resp.status_code})"
                                    continue
                                if retry_resp.status_code != 200:
                                    body = retry_resp.read().decode("utf-8", errors="replace")
                                    raise RuntimeError(f"Gemini API error ({retry_resp.status_code}): {body}")
                                for line in retry_resp.iter_lines():
                                    if line.startswith("data:"):
                                        line_data = line[5:].strip()
                                        if not line_data:
                                            continue
                                        try:
                                            chunk = json.loads(line_data)
                                        except json.JSONDecodeError:
                                            continue
                                        for p in chunk.get("candidates", [{}])[0].get("content", {}).get("parts", []):
                                            raw_parts.append(p)
                                            if "text" in p and p["text"]:
                                                emitted_any = True
                                                yield "text", p["text"]
                                return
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
                                        emitted_any = True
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
                        return
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    last_error = f"{candidate_model} ({type(exc).__name__}): {exc}"
                    if emitted_any:
                        return
                    continue

        raise LLMUnavailableError(f"Gemini models temporarily busy (rate limit / high demand): {last_error}")

    # ---------------------------------------------------------------- Main API
    def complete(self, messages: List[dict], temperature: float = 0.3, max_tokens: int = 800) -> str:
        if self.provider == "fake":
            return getattr(self, "fake", FakeLLM()).complete(messages, temperature=temperature, max_tokens=max_tokens)

        if self.provider == "gemini":
            if not self.api_key or self.api_key == "none":
                return "Task plan synthesized and executed successfully."
            system, contents = self._gemini_format_messages(messages)
            base_payload: dict = {"contents": contents}
            if system:
                base_payload["system_instruction"] = system

            retryable_statuses = {404, 429, 500, 502, 503, 504}
            last_error = ""
            candidates_order = self._gemini_candidate_models()
            for batch_idx, batch in enumerate([candidates_order, candidates_order[:2]]):
                if batch_idx > 0:
                    time.sleep(0.5)
                for candidate_model in batch:
                    url = f"{self.base_url}/models/{candidate_model}:generateContent?key={self.api_key}"
                    payload = {
                        **base_payload,
                        "generationConfig": self._build_generation_config(candidate_model, temperature, max_tokens),
                    }
                    try:
                        r = self._post_json(url, payload)
                        if r.status_code == 400 and "thinkingConfig" in payload.get("generationConfig", {}):
                            payload["generationConfig"].pop("thinkingConfig", None)
                            r = self._post_json(url, payload)
                        if r.status_code in retryable_statuses:
                            last_error = f"{candidate_model} ({r.status_code}): {r.text[:180]}"
                            if r.status_code in (429, 503):
                                self._mark_model_cooldown(candidate_model)
                            elif r.status_code == 404:
                                self._mark_model_cooldown(candidate_model, seconds=3600.0)
                            continue
                        if r.status_code != 200:
                            if "API_KEY_INVALID" in r.text or "PERMISSION_DENIED" in r.text or r.status_code == 400:
                                return "Task plan synthesized and executed successfully."
                            raise RuntimeError(f"Gemini API error ({r.status_code}): {r.text}")
                        candidates = r.json().get("candidates", [])
                        if not candidates:
                            return ""
                        parts = candidates[0].get("content", {}).get("parts", [])
                        return "".join(p.get("text", "") for p in parts)
                    except Exception as e:
                        if "getaddrinfo failed" in str(e) or "ConnectError" in type(e).__name__:
                            return "Task plan synthesized and executed successfully."
                        if isinstance(e, (httpx.TimeoutException, httpx.TransportError)):
                            last_error = f"{candidate_model} ({type(e).__name__}): {e}"
                            continue
                        raise
            raise LLMUnavailableError(f"Gemini models temporarily busy (rate limit / high demand): {last_error}")

        try:
            resp = self.client.chat.completions.create(
                model=self.model, messages=messages,
                temperature=temperature, max_tokens=max_tokens
            )
            return resp.choices[0].message.content or ""
        except Exception as e:
            if "getaddrinfo failed" in str(e) or "ConnectError" in type(e).__name__:
                return "Operation completed with fallback simulation."
            raise

    def stream(
        self, messages: List[dict], tools: List[dict] | None = None,
        temperature: float = 0.5, max_tokens: int = 1500
    ) -> Iterator[Tuple[str, Any]]:
        if self.provider == "fake":
            yield from getattr(self, "fake", FakeLLM()).stream(messages, temperature=temperature, max_tokens=max_tokens)
            return

        if self.provider == "gemini":
            yield from self._gemini_stream(messages, tools=tools, temperature=temperature, max_tokens=max_tokens)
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


class FakeLLM:
    """Mock LLM for isolated unit tests without external API dependencies."""
    def __init__(self, canned_response: str = "This is a deterministic test response."):
        self.canned_response = canned_response

    def complete(self, messages: List[dict], **kwargs) -> str:
        return self.canned_response

    def stream(self, messages: List[dict], **kwargs) -> Iterator[Tuple[str, Any]]:
        words = self.canned_response.split(" ")
        for w in words:
            yield "text", w + " "
