import React from "react";
import { Sparkles, Shield, Wrench, Eye, Mic } from "lucide-react";

interface HeaderProps {
  title: string;
  selectedModel: string;
  setSelectedModel: (m: string) => void;
  modelsCatalog: Record<string, any>;
  selectedPersona?: string;
  setSelectedPersona?: (p: string) => void;
  isTemporary: boolean;
  setIsTemporary: (b: boolean) => void;
}

export const Header: React.FC<HeaderProps> = ({
  title,
  selectedModel,
  setSelectedModel,
  modelsCatalog,
  selectedPersona = "default",
  setSelectedPersona,
  isTemporary,
  setIsTemporary,
}) => {
  const modelInfo = modelsCatalog[selectedModel] || {};
  const caps = modelInfo.capabilities || [];

  const personas = [
    { id: "default", label: "🤖 Balanced AI", desc: "Helpful & accurate" },
    { id: "socratic", label: "🎓 Socratic Tutor", desc: "Guides with questions" },
    { id: "executive", label: "👔 Executive Brief", desc: "High-level bullet points" },
    { id: "devil_advocate", label: "🔬 Devil's Advocate", desc: "Challenges assumptions" },
    { id: "principal_engineer", label: "💻 Principal Engineer", desc: "Edge cases & architecture" },
    { id: "creative", label: "🎭 Creative Muse", desc: "Vivid metaphors & stories" },
  ];

  return (
    <header className="h-16 bg-navy-900 border-b border-slate-800 px-6 flex items-center justify-between z-20">
      <div className="flex items-center gap-3 min-w-0">
        <h1 className="text-base md:text-lg font-semibold text-white tracking-wide truncate">{title}</h1>
        {isTemporary && (
          <span className="px-2 py-0.5 text-[11px] font-medium bg-amber-500/20 text-amber-300 border border-amber-500/40 rounded-full flex items-center gap-1 shrink-0">
            <Shield size={12} /> Temporary Mode
          </span>
        )}
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {/* Persona Selector Dropdown */}
        {setSelectedPersona && (
          <div className="flex items-center gap-1.5 bg-navy-800/80 border border-slate-700/60 rounded-lg px-2.5 py-1.5 shadow-sm">
            <span className="text-xs text-slate-400 font-medium">Persona:</span>
            <select
              value={selectedPersona}
              onChange={(e) => setSelectedPersona(e.target.value)}
              className="bg-transparent text-xs text-brand-cyan font-semibold focus:outline-none cursor-pointer pr-1"
            >
              {personas.map((p) => (
                <option key={p.id} value={p.id} className="bg-navy-900 text-white font-normal">
                  {p.label}
                </option>
              ))}
            </select>
          </div>
        )}

        {/* Model Selector Dropdown with Badges */}
        <div className="flex items-center gap-2 bg-navy-800 border border-slate-700/60 rounded-lg px-3 py-1.5 shadow-sm">
          <Sparkles size={14} className="text-brand-cyan shrink-0" />
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="bg-transparent text-xs text-slate-200 font-medium focus:outline-none cursor-pointer pr-2"
          >
            {Object.keys(modelsCatalog).map((mKey) => (
              <option key={mKey} value={mKey} className="bg-navy-900 text-white">
                {modelsCatalog[mKey]?.label || mKey}
              </option>
            ))}
          </select>

          {/* Capability Badges */}
          <div className="flex items-center gap-1 border-l border-slate-700 pl-2">
            {caps.includes("tools") && (
              <span title="Autonomous Tools Support" className="text-brand-cyan hover:scale-110 transition-transform">
                <Wrench size={12} />
              </span>
            )}
            {caps.includes("vision") && (
              <span title="Multimodal Vision Support" className="text-brand-violet hover:scale-110 transition-transform">
                <Eye size={12} />
              </span>
            )}
            {caps.includes("audio") && (
              <span title="Audio & Voice Input Support" className="text-emerald-400 hover:scale-110 transition-transform">
                <Mic size={12} />
              </span>
            )}
          </div>
        </div>

        {/* Temporary Chat Toggle */}
        <button
          onClick={() => setIsTemporary(!isTemporary)}
          className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-all ${
            isTemporary
              ? "bg-amber-500/20 text-amber-300 border-amber-500/50 shadow-sm shadow-amber-500/20"
              : "bg-navy-800 text-slate-400 border-slate-700 hover:text-slate-200"
          }`}
          title="Toggle Temporary Chat (no data saved)"
        >
          {isTemporary ? "Temporary: ON" : "Temporary Chat"}
        </button>
      </div>
    </header>
  );
};
