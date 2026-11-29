"""Tools (function calling) the LLM can use."""

from __future__ import annotations

import ast
import html
import ipaddress
import json
import math
import operator
import re
import socket
from dataclasses import dataclass
from datetime import datetime
from typing import Callable
from urllib.parse import urlparse
from zoneinfo import ZoneInfo

from .config import APP_TIMEZONE

MAX_RESULT_CHARS = 6000


@dataclass
class Tool:
    name: str
    description: str
    parameters: dict
    fn: Callable[..., str]

    def spec(self) -> dict:
        return {"type": "function",
                "function": {"name": self.name, "description": self.description,
                             "parameters": self.parameters}}


class ToolRegistry:
    def __init__(self) -> None:
        self._tools: dict[str, Tool] = {}

    def register(self, tool: Tool) -> None:
        self._tools[tool.name] = tool

    def names(self) -> list[str]:
        return list(self._tools)

    def specs(self) -> list[dict]:
        return [t.spec() for t in self._tools.values()]

    def run(self, name: str, arguments: str | dict) -> str:
        tool = self._tools.get(name)
        if not tool:
            return f"Error: unknown tool '{name}'."
        try:
            args = json.loads(arguments) if isinstance(arguments, str) and arguments.strip() else (arguments or {})
            if not isinstance(args, dict):
                return "Error: tool arguments must be a JSON object."
            result = tool.fn(**args)
        except TypeError as e:
            return f"Error: bad arguments for {name}: {e}"
        except Exception as e:  # tools must never crash the chat
            return f"Error running {name}: {e}"
        result = str(result)
        return result if len(result) <= MAX_RESULT_CHARS else result[:MAX_RESULT_CHARS] + "\n…(truncated)"


# ---------------------------------------------------------------- calculator
_BIN = {ast.Add: operator.add, ast.Sub: operator.sub, ast.Mult: operator.mul,
        ast.Div: operator.truediv, ast.FloorDiv: operator.floordiv, ast.Mod: operator.mod,
        ast.Pow: operator.pow}
_UNARY = {ast.UAdd: operator.pos, ast.USub: operator.neg}
_FUNCS = {name: getattr(math, name) for name in
          ("sqrt", "sin", "cos", "tan", "asin", "acos", "atan", "log", "log10", "log2",
           "exp", "floor", "ceil", "factorial", "radians", "degrees", "hypot")}
_FUNCS.update({"abs": abs, "round": round, "min": min, "max": max})
_CONSTS = {"pi": math.pi, "e": math.e, "tau": math.tau}


def _eval(node: ast.AST):
    if isinstance(node, ast.Expression):
        return _eval(node.body)
    if isinstance(node, ast.Constant) and isinstance(node.value, (int, float)):
        return node.value
    if isinstance(node, ast.BinOp) and type(node.op) in _BIN:
        left, right = _eval(node.left), _eval(node.right)
        if isinstance(node.op, ast.Pow) and abs(right) > 1000:
            raise ValueError("exponent too large")
        return _BIN[type(node.op)](left, right)
    if isinstance(node, ast.UnaryOp) and type(node.op) in _UNARY:
        return _UNARY[type(node.op)](_eval(node.operand))
    if isinstance(node, ast.Name) and node.id in _CONSTS:
        return _CONSTS[node.id]
    if (isinstance(node, ast.Call) and isinstance(node.func, ast.Name)
            and node.func.id in _FUNCS and not node.keywords):
        args = [_eval(a) for a in node.args]
        if node.func.id == "factorial" and args and args[0] > 1000:
            raise ValueError("factorial argument too large")
        return _FUNCS[node.func.id](*args)
    raise ValueError(f"unsupported expression element: {ast.dump(node)[:60]}")


def calculator(expression: str) -> str:
    expr = expression.replace("^", "**").replace("×", "*").replace("÷", "/").replace(",", "")
    if len(expr) > 300:
        return "Error: expression too long."
    value = _eval(ast.parse(expr, mode="eval"))
    if isinstance(value, float) and value.is_integer() and abs(value) < 1e15:
        value = int(value)
    return f"{expression} = {value}"


def python_repl(code: str) -> str:
    """Execute Python code in an isolated environment and return stdout or last expression value."""
    import io
    import sys
    import math
    import statistics
    import datetime
    import json
    import re
    import collections

    cleaned = code.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```[a-zA-Z]*\n?", "", cleaned)
        cleaned = re.sub(r"\n?```$", "", cleaned)

    safe_builtins = {
        "abs": abs, "all": all, "any": any, "bin": bin, "bool": bool, "chr": chr,
        "dict": dict, "dir": dir, "divmod": divmod, "enumerate": enumerate,
        "filter": filter, "float": float, "format": format, "frozenset": frozenset,
        "hex": hex, "int": int, "isinstance": isinstance, "issubclass": issubclass,
        "iter": iter, "len": len, "list": list, "map": map, "max": max, "min": min,
        "next": next, "oct": oct, "ord": ord, "pow": pow, "print": print,
        "range": range, "reversed": reversed, "round": round, "set": set,
        "sorted": sorted, "str": str, "sum": sum, "tuple": tuple, "zip": zip,
        "None": None, "True": True, "False": False, "Exception": Exception,
        "ValueError": ValueError, "TypeError": TypeError,
    }

    env = {
        "__builtins__": safe_builtins,
        "math": math,
        "statistics": statistics,
        "datetime": datetime,
        "json": json,
        "re": re,
        "collections": collections,
    }

    stdout = io.StringIO()
    old_stdout = sys.stdout
    sys.stdout = stdout
    try:
        try:
            tree = ast.parse(cleaned, mode="eval")
            res = eval(compile(tree, "<repl>", "eval"), env)
            output = stdout.getvalue().strip()
            if output and res is not None:
                return f"{output}\n=> {res}"
            elif res is not None:
                return f"=> {res}"
            return output or "Executed successfully (no output)."
        except SyntaxError:
            tree = ast.parse(cleaned, mode="exec")
            exec(compile(tree, "<repl>", "exec"), env)
            output = stdout.getvalue().strip()
            return output or "Executed successfully (no output)."
    except Exception as e:
        return f"Error executing code: {type(e).__name__}: {e}"
    finally:
        sys.stdout = old_stdout


