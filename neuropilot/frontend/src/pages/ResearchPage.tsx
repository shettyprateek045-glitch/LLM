import React, { useState } from "react";
import { Search, FileText, CheckCircle2, Download, Sparkles, Layers, Database, Copy, Check, Film, UserCheck, Receipt, Calendar } from "lucide-react";
import { apiFetch } from "../lib/api";

export const ResearchPage: React.FC = () => {
  const [activeTab, setActiveTab] = useState<"research" | "extractor">("research");

  // Research Report State
  const [topic, setTopic] = useState("");
  const [subQuestions, setSubQuestions] = useState<string[]>([]);
  const [report, setReport] = useState<string | null>(null);
  const [planning, setPlanning] = useState(false);
  const [generating, setGenerating] = useState(false);

  // Schema Extractor State (CineSage & Enterprise Schemas)
  const [schemaType, setSchemaType] = useState("movie");
  const [extractorText, setExtractorText] = useState("");
  const [extracting, setExtracting] = useState(false);
  const [extractedResult, setExtractedResult] = useState<any | null>(null);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");

  const sampleTexts: Record<string, string> = {
    movie: "Inception is a 2010 science fiction action film written and directed by Christopher Nolan. Produced by Emma Thomas and starring Leonardo DiCaprio, Joseph Gordon-Levitt, and Elliot Page, the film grossed over $839 million worldwide and holds an 8.8 rating on IMDb. It explores subconscious dream infiltration, architecture, corporate espionage, and psychological grief.",
    resume: "Priya Sharma is a Senior Full-Stack Engineer with 6.5 years of experience building distributed systems and high-throughput Python backends. Email: priya.sharma@techcorp.io, Phone: +91 98765 43210. Education: B.Tech in Computer Science from IIT Delhi (2018). Skills: Python, FastAPI, React, Docker, Kubernetes, PostgreSQL. Previously worked as Lead Developer at CloudScale Solutions driving 40% latency reductions.",
    invoice: "TAX INVOICE #INV-2026-8941\nDate: 15-Nov-2026\nVendor: Apex Cloud Services Private Limited\nCustomer: NeuroPilot Enterprise Labs\nItems:\n1. Dedicated GPU Cluster (H100) - 2 units @ $1,500.00 = $3,000.00\n2. Managed ChromaDB Storage Tier - 1 unit @ $250.00 = $250.00\nSubtotal: $3,250.00\nTax (GST 18%): $585.00\nTotal Due: $3,835.00 USD",
    meeting: "Weekly Product & AI Sync\nDate: 28-Nov-2026\nAttendees: Alex, Priya, Marcus, Elena\nDecisions: Approved migration to Gemini 3.5 Flash for chat routing. Deferred Kubernetes multi-region rollout to Q1.\nAction Items:\n- Marcus to finalize Pydantic schema validation pipeline by Friday.\n- Elena to deploy updated frontend assets to staging.\n- Alex to benchmark latency metrics.",
  };

  const handleCreatePlan = async () => {
    if (!topic.trim()) return;
    setPlanning(true);
    setError("");
    setReport(null);
    try {
      const data = await apiFetch("/research/plan", {
        method: "POST",
        body: JSON.stringify({ query: topic }),
      });
      setSubQuestions(data.sub_questions || []);
    } catch (e: any) {
      setError(e.message || "Failed to formulate research plan.");
    } finally {
      setPlanning(false);
    }
  };

  const handleGenerateReport = async () => {
    if (!topic || subQuestions.length === 0) return;
    setGenerating(true);
    setError("");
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
    } catch (e: any) {
      setError(e.message || "Failed to generate research report.");
    } finally {
      setGenerating(false);
    }
  };

  const handleExtractSchema = async () => {
    if (!extractorText.trim()) return;
    setExtracting(true);
    setError("");
    setExtractedResult(null);
    try {
      const data = await apiFetch("/research/extract-schema", {
        method: "POST",
        body: JSON.stringify({
          text: extractorText,
          schema_type: schemaType,
        }),
      });
      setExtractedResult(data);
    } catch (e: any) {
      setError(e.message || "Failed to extract structured schema.");
    } finally {
      setExtracting(false);
    }
  };

  const handleCopyJson = () => {
    if (!extractedResult) return;
    navigator.clipboard.writeText(JSON.stringify(extractedResult.data, null, 2));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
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
      {/* Tab Switcher */}
      <div className="flex items-center gap-3 border-b border-slate-800 pb-4">
        <button
          onClick={() => setActiveTab("research")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "research"
              ? "bg-brand-blue text-white shadow-md shadow-brand-blue/30"
              : "bg-navy-900 text-slate-400 hover:text-white border border-slate-800"
          }`}
        >
          <Search size={15} /> Deep Research Assistant
        </button>
        <button
          onClick={() => setActiveTab("extractor")}
          className={`flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-semibold transition-all ${
            activeTab === "extractor"
              ? "bg-emerald-600 text-white shadow-md shadow-emerald-600/30"
              : "bg-navy-900 text-slate-400 hover:text-white border border-slate-800"
          }`}
        >
          <Database size={15} /> Structured Schema Extractor (CineSage & Enterprise)
        </button>
      </div>

      {error && (
        <div className="p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs">
          ⚠️ {error}
        </div>
      )}

      {activeTab === "research" ? (
        <>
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
        </>
      ) : (
        /* Structured Schema Extractor Workspace */
        <div className="space-y-6">
          <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-purple-500/20 border border-purple-500/40 text-purple-400 flex items-center justify-center font-bold">
                  <Database size={20} />
                </div>
                <div>
                  <h2 className="text-xl font-bold text-white">Structured Output Extractor</h2>
                  <p className="text-xs text-slate-400">
                    Extract clean, Pydantic-validated JSON data from arbitrary paragraphs (CineSage, Resumes, Invoices, Meetings).
                  </p>
                </div>
              </div>

              {/* Schema Preset Selector */}
              <div className="flex items-center gap-2">
                <span className="text-xs text-slate-400 font-medium">Target Schema:</span>
                <select
                  value={schemaType}
                  onChange={(e) => {
                    setSchemaType(e.target.value);
                    if (sampleTexts[e.target.value]) {
                      setExtractorText(sampleTexts[e.target.value]);
                    }
                  }}
                  className="bg-navy-800 border border-slate-700 rounded-xl px-3 py-1.5 text-xs text-brand-cyan font-semibold focus:outline-none"
                >
                  <option value="movie">🎬 Movie / Media (CineSage)</option>
                  <option value="resume">📄 Resume & Candidate Profile</option>
                  <option value="invoice">🧾 Invoice & Billing Details</option>
                  <option value="meeting">📝 Meeting Minutes & Decisions</option>
                </select>
              </div>
            </div>

            {/* Quick-fill sample buttons */}
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">Sample quick-fills:</span>
              <button
                type="button"
                onClick={() => {
                  setSchemaType("movie");
                  setExtractorText(sampleTexts.movie);
                }}
                className="px-2.5 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-700/60"
              >
                🎬 CineSage Inception
              </button>
              <button
                type="button"
                onClick={() => {
                  setSchemaType("resume");
                  setExtractorText(sampleTexts.resume);
                }}
                className="px-2.5 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-700/60"
              >
                📄 Engineering Resume
              </button>
              <button
                type="button"
                onClick={() => {
                  setSchemaType("invoice");
                  setExtractorText(sampleTexts.invoice);
                }}
                className="px-2.5 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 rounded-lg border border-slate-700/60"
              >
                🧾 Cloud Invoice
              </button>
            </div>

            {/* Input Textarea */}
            <div className="space-y-2">
              <label className="text-xs font-medium text-slate-300">Unstructured Source Text:</label>
              <textarea
                rows={6}
                value={extractorText}
                onChange={(e) => setExtractorText(e.target.value)}
                placeholder="Paste paragraph, raw email, invoice text, or movie description to parse into strict structured schema..."
                className="w-full bg-navy-950 border border-slate-800 rounded-xl p-4 text-xs text-slate-200 placeholder-slate-500 focus:outline-none focus:border-purple-500 font-mono"
              />
            </div>

            <div className="flex justify-end">
              <button
                onClick={handleExtractSchema}
                disabled={extracting || !extractorText.trim()}
                className="px-5 py-2.5 bg-purple-600 hover:bg-purple-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-purple-600/30 flex items-center gap-2 transition-all"
              >
                <Sparkles size={14} /> {extracting ? "Parsing & Validating Schema..." : "Extract Structured Output"}
              </button>
            </div>
          </div>

          {/* Extracted Structured Deliverable */}
          {extractedResult && (
            <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
              <div className="flex items-center justify-between pb-3 border-b border-slate-800">
                <div className="flex items-center gap-2">
                  <CheckCircle2 size={18} className="text-emerald-400" />
                  <h3 className="text-sm font-bold text-white">
                    Validated Output ({extractedResult.schema_label})
                  </h3>
                </div>
                <button
                  onClick={handleCopyJson}
                  className="px-3 py-1.5 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all shadow-sm"
                >
                  {copied ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                  {copied ? "Copied JSON" : "Copy JSON"}
                </button>
              </div>

              {/* JSON Code Viewer */}
              <div className="bg-navy-950 border border-slate-800/80 rounded-xl p-4 overflow-x-auto">
                <pre className="text-xs text-brand-cyan font-mono leading-relaxed">
                  {JSON.stringify(extractedResult.data, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
