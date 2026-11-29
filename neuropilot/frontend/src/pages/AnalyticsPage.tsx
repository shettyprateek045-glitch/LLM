import React, { useState, useEffect } from "react";
import { BarChart3, Zap, DollarSign, Clock, MessageSquare, TrendingUp, Layers } from "lucide-react";
import { apiFetch } from "../lib/api";

export const AnalyticsPage: React.FC = () => {
  const [data, setData] = useState<any | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadAnalytics();
  }, []);

  const loadAnalytics = async () => {
    try {
      setLoading(true);
      const res = await apiFetch("/analytics/summary");
      setData(res);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto w-full space-y-8">
      {/* Analytics Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-2">
          <div className="w-9 h-9 rounded-xl bg-brand-cyan/20 border border-brand-cyan/40 text-brand-cyan flex items-center justify-center font-bold">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Analytics & Performance Telemetry</h2>
            <p className="text-xs text-slate-400">
              Real telemetry queried from actual database turns (zero simulated statistics).
            </p>
          </div>
        </div>
      </div>

      {/* KPI Cards */}
      {data && (
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          <div className="p-5 bg-navy-900 border border-slate-800 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Total Messages</span>
              <MessageSquare size={16} className="text-brand-blue" />
            </div>
            <div className="text-2xl font-bold text-white">{data.total_messages}</div>
            <p className="text-[10px] text-slate-500 mt-1">{data.total_conversations} conversations</p>
          </div>

          <div className="p-5 bg-navy-900 border border-slate-800 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Tokens Consumed</span>
              <Zap size={16} className="text-amber-400" />
            </div>
            <div className="text-2xl font-bold text-white">
              {data.total_tokens_consumed.toLocaleString()}
            </div>
            <p className="text-[10px] text-slate-500 mt-1">Prompt & completions</p>
          </div>

          <div className="p-5 bg-navy-900 border border-slate-800 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Estimated Cost (INR)</span>
              <DollarSign size={16} className="text-emerald-400" />
            </div>
            <div className="text-2xl font-bold text-emerald-400">
              ₹{data.estimated_cost_inr.toFixed(3)}
            </div>
            <p className="text-[10px] text-slate-500 mt-1">Catalog pricing rates</p>
          </div>

          <div className="p-5 bg-navy-900 border border-slate-800 rounded-2xl shadow-sm">
            <div className="flex items-center justify-between text-slate-400 mb-2">
              <span className="text-xs font-medium">Avg Latency</span>
              <Clock size={16} className="text-brand-violet" />
            </div>
            <div className="text-2xl font-bold text-white">{data.average_latency_seconds}s</div>
            <p className="text-[10px] text-slate-500 mt-1">End-to-end round trip</p>
          </div>
        </div>
      )}

      {/* Route Distribution & Model Breakdown */}
      {data && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="p-6 bg-navy-900 border border-slate-800 rounded-2xl shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <TrendingUp size={16} className="text-brand-cyan" /> Question Router Distribution
            </h3>
            <div className="space-y-2">
              {Object.entries(data.route_distribution).map(([route, count]: any) => (
                <div key={route} className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium capitalize">{route}</span>
                  <div className="flex items-center gap-2">
                    <div className="w-32 bg-navy-950 h-2 rounded-full overflow-hidden border border-slate-800">
                      <div
                        className="bg-brand-blue h-full rounded-full"
                        style={{
                          width: `${Math.min(100, (count / Math.max(data.total_messages, 1)) * 100)}%`,
                        }}
                      />
                    </div>
                    <span className="text-slate-400 w-6 text-right">{count}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="p-6 bg-navy-900 border border-slate-800 rounded-2xl shadow-sm space-y-4">
            <h3 className="text-sm font-bold text-white flex items-center gap-2">
              <Layers size={16} className="text-brand-violet" /> Knowledge & Learning Telemetry
            </h3>
            <div className="space-y-3 text-xs">
              <div className="flex items-center justify-between p-3 bg-navy-950 rounded-xl border border-slate-800">
                <span className="text-slate-300">Indexed Knowledge Documents</span>
                <span className="font-bold text-brand-cyan">{data.total_documents}</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-navy-950 rounded-xl border border-slate-800">
                <span className="text-slate-300">Approved Personal Memories</span>
                <span className="font-bold text-brand-violet">{data.total_memories}</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-navy-950 rounded-xl border border-slate-800">
                <span className="text-slate-300">Automated Tasks Completed</span>
                <span className="font-bold text-emerald-400">{data.total_tasks_completed}</span>
              </div>
              <div className="flex items-center justify-between p-3 bg-navy-950 rounded-xl border border-slate-800">
                <span className="text-slate-300">Quiz Average Mastery</span>
                <span className="font-bold text-amber-400">
                  {data.learning_stats?.average_score || 0}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