# ---------------------------------------------------------------- date/time
def current_datetime(timezone: str = "") -> str:
    tz = timezone or APP_TIMEZONE
    try:
        now = datetime.now(ZoneInfo(tz))
    except Exception:
        tz, now = "UTC", datetime.now(ZoneInfo("UTC"))
    return now.strftime(f"%A, %d %B %Y, %I:%M %p ({tz}, UTC%z)")


# ---------------------------------------------------------------- web
def _load_ddgs():
    try:
        from ddgs import DDGS  # current package name
        return DDGS
    except ImportError:
        try:
            from duckduckgo_search import DDGS  # older package name
            return DDGS
        except ImportError:
            return None


def web_search(query: str, max_results: int = 5) -> str:
    DDGS = _load_ddgs()
    if DDGS is None:
        return "Error: web search unavailable (pip install ddgs)."
    max_results = max(1, min(int(max_results), 8))
    results = list(DDGS().text(query, max_results=max_results))
    if not results:
        return "No results found."
    lines = []
    for i, r in enumerate(results, 1):
        lines.append(f"{i}. {r.get('title', '')}\n   {r.get('href') or r.get('url', '')}\n   {r.get('body', '')}")
    return "\n".join(lines)


def _is_public_host(host: str) -> bool:
    try:
        for info in socket.getaddrinfo(host, None):
            ip = ipaddress.ip_address(info[4][0])
            if ip.is_private or ip.is_loopback or ip.is_link_local or ip.is_reserved:
                return False
        return True
    except socket.gaierror:
        return False


def fetch_url(url: str) -> str:
    import httpx
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.hostname:
        return "Error: only http(s) URLs are allowed."
    if not _is_public_host(parsed.hostname):
        return "Error: that address is not a public website."
    resp = httpx.get(url, timeout=15, follow_redirects=True,
                     headers={"User-Agent": "Mozilla/5.0 (GenAI-Assistant)"})
    resp.raise_for_status()
    ctype = resp.headers.get("content-type", "")
    if "html" not in ctype and "text" not in ctype and "json" not in ctype:
        return f"Error: unsupported content type '{ctype}'."
    text = resp.text
    if "html" in ctype:
        text = re.sub(r"(?is)<(script|style|noscript|svg|head).*?</\1>", " ", text)
        text = re.sub(r"(?s)<[^>]+>", " ", text)
        text = html.unescape(text)
    text = re.sub(r"\s+", " ", text).strip()
    return f"Content of {url}:\n{text[:MAX_RESULT_CHARS]}"


# ---------------------------------------------------------------- registry
def build_registry(index=None, enable_web: bool = True) -> ToolRegistry:
    reg = ToolRegistry()
    reg.register(Tool(
        "calculator",
        "Evaluate a math expression exactly. Supports + - * / // % ** and sqrt, log, sin, "
        "cos, tan, exp, factorial, round, abs, min, max, pi, e.",
        {"type": "object", "properties": {"expression": {"type": "string",
         "description": "e.g. '(2500*1.08**5) - 2500' or 'sqrt(2)*pi'"}},
         "required": ["expression"]},
        calculator))
    reg.register(Tool(
        "python_repl",
        "Execute Python code for complex calculations, statistical analysis, string manipulation, "
        "data formatting, or algorithms. Standard builtins and math, statistics, datetime, json, re, collections are available.",
        {"type": "object", "properties": {"code": {"type": "string",
         "description": "Python code or expression to run."}},
         "required": ["code"]},
        python_repl))
    reg.register(Tool(
        "current_datetime",
        "Get the current date and time. Optionally pass an IANA timezone like 'Asia/Kolkata'.",
        {"type": "object", "properties": {"timezone": {"type": "string"}}, "required": []},
        current_datetime))
    if enable_web and _load_ddgs() is not None:
        reg.register(Tool(
            "web_search",
            "Search the web for recent or external information. Returns titles, URLs and snippets.",
            {"type": "object", "properties": {
                "query": {"type": "string"},
                "max_results": {"type": "integer", "description": "1-8, default 5"}},
             "required": ["query"]},
            web_search))
    if enable_web:
        reg.register(Tool(
            "fetch_url",
            "Download a public web page and return its readable text (for reading a specific link).",
            {"type": "object", "properties": {"url": {"type": "string"}}, "required": ["url"]},
            fetch_url))
    if index is not None and len(index):
        def search_documents(query: str, k: int = 4) -> str:
            hits = index.search(query, k=max(1, min(int(k), 8)))
            if not hits:
                return "No matching passages in the uploaded documents."
            return "\n\n".join(
                f"[{h['doc']}{', p.' + str(h['page']) if h['page'] else ''}] {h['text']}" for h in hits)
        reg.register(Tool(
            "search_documents",
            "Search the user's uploaded documents for passages relevant to a query.",
            {"type": "object", "properties": {
                "query": {"type": "string"}, "k": {"type": "integer"}}, "required": ["query"]},
            search_documents))
    return reg
