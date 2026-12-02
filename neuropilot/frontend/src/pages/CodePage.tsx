import React, { useState } from "react";
import { Code2, Play, Bug, Sparkles, CheckCircle2, Copy, Check, Terminal } from "lucide-react";
import { apiFetch } from "../lib/api";

export const CodePage: React.FC = () => {
  const [language, setLanguage] = useState("python");
  const [code, setCode] = useState(
    "# NeuroPilot In-Browser Code Sandbox\ndef fibonacci(n):\n    a, b = 0, 1\n    result = []\n    for _ in range(n):\n        result.append(a)\n        a, b = b, a + b\n    return result\n\nprint('Fibonacci sequence:', fibonacci(10))"
  );
  const [prompt, setPrompt] = useState("");
  const [output, setOutput] = useState("");
  const [terminalOutput, setTerminalOutput] = useState("");
  const [loading, setLoading] = useState(false);
  const [runningCode, setRunningCode] = useState(false);

  const handleAction = async (action: string) => {
    setLoading(true);
    try {
      const data = await apiFetch("/code/process", {
        method: "POST",
        body: JSON.stringify({
          action,
          language,
          code,
          prompt,
        }),
      });
      setOutput(data.result_markdown);
    } catch (e: any) {
      setOutput(`Error: ${e.message}`);
    } finally {
      setLoading(false);
    }
  };

  // Real sandboxed Python execution via backend subprocess
  const handleRunCode = async () => {
    if (language !== "python") {
      setTerminalOutput(`Execution not available for ${language}. Sandboxed execution currently supports Python.`);
      return;
    }
    if (!code.trim()) return;
    setRunningCode(true);
    setTerminalOutput("Executing Python script in isolated sandbox...\n");

    try {
      const res = await apiFetch("/code/execute", {
        method: "POST",
        body: JSON.stringify({ language, code }),
      });
      const outParts: string[] = [];
      if (res.stdout) outParts.push(res.stdout.trimEnd());
      if (res.stderr) outParts.push(`[stderr]\n${res.stderr.trimEnd()}`);
      if (outParts.length === 0) outParts.push("(No output written to stdout)");
      outParts.push(`\nExecution finished in ${res.duration_seconds}s with exit code ${res.exit_code}.`);
      setTerminalOutput(outParts.join("\n"));
    } catch (err: any) {
      setTerminalOutput(`Execution Error: ${err.message || "Sandbox request failed"}`);
    } finally {
      setRunningCode(false);
    }
  };

  return (
    <div className="flex-1 flex overflow-hidden p-6 gap-6 max-w-7xl mx-auto w-full">
      {/* Code Editor Left Pane */}
      <div className="flex-1 bg-navy-900 border border-slate-800 rounded-2xl flex flex-col p-4 shadow-sm overflow-hidden">
        <div className="flex items-center justify-between pb-3 border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Code2 size={18} className="text-brand-cyan" />
            <span className="text-sm font-bold text-white">Source Editor</span>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={language}
              onChange={(e) => setLanguage(e.target.value)}
              className="bg-navy-800 border border-slate-700 text-xs text-slate-200 rounded-lg px-2.5 py-1 focus:outline-none"
            >
              <option value="python">Python</option>
              <option value="javascript">JavaScript</option>
              <option value="typescript">TypeScript</option>
              <option value="sql">SQL</option>
              <option value="cpp">C++</option>
            </select>

            <button
              onClick={handleRunCode}
              disabled={runningCode}
              className="px-3 py-1 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all shadow-sm"
              title="Run Code in Safe In-Browser Sandbox"
            >
              <Play size={12} /> {runningCode ? "Running..." : "Run"}
            </button>
          </div>
        </div>

        {/* Textarea Code Editor */}
        <textarea
          value={code}
          onChange={(e) => setCode(e.target.value)}
          spellCheck={false}
          className="flex-1 w-full bg-navy-950 font-mono text-xs text-slate-100 p-4 mt-3 rounded-xl border border-slate-800 focus:outline-none focus:border-brand-blue resize-none leading-relaxed"
        />

        {/* Browser Sandbox Terminal Output */}
        {terminalOutput && (
          <div className="mt-3 p-3 bg-navy-950 border border-slate-800 rounded-xl">
            <div className="flex items-center gap-1.5 text-[11px] font-semibold text-slate-400 mb-1">
              <Terminal size={12} className="text-brand-cyan" /> Terminal Sandbox
            </div>
            <pre className="text-[11px] text-emerald-400 font-mono whitespace-pre-wrap">{terminalOutput}</pre>
          </div>
        )}
      </div>

      {/* AI Assistant Right Pane */}
      <div className="w-96 bg-navy-900 border border-slate-800 rounded-2xl flex flex-col p-4 shadow-sm overflow-hidden">
        <h3 className="text-sm font-bold text-white mb-3 flex items-center gap-2">
          <Sparkles size={16} className="text-brand-violet" /> AI Code Actions
        </h3>

        <div className="space-y-3">
          <input
            type="text"
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Instruction (e.g. 'Add memory caching and unit tests')..."
            className="w-full bg-navy-800 border border-slate-700/80 rounded-xl px-3 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
          />

          <div className="grid grid-cols-2 gap-2">
            {[
              { label: "Generate", action: "generate" },
              { label: "Explain", action: "explain" },
              { label: "Debug", action: "debug" },
              { label: "Optimize", action: "optimize" },
              { label: "Write Tests", action: "test" },
            ].map((btn) => (
              <button
                key={btn.action}
                onClick={() => handleAction(btn.action)}
                disabled={loading}
                className="py-2 px-3 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-medium transition-all text-center"
              >
                {btn.label}
              </button>
            ))}
          </div>
        </div>

        {/* AI Result Output */}
        <div className="flex-1 mt-4 overflow-y-auto bg-navy-950 p-4 rounded-xl border border-slate-800 text-xs text-slate-200 font-mono whitespace-pre-wrap">
          {loading ? (
            <div className="text-slate-500 flex items-center gap-2">
              <Sparkles size={14} className="animate-spin text-brand-cyan" /> Processing code action...
            </div>
          ) : (
            output || "AI recommendations, explanations, and test cases will render here."
          )}
        </div>
      </div>
    </div>
  );
};
