import React, { useState, useEffect } from "react";
import { History, Download, Trash2, Search, MessageSquare, ArrowRight } from "lucide-react";
import { apiFetch } from "../lib/api";

interface HistoryPageProps {
  setCurrentTab: (tab: string) => void;
  onSelectSession?: (sessionId: string) => void;
}

export const HistoryPage: React.FC<HistoryPageProps> = ({ setCurrentTab, onSelectSession }) => {
  const [sessions, setSessions] = useState<any[]>([]);
  const [search, setSearch] = useState("");

  useEffect(() => {
    loadSessions();
  }, []);

  const loadSessions = async () => {
    try {
      const data = await apiFetch("/chat/sessions");
      setSessions(data || []);
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this conversation?")) return;
    try {
      await apiFetch(`/chat/sessions/${id}`, { method: "DELETE" });
      loadSessions();
    } catch (e) {
      console.error(e);
    }
  };

  const filtered = sessions.filter((s) =>
    (s.title || "").toLowerCase().includes(search.toLowerCase())
  );

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto w-full space-y-6">
      <div className="flex items-center justify-between pb-4 border-b border-slate-800">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <History size={20} className="text-brand-cyan" /> Conversation History
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Search, filter, view branch variants, and export chats to Markdown.
          </p>
        </div>

        <div className="relative w-64">
          <Search size={15} className="absolute left-3 top-2.5 text-slate-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search conversations..."
            className="w-full bg-navy-800 border border-slate-700/80 rounded-xl pl-9 pr-3 py-1.5 text-xs text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
          />
        </div>
      </div>

      <div className="space-y-3">
        {filtered.length > 0 ? (
          filtered.map((s) => (
            <div
              key={s.id}
              className="p-4 bg-navy-900 border border-slate-800 rounded-xl flex items-center justify-between hover:border-slate-700 transition-all shadow-sm"
            >
              <div className="flex items-center gap-3">
                <div className="w-8 h-8 rounded-lg bg-navy-800 text-brand-blue flex items-center justify-center">
                  <MessageSquare size={16} />
                </div>
                <div>
                  <h4 className="text-sm font-semibold text-white">{s.title || "Untitled Session"}</h4>
                  <p className="text-[11px] text-slate-400">
                    Persona: {s.persona} · Created: {new Date(s.created_at).toLocaleDateString()}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    onSelectSession?.(s.id);
                    setCurrentTab("chat");
                  }}
                  className="px-3 py-1.5 bg-navy-800 hover:bg-slate-800 border border-slate-700 text-slate-200 hover:text-white rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all"
                >
                  Open Chat <ArrowRight size={12} />
                </button>
                <button
                  onClick={() => handleDelete(s.id)}
                  className="p-1.5 text-slate-500 hover:text-rose-400 rounded-lg hover:bg-slate-800 transition-colors"
                  title="Delete Chat"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            </div>
          ))
        ) : (
          <div className="text-center py-12 text-slate-500 text-xs">No conversations found.</div>
        )}
      </div>
    </div>
  );
};
