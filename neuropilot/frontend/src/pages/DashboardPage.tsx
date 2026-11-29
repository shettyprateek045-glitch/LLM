import React from "react";
import {
  MessageSquare,
  FileText,
  Bot,
  Search,
  Code2,
  GraduationCap,
  Sparkles,
  Zap,
  TrendingUp,
  Brain,
  ShieldCheck,
} from "lucide-react";

interface DashboardProps {
  setCurrentTab: (tab: string) => void;
  user: any;
}

export const DashboardPage: React.FC<DashboardProps> = ({ setCurrentTab, user }) => {
  const quickActions = [
    {
      title: "AI Chat & Reasoning",
      desc: "Multi-turn dialogue with branching, smart router, and privacy shield.",
      icon: MessageSquare,
      tab: "chat",
      color: "from-blue-500/20 to-blue-600/10 border-blue-500/30 text-blue-400",
    },
    {
      title: "Knowledge Base RAG",
      desc: "Upload PDFs, DOCX, and documents for BM25 + vector hybrid retrieval.",
      icon: FileText,
      tab: "knowledge",
      color: "from-cyan-500/20 to-cyan-600/10 border-cyan-500/30 text-cyan-400",
    },
    {
      title: "Multi-Agent System",
      desc: "Watch Coordinator, Researcher, Coder, and Verifier collaborate.",
      icon: Bot,
      tab: "agents",
      color: "from-purple-500/20 to-purple-600/10 border-purple-500/30 text-purple-400",
    },
    {
      title: "Deep Research",
      desc: "Structured research reports with sub-questions and grounded citations.",
      icon: Search,
      tab: "research",
      color: "from-emerald-500/20 to-emerald-600/10 border-emerald-500/30 text-emerald-400",
    },
    {
      title: "AI Code Assistant",
      desc: "Generate, explain, debug, optimize, and run Python code safely.",
      icon: Code2,
      tab: "code",
      color: "from-amber-500/20 to-amber-600/10 border-amber-500/30 text-amber-400",
    },
    {
      title: "Learning Assistant",
      desc: "Level-based explanations, auto-graded MCQ quizzes, and revision plans.",
      icon: GraduationCap,
      tab: "learning",
      color: "from-rose-500/20 to-rose-600/10 border-rose-500/30 text-rose-400",
    },
  ];

  return (
    <div className="flex-1 overflow-y-auto p-8 space-y-8 max-w-6xl mx-auto">
      {/* Welcome Banner */}
      <div className="relative overflow-hidden rounded-2xl bg-gradient-to-r from-navy-900 via-slate-900 to-navy-900 border border-slate-800 p-8 shadow-xl">
        <div className="relative z-10 max-w-2xl">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-brand-blue/20 border border-brand-blue/30 text-brand-cyan text-xs font-semibold uppercase tracking-wider mb-3">
            <Sparkles size={13} /> Production AI Workspace
          </div>
          <h2 className="text-3xl font-bold text-white mb-2 tracking-tight">
            Welcome to NeuroPilot{user ? `, ${user.name}` : ""}
          </h2>
          <p className="text-sm text-slate-300 leading-relaxed mb-6">
            A unified intelligent workspace integrating hybrid RAG, multi-agent orchestration,
            automated claim verification, smart routing, and personal memory.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              onClick={() => setCurrentTab("chat")}
              className="px-4 py-2 bg-brand-blue hover:bg-blue-600 text-white rounded-lg text-xs font-semibold shadow-md shadow-brand-blue/30 transition-all flex items-center gap-2"
            >
              <Zap size={14} /> Start New Chat
            </button>
            <button
              onClick={() => setCurrentTab("knowledge")}
              className="px-4 py-2 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-slate-200 rounded-lg text-xs font-semibold transition-all flex items-center gap-2"
            >
              <FileText size={14} /> Upload Documents
            </button>
          </div>
        </div>
      </div>

      {/* Feature Highlights Grid */}
      <div>
        <h3 className="text-base font-semibold text-white mb-4 flex items-center gap-2">
          <TrendingUp size={16} className="text-brand-cyan" /> Core Intelligent Capabilities
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {quickActions.map((qa) => {
            const Icon = qa.icon;
            return (
              <button
                key={qa.tab}
                onClick={() => setCurrentTab(qa.tab)}
                className={`text-left p-5 rounded-xl bg-gradient-to-br ${qa.color} border hover:scale-[1.02] transition-all group flex flex-col justify-between`}
              >
                <div>
                  <div className="w-9 h-9 rounded-lg bg-navy-950/80 border border-white/10 flex items-center justify-center mb-3">
                    <Icon size={18} />
                  </div>
                  <h4 className="text-sm font-semibold text-white mb-1 group-hover:text-brand-cyan transition-colors">
                    {qa.title}
                  </h4>
                  <p className="text-xs text-slate-400 leading-relaxed">{qa.desc}</p>
                </div>
                <div className="mt-4 flex items-center text-[11px] font-medium text-slate-300 group-hover:text-white">
                  Open Module &rarr;
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Security & System Features */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-navy-900 border border-slate-800 flex items-start gap-3">
          <ShieldCheck size={20} className="text-brand-cyan shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-semibold text-white">Privacy Shield</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Redacts PII (emails, phone, Aadhaar, PAN, custom names) before external model calls.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-navy-900 border border-slate-800 flex items-start gap-3">
          <Brain size={20} className="text-brand-violet shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-semibold text-white">Personalized Memory</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Stores verified user preferences and project facts with human approval.
            </p>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-navy-900 border border-slate-800 flex items-start gap-3">
          <Bot size={20} className="text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <h4 className="text-xs font-semibold text-white">Model Council</h4>
            <p className="text-[11px] text-slate-400 mt-0.5">
              Runs multiple LLMs simultaneously and synthesizes an audited consensus answer.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
