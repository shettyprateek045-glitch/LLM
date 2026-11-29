import React, { useState } from "react";
import { Search, FileText, CheckCircle2, Download, Sparkles, Layers } from "lucide-react";
import { apiFetch } from "../lib/api";

export const ResearchPage: React.FC = () => {
  const [topic, setTopic] = useState("");
  const [subQuestions, setSubQuestions] = useState<string[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [generating, setGenerating] = useState(false);

  const handleCreatePlan = async () => {
    if (!topic.trim()) return;
    setPlanning(true);
    setReport(null);
    try {
      const data = await apiFetch("/research/plan", {
        method: "POST",
        body: JSON.stringify({ query: topic }),
      });
      setSubQuestions(data.sub_questions || []);
    } catch (e) {
      console.error(e);
    } finally {
      setPlanning(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!topic || subQuestions.length === 0) return;
    setGenerating(true);
    try {
      const data = await apiFetch("/research/generate-report", {
        method: "POST",
        body: JSON.stringify({
          query: topic,
          sub_questions: subQuestions,
          use_documents: true,
        }),
      });
      setReport(data.report_markdown);
    } catch (e) {
      console.error(e);
    } finally {
      setGenerating(false);
    }
  };

  const handleDownload = () => {
    if (!report) return;
    const blob = new Blob([report], { type: "text/markdown" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Research_Report_${topic.slice(0, 30).replace(/\s+/g, "_")}.md`;
    a.click();
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto w-full space-y-6">
      {/* Research Setup Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-9 h-9 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-emerald-400 flex items-center justify-center font-bold">
            <Search size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Deep Research Assistant</h2>
            <p className="text-xs text-slate-400">
              Formulate structured inquiry, edit sub-questions, and synthesize grounded research reports with citations.
            </p>
          </div>
        </div>

        <div className="flex gap-3 mt-4">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Enter research topic (e.g. 'State of Quantum Computing Algorithms in Post-Quantum Cryptography')..."
            className="flex-1 bg-navy-800 border border-slate-700/80 rounded-xl px-4 py-2.5 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
          />
          <button
            onClick={handleCreatePlan}
            disabled={planning || !topic.trim()}
            className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-emerald-600/30 flex items-center gap-2 transition-all shrink-0"
          >
            <Sparkles size={14} /> {planning ? "Formulating Plan..." : "1. Create Sub-Questions"}
          </button>
        </div>
      </div>

      {/* Sub-questions Review & Edit */}
      {subQuestions.length > 0 && !report && (
        <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-white flex items-center gap-2">
              <CheckCircle2 size={16} className="text-emerald-400" /> Research Sub-Questions
            </h3>
            <button
              onClick={handleGenerateReport}
              disabled={generating}
              className="px-4 py-2 bg-brand-blue hover:bg-blue-600 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-brand-blue/30 transition-all flex items-center gap-2"
            >
              <FileText size={14} /> {generating ? "Synthesizing Report..." : "2. Generate Comprehensive Report"}
            </button>
          </div>

          <div className="space-y-2">
            {subQuestions.map((q, idx) => (
              <input
                key={idx}
                type="text"
                value={q}
                onChange={(e) => {
                  const updated = [...subQuestions];
                  updated[idx] = e.target.value;
                  setSubQuestions(updated);
                }}
                className="w-full bg-navy-950 border border-slate-800 rounded-xl px-3.5 py-2 text-xs text-slate-200 focus:outline-none focus:border-brand-blue"
              />
            ))}
          </div>
        </div>
      )}

      {/* Report Canvas */}
      {report && (
        <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <FileText size={18} className="text-brand-cyan" /> Research Report Deliverable
            </h3>
            <button
              onClick={handleDownload}
              className="px-3.5 py-1.5 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all shadow-sm"
            >
              <Download size={13} /> Export (.md)
            </button>
          </div>

          <div className="prose prose-invert max-w-none text-sm text-slate-200 leading-relaxed font-mono whitespace-pre-wrap bg-navy-950 p-6 rounded-xl border border-slate-800/80">
            {report}
          </div>
        </div>
      )}
    </div>
  );
};
