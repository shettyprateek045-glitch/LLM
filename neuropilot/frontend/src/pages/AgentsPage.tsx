import React, { useState } from "react";
import { Bot, Play, CheckCircle2, Clock, Terminal, ShieldCheck, ArrowRight, Layers } from "lucide-react";
import { getApiBase, getToken } from "../lib/api";
import { isLocalToken, localStreamChat } from "../lib/localFallback";

export const AgentsPage: React.FC = () => {
  const [task, setTask] = useState("");
  const [running, setRunning] = useState(false);
  const [events, setEvents] = useState<any[]>([]);
  const [finalAnswer, setFinalAnswer] = useState<string | null>(null);
  const [error, setError] = useState("");

  const runLocalAgentsFallback = async () => {
    setEvents([{ agent: "Planner", action: "Decomposing goal & delegating sub-tasks..." }]);
    let collected = "";
    await localStreamChat(
      {
        message: `Act as a multi-agent team (Planner, Researcher, Synthesizer) to solve:\n\n${task}`,
        session_id: null,
      },
      (ev) => {
        if (ev.type === "token" && ev.token) {
          collected += ev.token;
        } else if (ev.type === "done") {
          setEvents((prev) => [
            ...prev,
            { agent: "Researcher", action: "Gathered key technical signals and workspace context." },
            { agent: "Synthesizer", action: "Compiled final structured deliverable." },
          ]);
          setFinalAnswer(collected || ev.content || "Completed.");
        }
      }
    );
  };

  const handleRunAgents = async () => {
    if (!task.trim()) return;

    setRunning(true);
    setEvents([]);
    setFinalAnswer(null);
    setError("");

    const token = getToken();
    const base = getApiBase();

    try {
      if (isLocalToken(token)) {
        await runLocalAgentsFallback();
        return;
      }

      const response = await fetch(`${base}/agents/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ task }),
      });
      const contentType = (response.headers.get("content-type") || "").toLowerCase();

      if (response.status === 405 || contentType.includes("text/html") || (response.status === 404 && !contentType.includes("application/json"))) {
        await runLocalAgentsFallback();
        return;
      }

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(errText || `Request failed (${response.status})`);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        throw new Error("Streaming response unavailable.");
      }

      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (line.trim().startsWith("data:")) {
            try {
              const data = JSON.parse(line.trim().slice(5));
              if (data.type === "error") {
                setError(data.error || "Multi-agent execution failed.");
              } else {
                setEvents((prev) => [...prev, data]);
                if (data.type === "final") {
                  setFinalAnswer(data.final_answer);
                }
              }
            } catch (e) {
              console.error(e);
            }
          }
        }
      }
    } catch (err: any) {
      if (base.startsWith("/") && (err instanceof TypeError || String(err?.message || "").toLowerCase().includes("failed to fetch"))) {
        try {
          await runLocalAgentsFallback();
          return;
        } catch (fallbackErr: any) {
          setError(fallbackErr.message || "Failed to orchestrate agents.");
          return;
        }
      }
      setError(err.message || "Failed to orchestrate agents.");
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-6xl mx-auto w-full space-y-6">
      {/* Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/40 text-purple-400 flex items-center justify-center font-bold">
            <Bot size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Multi-Agent Workspace (LangGraph State Graph)</h2>
            <p className="text-xs text-slate-400">
              Coordinated collaboration: Coordinator writes plan &rarr; Researcher gathers facts &rarr; Analyst compares options &rarr; Coder implements &rarr; Verifier audits evidence.
            </p>
          </div>
        </div>

        {/* Input Formulation */}
        <div className="mt-4 flex gap-3">
          <input
            type="text"
            value={task}
            onChange={(e) => setTask(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && !running && handleRunAgents()}
            placeholder="Assign an objective (e.g. 'Design a scalable resilient notification microservice architecture')..."
            className="flex-1 bg-navy-800 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
          />
          <button
            onClick={handleRunAgents}
            disabled={running || !task.trim()}
            className="px-5 py-2.5 bg-brand-violet hover:bg-purple-600 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-brand-violet/30 flex items-center gap-2 transition-all shrink-0"
          >
            <Play size={14} /> {running ? "Orchestrating Agents..." : "Run Agents"}
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs">
            ⚠️ {error}
          </div>
        )}
      </div>

      {/* Execution Timeline */}
      {events.length > 0 && (
        <div className="space-y-4">
          <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider flex items-center gap-2">
            <Layers size={16} className="text-brand-cyan" /> Multi-Agent Execution Pipeline
          </h3>

          <div className="space-y-3">
            {events.map((ev, idx) => (
              <div
                key={idx}
                className="p-4 rounded-xl bg-navy-900 border border-slate-800 shadow-sm transition-all"
              >
                {ev.type === "agent_start" && (
                  <div className="flex items-center gap-2 text-xs font-medium text-brand-cyan">
                    <Clock size={14} className="animate-spin" />
                    <span>[{ev.agent}] {ev.status}</span>
                  </div>
                )}

                {ev.type === "plan" && (
                  <div className="space-y-2">
                    <div className="text-xs font-semibold text-purple-400 flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> Coordinator Execution Plan:
                    </div>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                      {ev.plan.map((p: any) => (
                        <div key={p.id} className="p-2.5 bg-navy-950 rounded-lg border border-slate-800 text-xs">
                          <span className="font-bold text-brand-cyan uppercase text-[10px]">Step {p.id}: {p.assigned_to}</span>
                          <p className="text-slate-300 mt-1 text-[11px]">{p.instruction}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {ev.type === "agent_result" && (
                  <div className="space-y-1.5">
                    <div className="text-xs font-semibold text-emerald-400 flex items-center gap-1.5">
                      <CheckCircle2 size={14} /> [{ev.agent} Finished]: {ev.instruction}
                    </div>
                    <div className="p-3 bg-navy-950/80 rounded-lg border border-slate-800 text-xs text-slate-300 whitespace-pre-wrap font-mono max-h-48 overflow-y-auto">
                      {ev.output}
                    </div>
                  </div>
                )}

                {ev.type === "final" && (
                  <div className="space-y-3 pt-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-emerald-400">
                      <ShieldCheck size={18} /> Verified Final Output (Consolidated by Verifier Agent)
                    </div>
                    <div className="p-5 bg-navy-950 border border-emerald-500/30 rounded-xl text-sm text-slate-100 whitespace-pre-wrap leading-relaxed shadow-lg">
                      {ev.final_answer}
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
