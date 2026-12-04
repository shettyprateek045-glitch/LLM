import React, { useState, useEffect } from "react";
import { Settings, Shield, Key, CheckCircle, Save, Globe } from "lucide-react";
import {
  apiFetch,
  getApiBase,
  getBrowserGeminiKey,
  setBrowserGeminiKey,
  setCustomApiBase,
} from "../lib/api";

interface SettingsPageProps {
  user: any;
  onUpdateUser: (u: any) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ user, onUpdateUser }) => {
  const [health, setHealth] = useState<any | null>(null);
  const [enablePrivacy, setEnablePrivacy] = useState(true);
  const [customNames, setCustomNames] = useState("");
  const [saved, setSaved] = useState(false);
  const [customApiUrl, setCustomApiUrl] = useState(() => localStorage.getItem("neuropilot_api_base") || "");
  const [browserGeminiKey, setBrowserGeminiKeyInput] = useState(() => getBrowserGeminiKey());
  const [connectionSaved, setConnectionSaved] = useState(false);

  useEffect(() => {
    loadHealth();
    if (user?.settings) {
      setEnablePrivacy(user.settings.enable_privacy_shield ?? true);
      setCustomNames((user.settings.custom_redaction_names || []).join(", "));
    }
  }, [user]);

  const loadHealth = async () => {
    try {
      const data = await apiFetch("/settings/health");
      setHealth(data);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const namesList = customNames
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const updatedUser = await apiFetch("/auth/settings", {
        method: "PUT",
        body: JSON.stringify({
          enable_privacy_shield: enablePrivacy,
          custom_redaction_names: namesList,
        }),
      });
      onUpdateUser(updatedUser);
      setSaved(true);
      setTimeout(() => setSaved(false), 2500);
    } catch (e) {
      console.error(e);
    }
  };

  const handleSaveConnection = (e: React.FormEvent) => {
    e.preventDefault();
    setCustomApiBase(customApiUrl);
    setBrowserGeminiKey(browserGeminiKey);
    setConnectionSaved(true);
    loadHealth();
    setTimeout(() => setConnectionSaved(false), 2500);
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-4xl mx-auto w-full space-y-8">
      {/* Settings Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-slate-700/50 text-slate-200 flex items-center justify-center font-bold">
            <Settings size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">System & Workspace Settings</h2>
            <p className="text-xs text-slate-400">
              Configure AI providers, privacy shield redaction rules, and tenant preferences.
            </p>
          </div>
        </div>
      </div>

      {/* Backend URL & Browser Gemini Key (Static Host Mode) */}
      <form
        onSubmit={handleSaveConnection}
        className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4"
      >
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Globe size={16} className="text-brand-cyan" /> Backend URL & Browser Gemini Key (Static Host Mode)
        </h3>
        <p className="text-xs text-slate-400">
          Active endpoint: <code className="text-slate-200">{getApiBase()}</code>. On static hosts without a Python server, accounts and workspace data are stored locally in your browser. Optionally connect a remote FastAPI backend URL or supply a Gemini API key (stored only in your browser&apos;s <code className="text-slate-200">localStorage</code>) for live AI responses.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="text-xs text-slate-300 font-medium block mb-1.5">
              Custom FastAPI Backend URL (Optional)
            </label>
            <input
              type="text"
              value={customApiUrl}
              onChange={(e) => setCustomApiUrl(e.target.value)}
              placeholder="https://your-backend.example.com/api"
              className="w-full px-3 py-2 bg-navy-950 border border-slate-700/80 rounded-xl text-xs text-white focus:border-brand-blue outline-none"
            />
          </div>
          <div>
            <label className="text-xs text-slate-300 font-medium block mb-1.5">
              Browser Gemini API Key (BYOK, Optional)
            </label>
            <input
              type="password"
              value={browserGeminiKey}
              onChange={(e) => setBrowserGeminiKeyInput(e.target.value)}
              placeholder="AIza..."
              className="w-full px-3 py-2 bg-navy-950 border border-slate-700/80 rounded-xl text-xs text-white focus:border-brand-blue outline-none"
            />
          </div>
        </div>

        <div className="flex items-center justify-end gap-3 pt-1">
          {connectionSaved && (
            <span className="text-xs text-emerald-400 flex items-center gap-1">
              <CheckCircle size={14} /> Connection Settings Saved
            </span>
          )}
          <button
            type="submit"
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-semibold transition-all border border-slate-700"
          >
            <Save size={14} /> Save Connection
          </button>
        </div>
      </form>

      {/* AI Provider Health & Keys Status */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-4">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Key size={16} className="text-brand-cyan" /> Configured AI Providers
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="p-3.5 bg-navy-950 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Google Gemini</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${health?.gemini_configured ? "text-emerald-400 bg-emerald-500/10" : "text-slate-400 bg-slate-800"}`}>
                {health?.gemini_configured ? "ACTIVE" : "NOT SET"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Gemini 3.5 / 2.5 Auto-Failover Engine</p>
          </div>

          <div className="p-3.5 bg-navy-950 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Mistral AI</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${health?.mistral_configured ? "text-brand-cyan bg-brand-cyan/10" : "text-slate-400 bg-slate-800"}`}>
                {health?.mistral_configured ? "ACTIVE" : "STANDBY"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Mistral Small (Falls back to Gemini if unset)</p>
          </div>

          <div className="p-3.5 bg-navy-950 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Hugging Face</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${health?.huggingface_configured ? "text-purple-400 bg-purple-500/10" : "text-slate-400 bg-slate-800"}`}>
                {health?.huggingface_configured ? "ACTIVE" : "STANDBY"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Inference API (Falls back to Gemini if unset)</p>
          </div>

          <div className="p-3.5 bg-navy-950 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">Groq</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${health?.groq_configured ? "text-emerald-400 bg-emerald-500/10" : "text-slate-400 bg-slate-800"}`}>
                {health?.groq_configured ? "ACTIVE" : "STANDBY"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">Llama 3.3 70B Fast Engine</p>
          </div>

          <div className="p-3.5 bg-navy-950 rounded-xl border border-slate-800">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white">OpenAI</span>
              <span className={`text-[10px] px-2 py-0.5 rounded-full font-medium ${health?.openai_configured ? "text-emerald-400 bg-emerald-500/10" : "text-slate-400 bg-slate-800"}`}>
                {health?.openai_configured ? "ACTIVE" : "STANDBY"}
              </span>
            </div>
            <p className="text-[10px] text-slate-400 mt-1">GPT-4o Mini Integration</p>
          </div>
        </div>
      </div>

      {/* Privacy Shield Rules */}
      <form onSubmit={handleSave} className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
        <h3 className="text-sm font-bold text-white flex items-center gap-2">
          <Shield size={16} className="text-brand-violet" /> Privacy Shield & Redaction Rules
        </h3>

        <div className="space-y-4">
          <label className="flex items-center gap-3 cursor-pointer">
            <input
              type="checkbox"
              checked={enablePrivacy}
              onChange={(e) => setEnablePrivacy(e.target.checked)}
              className="w-4 h-4 rounded text-brand-blue bg-navy-950 border-slate-700"
            />
            <span className="text-xs text-slate-200 font-medium">
              Enable Automatic PII Redaction before cloud dispatch (Emails, Phone, Aadhaar, PAN, IPs)
            </span>
          </label>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Custom Names & Organizations to Mask (Comma-separated)
            </label>
            <input
              type="text"
              value={customNames}
              onChange={(e) => setCustomNames(e.target.value)}
              placeholder="e.g. John Doe, Acme Corp, Project Titan"
              className="w-full bg-navy-950 border border-slate-800 rounded-xl px-4 py-2 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
            />
            <p className="text-[10px] text-slate-500 mt-1">
              These terms will be replaced with volatile tokens and restored locally in streamed replies.
            </p>
          </div>
        </div>

        <button
          type="submit"
          className="px-4 py-2 bg-brand-blue hover:bg-blue-600 text-white rounded-xl text-xs font-semibold shadow-md shadow-brand-blue/30 flex items-center gap-2 transition-all"
        >
          <Save size={14} /> {saved ? "Preferences Saved!" : "Save Settings"}
        </button>
      </form>
    </div>
  );
};
