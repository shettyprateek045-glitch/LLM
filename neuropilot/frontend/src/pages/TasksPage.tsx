import React, { useState, useEffect } from "react";
import { CheckSquare, Clock, CheckCircle2, XCircle, Play, AlertTriangle } from "lucide-react";
import { apiFetch } from "../lib/api";

export const TasksPage: React.FC = () => {
  const [templates, setTemplates] = useState<any[]>([]);
  const [tasks, setTasks] = useState<any[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [submittingId, setSubmittingId] = useState<string | null>(null);

  useEffect(() => {
    loadData();
  }, []);

  const loadData = async () => {
    try {
      setLoading(true);
      const [tList, qList] = await Promise.all([
        apiFetch("/tasks/templates"),
        apiFetch("/tasks/queue"),
      ]);
      setTemplates(tList || []);
      setTasks(qList || []);
    } catch (e: any) {
      setError(e.message || "Failed to load task queue.");
    } finally {
      setLoading(false);
    }
  };

  const handlePropose = async (tmpl: any) => {
    setError("");
    setSubmittingId(tmpl.template_name);
    try {
      await apiFetch("/tasks/propose", {
        method: "POST",
        body: JSON.stringify({
          title: tmpl.title,
          template_name: tmpl.template_name,
          parameters: tmpl.parameters,
        }),
      });
      loadData();
    } catch (e: any) {
      setError(e.message || "Failed to propose task.");
    } finally {
      setSubmittingId(null);
    }
  };

  const handleDecision = async (taskId: string, action: "approve" | "reject") => {
    setError("");
    setSubmittingId(taskId);
    try {
      await apiFetch(`/tasks/${taskId}/decision`, {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      loadData();
    } catch (e: any) {
      setError(e.message || "Failed to process task decision.");
    } finally {
      setSubmittingId(null);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto w-full space-y-8">
      {/* Task Automation Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-400 flex items-center justify-center font-bold">
            <CheckSquare size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Task Automation & Human Approval Queue</h2>
            <p className="text-xs text-slate-400">
              The AI proposes execution plans. Actions only run upon explicit user approval.
            </p>
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs flex items-center gap-2">
          <AlertTriangle size={14} className="shrink-0" /> {error}
        </div>
      )}

      {/* Available Task Templates */}
      <div>
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3">
          Available Task Templates
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {templates.map((t) => (
            <div
              key={t.template_name}
              className="p-5 rounded-xl bg-navy-900 border border-slate-800 flex flex-col justify-between"
            >
              <div>
                <h4 className="text-sm font-semibold text-white mb-1.5">{t.title}</h4>
                <p className="text-xs text-slate-400 leading-relaxed mb-4">{t.description}</p>
              </div>
              <button
                onClick={() => handlePropose(t)}
                className="w-full py-2 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-xs font-semibold text-brand-cyan rounded-lg transition-all"
              >
                + Propose Action Plan
              </button>
            </div>
          ))}
        </div>
      </div>

      {/* Tasks Queue & Approval List */}
      <div>
        <h3 className="text-sm font-semibold text-slate-300 uppercase tracking-wider mb-3">
          Active Queue & Execution History ({tasks.length})
        </h3>
        <div className="space-y-3">
          {tasks.map((task) => {
            const isPending = task.status === "pending_approval";
            const isCompleted = task.status === "completed";

            return (
              <div
                key={task.id}
                className="p-5 rounded-xl bg-navy-900 border border-slate-800 shadow-sm space-y-3"
              >
                <div className="flex items-center justify-between">
                  <div>
                    <h4 className="text-sm font-bold text-white">{task.title}</h4>
                    <p className="text-[11px] text-slate-400">Template: {task.template_name}</p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold capitalize ${
                      isPending
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : isCompleted
                        ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {task.status.replace("_", " ")}
                  </span>
                </div>

                {/* Proposed Plan */}
                {task.plan && task.plan.length > 0 && (
                  <div className="p-3 bg-navy-950 rounded-lg border border-slate-800 space-y-1.5">
                    <p className="text-[10px] uppercase font-bold text-slate-400">Proposed Steps:</p>
                    {task.plan.map((p: any, pIdx: number) => (
                      <p key={pIdx} className="text-xs text-slate-300 flex items-center gap-2">
                        <span className="w-4 h-4 rounded-full bg-slate-800 text-[10px] flex items-center justify-center font-bold text-slate-400">
                          {p.step || pIdx + 1}
                        </span>
                        {p.action}
                      </p>
                    ))}
                  </div>
                )}

                {/* Completed Output */}
                {task.result?.output_summary && (
                  <div className="p-3.5 bg-navy-950/80 rounded-lg border border-emerald-500/30 text-xs text-slate-200 font-mono whitespace-pre-wrap">
                    {task.result.output_summary}
                  </div>
                )}

                {/* Human Approval Decision Buttons */}
                {isPending && (
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      onClick={() => handleDecision(task.id, "approve")}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold shadow-md shadow-emerald-600/30 transition-all flex items-center gap-1.5"
                    >
                      <CheckCircle2 size={14} /> Approve & Execute
                    </button>
                    <button
                      onClick={() => handleDecision(task.id, "reject")}
                      className="px-4 py-2 bg-navy-800 hover:bg-rose-950/40 text-slate-300 hover:text-rose-400 border border-slate-700 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5"
                    >
                      <XCircle size={14} /> Reject
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};
