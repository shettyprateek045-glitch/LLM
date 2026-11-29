import json

import pytest

from core.tools import build_registry, calculator, current_datetime, fetch_url


@pytest.mark.parametrize("expr,expected", [
    ("2+3*4", "14"), ("2^10", "1024"), ("sqrt(16)", "4"), ("(1+0.09/12)**12", "1.0938"),
    ("factorial(5)", "120"), ("1,00,000 * 2", "200000"),
])
def test_calculator(expr, expected):
    assert expected in calculator(expr)


@pytest.mark.parametrize("expr", ["__import__('os').system('ls')", "open('x')", "9**9**9", "a+1"])
def test_calculator_blocks_unsafe(expr):
    reg = build_registry(enable_web=False)
    assert reg.run("calculator", json.dumps({"expression": expr})).startswith("Error")


def test_datetime_fallback_timezone():
    assert "UTC" in current_datetime("Not/AZone")
    assert "Asia/Kolkata" in current_datetime("Asia/Kolkata")


def test_registry_handles_bad_input():
    reg = build_registry(enable_web=False)
    assert reg.run("nope", "{}").startswith("Error")
    assert reg.run("calculator", "{not json").startswith("Error")
    assert reg.run("calculator", '{"wrong": 1}').startswith("Error")
    assert set(reg.names()) == {"calculator", "current_datetime", "python_repl"}


def test_python_repl():
    from core.tools import python_repl
    assert python_repl("2 + 2") == "=> 4"
    assert "=> 285" in python_repl("sum([x**2 for x in range(10)])")


def test_fetch_url_blocks_private_hosts():
    assert fetch_url("http://localhost:8501").startswith("Error")
    assert fetch_url("file:///etc/passwd").startswith("Error")
    assert fetch_url("http://192.168.1.1/").startswith("Error")
