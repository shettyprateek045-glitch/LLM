import React, { useState } from "react";
import { BarChart3, TrendingUp, PieChart, Code2 } from "lucide-react";

export interface ChartData {
  title?: string;
  type?: "bar" | "line" | "pie" | "donut";
  labels?: string[];
  values?: number[];
  data?: Array<{ label: string; value: number }>;
  datasets?: Array<{ label: string; data: number[] }>;
}

export const InteractiveChart: React.FC<{ rawJson: string }> = ({ rawJson }) => {
  const [showRaw, setShowRaw] = useState(false);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);

  let chartConfig: ChartData | null = null;
  try {
    chartConfig = JSON.parse(rawJson);
  } catch (e) {
    return (
      <div className="p-3 my-2 bg-slate-900 border border-slate-700 rounded-lg text-xs font-mono text-slate-300">
        <pre>{rawJson}</pre>
      </div>
    );
  }

  if (!chartConfig) return null;

  // Normalize labels and values
  let labels: string[] = chartConfig.labels || [];
  let values: number[] = chartConfig.values || [];

  if (chartConfig.data && Array.isArray(chartConfig.data)) {
    labels = chartConfig.data.map((d) => d.label);
    values = chartConfig.data.map((d) => d.value);
  } else if (chartConfig.datasets && chartConfig.datasets.length > 0) {
    values = chartConfig.datasets[0].data;
  }

  const type = chartConfig.type || "bar";
  const title = chartConfig.title || "Data Visualization";
  const maxVal = Math.max(...values, 1);

  const colors = [
    "#38bdf8", // Sky blue
    "#818cf8", // Indigo
    "#a855f7", // Purple
    "#34d399", // Emerald
    "#f472b6", // Pink
    "#fbbf24", // Amber
    "#f87171", // Rose
    "#2dd4bf", // Teal
  ];

  return (
    <div className="my-3 p-4 bg-navy-950/90 border border-slate-700/80 rounded-xl shadow-md max-w-full">
      {/* Header */}
      <div className="flex items-center justify-between pb-3 border-b border-slate-800">
        <div className="flex items-center gap-2">
          {type === "line" ? (
            <TrendingUp size={16} className="text-brand-cyan" />
          ) : type === "pie" || type === "donut" ? (
            <PieChart size={16} className="text-purple-400" />
          ) : (
            <BarChart3 size={16} className="text-brand-blue" />
          )}
          <span className="text-xs font-semibold text-white tracking-wide">{title}</span>
        </div>
        <button
          onClick={() => setShowRaw(!showRaw)}
          className="text-[10px] text-slate-400 hover:text-slate-200 flex items-center gap-1 bg-navy-800 px-2 py-0.5 rounded border border-slate-700"
        >
          <Code2 size={11} /> {showRaw ? "Chart View" : "View JSON"}
        </button>
      </div>

      {showRaw ? (
        <pre className="mt-3 p-2.5 bg-navy-900 rounded-lg text-[11px] font-mono text-slate-300 overflow-x-auto">
          {JSON.stringify(chartConfig, null, 2)}
        </pre>
      ) : (
        <div className="pt-4">
          {/* Bar Chart */}
          {type === "bar" && (
            <div className="space-y-2.5">
              {labels.map((label, idx) => {
                const val = values[idx] || 0;
                const pct = Math.max(4, Math.round((val / maxVal) * 100));
                const isHovered = hoveredIdx === idx;
                const color = colors[idx % colors.length];

                return (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="group transition-all"
                  >
                    <div className="flex justify-between text-[11px] mb-1">
                      <span className="text-slate-300 font-medium">{label}</span>
                      <span className="text-brand-cyan font-bold">{val.toLocaleString()}</span>
                    </div>
                    <div className="w-full h-3 bg-navy-800 rounded-full overflow-hidden p-0.5 border border-slate-700/60">
                      <div
                        className="h-full rounded-full transition-all duration-500 relative"
                        style={{
                          width: `${pct}%`,
                          backgroundColor: color,
                          filter: isHovered ? "brightness(1.2)" : "none",
                        }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {/* Line Chart (SVG) */}
          {type === "line" && (
            <div className="relative pt-2">
              <svg viewBox="0 0 500 180" className="w-full h-44 overflow-visible">
                <defs>
                  <linearGradient id="lineGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#38bdf8" stopOpacity="0.35" />
                    <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.0" />
                  </linearGradient>
                </defs>

                {/* Grid horizontal lines */}
                {[0, 0.25, 0.5, 0.75, 1].map((p, i) => (
                  <line
                    key={i}
                    x1="20"
                    y1={20 + p * 130}
                    x2="480"
                    y2={20 + p * 130}
                    stroke="#334155"
                    strokeDasharray="4 4"
                    strokeWidth="0.8"
                  />
                ))}

                {/* Data Points and Path */}
                {(() => {
                  const padding = 40;
                  const stepX = (500 - padding * 2) / Math.max(labels.length - 1, 1);
                  const points = values.map((v, i) => {
                    const x = padding + i * stepX;
                    const y = 150 - (v / maxVal) * 120;
                    return { x, y, v, label: labels[i] };
                  });

                  const pathD = points.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");
                  const areaD = `${pathD} L ${points[points.length - 1].x} 150 L ${points[0].x} 150 Z`;

                  return (
                    <>
                      <path d={areaD} fill="url(#lineGrad)" />
                      <path d={pathD} fill="none" stroke="#38bdf8" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
                      {points.map((p, i) => (
                        <g key={i} className="cursor-pointer" onMouseEnter={() => setHoveredIdx(i)} onMouseLeave={() => setHoveredIdx(null)}>
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={hoveredIdx === i ? 6 : 4}
                            fill="#0284c7"
                            stroke="#ffffff"
                            strokeWidth="2"
                            className="transition-all"
                          />
                          <text
                            x={p.x}
                            y={170}
                            fill="#94a3b8"
                            fontSize="10"
                            textAnchor="middle"
                            fontFamily="sans-serif"
                          >
                            {p.label}
                          </text>
                          {hoveredIdx === i && (
                            <text
                              x={p.x}
                              y={p.y - 10}
                              fill="#38bdf8"
                              fontSize="11"
                              fontWeight="bold"
                              textAnchor="middle"
                            >
                              {p.v}
                            </text>
                          )}
                        </g>
                      ))}
                    </>
                  );
                })()}
              </svg>
            </div>
          )}

          {/* Pie / Donut Chart */}
          {(type === "pie" || type === "donut") && (
            <div className="flex flex-col sm:flex-row items-center justify-around gap-4 pt-2">
              <svg viewBox="0 0 160 160" className="w-36 h-36">
                {(() => {
                  const total = values.reduce((a, b) => a + b, 0) || 1;
                  let accAngle = 0;

                  return values.map((val, idx) => {
                    const sliceAngle = (val / total) * 360;
                    const startAngle = accAngle;
                    const endAngle = accAngle + sliceAngle;
                    accAngle = endAngle;

                    const rad = Math.PI / 180;
                    const x1 = 80 + 60 * Math.cos(startAngle * rad);
                    const y1 = 80 + 60 * Math.sin(startAngle * rad);
                    const x2 = 80 + 60 * Math.cos(endAngle * rad);
                    const y2 = 80 + 60 * Math.sin(endAngle * rad);

                    const largeArc = sliceAngle > 180 ? 1 : 0;
                    const pathData = `M 80 80 L ${x1} ${y1} A 60 60 0 ${largeArc} 1 ${x2} ${y2} Z`;

                    return (
                      <path
                        key={idx}
                        d={pathData}
                        fill={colors[idx % colors.length]}
                        stroke="#0f172a"
                        strokeWidth="1.5"
                        opacity={hoveredIdx === null || hoveredIdx === idx ? 1 : 0.6}
                        className="cursor-pointer transition-opacity"
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                      />
                    );
                  });
                })()}
                {type === "donut" && (
                  <circle cx="80" cy="80" r="34" fill="#0b0f19" />
                )}
              </svg>

              {/* Legend */}
              <div className="space-y-1.5 flex-1 max-w-xs">
                {labels.map((label, idx) => (
                  <div
                    key={idx}
                    onMouseEnter={() => setHoveredIdx(idx)}
                    onMouseLeave={() => setHoveredIdx(null)}
                    className="flex items-center justify-between text-xs cursor-pointer p-1 rounded hover:bg-navy-900"
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: colors[idx % colors.length] }}
                      />
                      <span className="text-slate-300 truncate">{label}</span>
                    </div>
                    <span className="text-white font-semibold font-mono text-[11px]">
                      {values[idx]?.toLocaleString()}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
