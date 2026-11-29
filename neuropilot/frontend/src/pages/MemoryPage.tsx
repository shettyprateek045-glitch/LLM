import React, { useState, useEffect } from "react";
import { Brain, Pin, Trash2, Plus, CheckCircle, Tag } from "lucide-react";
import { apiFetch } from "../lib/api";

export const MemoryPage: React.FC = () => {
  const [cards, setCards] = useState<any[]>([]);
  const [newFact, setNewFact] = useState("");
  const [category, setCategory] = useState("preference");
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadCards();
  }, []);

  const loadCards = async () => {
    try {
      setLoading(true);
      const data = await apiFetch("/memory/cards");
      setCards(data || []);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFact.trim()) return;

    try {
      await apiFetch("/memory/cards", {
        method: "POST",
        body: JSON.stringify({ fact: newFact, category, pinned: false }),
      });
      setNewFact("");
      loadCards();
    } catch (e) {
      console.error(e);
    }
  };

  const handleTogglePin = async (card: any) => {
    try {
      await apiFetch(`/memory/cards/${card.id}`, {
        method: "PUT",
        body: JSON.stringify({ pinned: !card.pinned }),
      });
      loadCards();
    } catch (e) {
      console.error(e);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      await apiFetch(`/memory/cards/${id}`, { method: "DELETE" });
      loadCards();
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto w-full space-y-6">
      {/* Memory Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-brand-violet/20 border border-brand-violet/40 text-brand-violet flex items-center justify-center font-bold">
            <Brain size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Personalized Memory (User-Controlled)</h2>
            <p className="text-xs text-slate-400">
              Approved user preferences, facts, and project guidelines injected seamlessly into system context.
            </p>
          </div>
        </div>

        {/* Add Memory Form */}
        <form onSubmit={handleAdd} className="mt-4 flex gap-3">
          <input
            type="text"
            value={newFact}
            onChange={(e) => setNewFact(e.target.value)}
            placeholder="Add a verified preference (e.g. 'I prefer concise code with TypeScript annotations')..."
            className="flex-1 bg-navy-800 border border-slate-700/80 rounded-xl px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="bg-navy-800 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2 focus:outline-none"
          >
            <option value="preference">Preference</option>
            <option value="profile">Profile</option>
            <option value="project">Project</option>
            <option value="learning">Learning</option>
          </select>
          <button
            type="submit"
            className="px-4 py-2 bg-brand-violet hover:bg-purple-600 text-white rounded-xl text-xs font-semibold shadow-md shadow-brand-violet/30 flex items-center gap-1.5 transition-all shrink-0"
          >
            <Plus size={14} /> Add Card
          </button>
        </form>
      </div>

      {/* Memory Cards Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {cards.map((card) => (
          <div
            key={card.id}
            className={`p-4 rounded-xl border transition-all flex flex-col justify-between ${
              card.pinned
                ? "bg-navy-900 border-brand-violet/50 shadow-sm shadow-brand-violet/10"
                : "bg-navy-900 border-slate-800"
            }`}
          >
            <div>
              <div className="flex items-center justify-between mb-2">
                <span className="px-2 py-0.5 rounded text-[10px] font-semibold uppercase bg-slate-800 text-slate-300 flex items-center gap-1">
                  <Tag size={10} /> {card.category}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    onClick={() => handleTogglePin(card)}
                    className={`p-1 rounded hover:bg-slate-800 ${
                      card.pinned ? "text-brand-violet" : "text-slate-500 hover:text-white"
                    }`}
                    title={card.pinned ? "Unpin Memory" : "Pin Memory to Context"}
                  >
                    <Pin size={14} />
                  </button>
                  <button
                    onClick={() => handleDelete(card.id)}
                    className="p-1 text-slate-500 hover:text-rose-400 rounded hover:bg-slate-800"
                    title="Delete Memory"
                  >
                    <Trash2 size={14} />
                  </button>
                </div>
              </div>

              <p className="text-xs text-slate-200 leading-relaxed font-medium">{card.fact}</p>
            </div>

            <div className="mt-3 pt-2 border-t border-slate-800 text-[10px] text-slate-500 flex items-center justify-between">
              <span>Scope: {card.scope}</span>
              <span className="text-emerald-400 flex items-center gap-1">
                <CheckCircle size={10} /> User Approved
              </span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
