import React from "react";
import {
  Sparkles,
  Shield,
  Layers,
  Search,
  Code,
  GraduationCap,
  Cpu,
  ArrowRight,
  CheckCircle2,
  Lock,
  Zap,
  Globe,
  Database,
  Users,
  Compass,
  FileText,
} from "lucide-react";

interface OverviewPageProps {
  onOpenAuth: () => void;
  onEnterGuest: () => void;
}

export const OverviewPage: React.FC<OverviewPageProps> = ({ onOpenAuth, onEnterGuest }) => {
  return (
    <div className="min-h-screen w-full bg-gradient-to-br from-purple-50 via-purple-100/50 to-indigo-50 text-slate-800 flex flex-col font-sans selection:bg-purple-200 selection:text-purple-900">
      {/* Top Navigation */}
      <header className="h-20 bg-white/80 backdrop-blur-md border-b border-purple-200/70 sticky top-0 z-30 px-6 sm:px-12 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-purple-600 text-white flex items-center justify-center font-black text-xl shadow-md shadow-purple-600/30">
            NP
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-extrabold text-xl tracking-tight text-purple-950">
                Neuro<span className="text-purple-600">Pilot</span>
              </span>
              <span className="px-2 py-0.5 text-[10px] font-bold bg-purple-100 text-purple-800 border border-purple-300 rounded-full">
                v2.0
              </span>
            </div>
            <p className="text-[11px] text-purple-700/80 font-medium">Intelligent AI Workspace</p>
          </div>
        </div>

        <nav className="hidden md:flex items-center gap-8 text-sm font-semibold text-purple-900/80">
          <a href="#features" className="hover:text-purple-600 transition-colors">
            Core Engines
          </a>
          <a href="#personas" className="hover:text-purple-600 transition-colors">
            Personas
          </a>
          <a href="#schemas" className="hover:text-purple-600 transition-colors">
            CineSage Extractor
          </a>
          <a href="#architecture" className="hover:text-purple-600 transition-colors">
            Architecture
          </a>
        </nav>

        <div className="flex items-center gap-3">
          <button
            onClick={onEnterGuest}
            className="px-4 py-2 text-xs font-semibold text-purple-800 hover:text-purple-950 bg-purple-100/80 hover:bg-purple-200/80 border border-purple-300 rounded-xl transition-all shadow-xs"
          >
            Explore Guest Demo
          </button>
          <button
            onClick={onOpenAuth}
            className="px-5 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 rounded-xl transition-all shadow-md shadow-purple-600/30 flex items-center gap-1.5"
          >
            Sign In / Register <ArrowRight size={13} />
          </button>
        </div>
      </header>

      {/* Hero Section */}
      <section className="px-6 py-20 max-w-6xl mx-auto w-full text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-purple-200/60 border border-purple-300 text-purple-900 text-xs font-bold shadow-xs">
          <Sparkles size={14} className="text-purple-600" /> Powered by Google Gemini 3.5 + Hybrid RAG
        </div>

        <h1 className="text-4xl sm:text-6xl font-black text-purple-950 tracking-tight leading-tight max-w-4xl mx-auto">
          The Cognitive Multi-Model Workspace for Deep Research & Autonomous AI
        </h1>

        <p className="text-base sm:text-lg text-purple-900/80 max-w-2xl mx-auto leading-relaxed">
          Unify leading Large Language Models, real-time Privacy Shield redaction, 
          LangGraph multi-agent teams, CineSage schema extraction, and conversation branching into one cohesive, auditable platform.
        </p>

        {/* CTA Buttons */}
        <div className="flex flex-wrap items-center justify-center gap-4 pt-4">
          <button
            onClick={onOpenAuth}
            className="px-8 py-3.5 rounded-2xl bg-purple-600 hover:bg-purple-700 text-white font-bold text-sm shadow-xl shadow-purple-600/30 hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
          >
            Launch Full Workspace <ArrowRight size={16} />
          </button>
          <button
            onClick={onEnterGuest}
            className="px-8 py-3.5 rounded-2xl bg-white hover:bg-purple-50 text-purple-900 border border-purple-200 font-bold text-sm shadow-md hover:scale-105 active:scale-95 transition-all flex items-center gap-2"
          >
            Launch Instant Demo Mode
          </button>
        </div>

        {/* Hero Feature Pills */}
        <div className="flex flex-wrap justify-center gap-3 pt-6 text-xs text-purple-900/90 font-semibold">
          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-white/70 border border-purple-200 rounded-xl shadow-xs">
            <CheckCircle2 size={14} className="text-purple-600" /> Smart Intent Classifier (9 Archetypes)
          </span>
          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-white/70 border border-purple-200 rounded-xl shadow-xs">
            <CheckCircle2 size={14} className="text-purple-600" /> Socratic & Executive Persona Presets
          </span>
          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-white/70 border border-purple-200 rounded-xl shadow-xs">
            <CheckCircle2 size={14} className="text-purple-600" /> CineSage Pydantic Schema Extractor
          </span>
          <span className="flex items-center gap-1.5 px-3 py-1.5 bg-white/70 border border-purple-200 rounded-xl shadow-xs">
            <CheckCircle2 size={14} className="text-purple-600" /> Ephemeral Privacy Shield (Aadhaar & PAN)
          </span>
        </div>
      </section>

      {/* Feature Showcase Grid */}
      <section id="features" className="px-6 py-16 max-w-6xl mx-auto w-full space-y-8">
        <div className="text-center space-y-2">
          <h2 className="text-3xl font-extrabold text-purple-950">Next-Generation AI Capabilities</h2>
          <p className="text-sm text-purple-800/80 max-w-xl mx-auto">
            Everything you need for verified knowledge retrieval, deep technical inquiry, and secure automation.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Card 1 */}
          <div className="bg-white/90 border border-purple-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow space-y-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <Zap size={20} />
            </div>
            <h3 className="font-bold text-base text-purple-950">Smart Question Router</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Auto-classifies incoming prompts across 9 archetypes (math, code, documents, reasoning) to select optimal models, temperature, and visual badges.
            </p>
          </div>

          {/* Card 2 */}
          <div className="bg-white/90 border border-purple-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow space-y-3">
            <div className="w-10 h-10 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center font-bold">
              <Users size={20} />
            </div>
            <h3 className="font-bold text-base text-purple-950">Multi-Agent State Graph</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Autonomous 5-node LangGraph pipeline (Coordinator $\to$ Researcher $\to$ Analyst $\to$ Coder $\to$ Verifier) with real-time SSE progress timelines.
            </p>
          </div>

          {/* Card 3 */}
          <div className="bg-white/90 border border-purple-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow space-y-3">
            <div className="w-10 h-10 rounded-xl bg-purple-100 text-purple-700 flex items-center justify-center font-bold">
              <Database size={20} />
            </div>
            <h3 className="font-bold text-base text-purple-950">Hybrid RAG & Reciprocal Rank Fusion</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Merges dense ChromaDB vector search with lexical BM25 ranking via Reciprocal Rank Fusion (RRF) for pinpoint accuracy on domain jargon.
            </p>
          </div>

          {/* Card 4 */}
          <div className="bg-white/90 border border-purple-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow space-y-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              <Shield size={20} />
            </div>
            <h3 className="font-bold text-base text-purple-950">In-Memory Privacy Shield</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Scans prompts for emails, Indian phone numbers, Aadhaar IDs, and PAN cards, masks with random tokens, and restores ephemerally in browser memory.
            </p>
          </div>

          {/* Card 5 */}
          <div className="bg-white/90 border border-purple-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow space-y-3">
            <div className="w-10 h-10 rounded-xl bg-amber-100 text-amber-700 flex items-center justify-center font-bold">
              <Compass size={20} />
            </div>
            <h3 className="font-bold text-base text-purple-950">Persona & Tone Presets</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Switch conversation modes dynamically between Socratic Tutor, Executive Brief, Principal Engineer, Devil's Advocate, or Creative Storyteller.
            </p>
          </div>

          {/* Card 6 */}
          <div className="bg-white/90 border border-purple-200 rounded-2xl p-6 shadow-sm hover:shadow-md transition-shadow space-y-3">
            <div className="w-10 h-10 rounded-xl bg-pink-100 text-pink-700 flex items-center justify-center font-bold">
              <FileText size={20} />
            </div>
            <h3 className="font-bold text-base text-purple-950">CineSage & Schema Extractor</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Pydantic-powered structured output extractor converting messy paragraphs into validated JSON schemas for media, resumes, invoices, and meetings.
            </p>
          </div>
        </div>
      </section>

      {/* Model Council & Architecture Spotlight */}
      <section id="architecture" className="px-6 py-16 bg-white/60 border-y border-purple-200/80">
        <div className="max-w-6xl mx-auto space-y-8">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-8 items-center">
            <div className="space-y-4">
              <span className="px-3 py-1 bg-purple-100 text-purple-800 rounded-lg text-xs font-bold border border-purple-200">
                Multi-Model Deliberation
              </span>
              <h2 className="text-3xl font-extrabold text-purple-950">
                Model Council with AI Consensus Synthesis
              </h2>
              <p className="text-sm text-slate-600 leading-relaxed">
                Dispatch challenging technical debates concurrently to Gemini 3.5, Groq Llama 3, and OpenAI. 
                An automated Judge synthesizes every angle, resolves contradictions, and delivers balanced, auditable consensus.
              </p>
              <ul className="space-y-2 text-xs font-medium text-slate-700">
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-purple-600" /> Concurrent multi-LLM execution
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-purple-600" /> Evidence claim auditing & verification scores
                </li>
                <li className="flex items-center gap-2">
                  <CheckCircle2 size={14} className="text-purple-600" /> Real-time telemetry tracking tokens and cost in INR (₹)
                </li>
              </ul>
            </div>

            <div className="bg-purple-900/90 text-purple-100 p-6 rounded-2xl shadow-xl border border-purple-800 font-mono text-xs space-y-3">
              <div className="flex items-center justify-between border-b border-purple-800 pb-2">
                <span className="text-purple-300 font-bold">⚡ Council Deliberation Trace</span>
                <span className="text-emerald-400">STATUS: CONSENSUS_ACHIEVED</span>
              </div>
              <div className="space-y-1.5 text-[11px]">
                <p className="text-purple-300">&gt; Prompt: "Evaluate event-driven microservices vs monolith for FinTech"</p>
                <p className="text-slate-300">• Gemini 3.5: Highlighted audit trails, eventual consistency & latency.</p>
                <p className="text-slate-300">• Llama 3.3 (Groq): Focused on distributed transaction rollback risks.</p>
                <p className="text-slate-300">• GPT-4o Mini: Outlined compliance boundaries and team topologies.</p>
                <p className="text-emerald-300 font-semibold pt-1">
                  ⚖️ Judge Verdict: Hybrid modular monolith recommended for transaction core with outbox messaging.
                </p>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Pre-login Footer */}
      <footer className="mt-auto py-10 px-6 sm:px-12 border-t border-purple-200/70 bg-white/70 text-center text-xs text-purple-900/80 space-y-2">
        <p className="font-semibold">
          NeuroPilot – Intelligent Multi-Model AI Workspace & Enterprise RAG Platform
        </p>
        <p className="text-slate-500">
          Built with FastAPI, React 18, TypeScript, Tailwind CSS, ChromaDB, and Google Gemini.
        </p>
      </footer>
    </div>
  );
};
