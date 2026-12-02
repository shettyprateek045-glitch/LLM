import React, { useState, useEffect } from "react";
import { GraduationCap, Sparkles, CheckCircle2, AlertCircle, TrendingUp, BookOpen, RotateCcw } from "lucide-react";
import { apiFetch } from "../lib/api";

export const LearningPage: React.FC = () => {
  const [topic, setTopic] = useState("");
  const [level, setLevel] = useState("intermediate");
  const [explanation, setExplanation] = useState<string | null>(null);
  const [explaining, setExplaining] = useState(false);

  // Quiz states
  const [generatingQuiz, setGeneratingQuiz] = useState(false);
  const [quizQuestions, setQuizQuestions] = useState<any[]>([]);
  const [userAnswers, setUserAnswers] = useState<Record<number, number>>({});
  const [quizResult, setQuizResult] = useState<any | null>(null);
  const [learningStats, setLearningStats] = useState<any | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    loadProgress();
  }, []);

  const loadProgress = async () => {
    try {
      const data = await apiFetch("/learning/progress");
      setLearningStats(data);
    } catch (e: any) {
      console.error(e);
    }
  };

  const handleExplain = async () => {
    if (!topic.trim()) return;
    setExplaining(true);
    setError("");
    try {
      const data = await apiFetch("/learning/explain", {
        method: "POST",
        body: JSON.stringify({ topic, level }),
      });
      setExplanation(data.explanation);
    } catch (e: any) {
      setError(e.message || "Failed to generate concept explanation.");
    } finally {
      setExplaining(false);
    }
  };

  const handleGenerateQuiz = async () => {
    if (!topic.trim()) return;
    setGeneratingQuiz(true);
    setError("");
    setQuizResult(null);
    setUserAnswers({});
    try {
      const data = await apiFetch("/learning/generate-quiz", {
        method: "POST",
        body: JSON.stringify({ topic, num_questions: 4, difficulty: level }),
      });
      setQuizQuestions(data.questions || []);
    } catch (e: any) {
      setError(e.message || "Failed to generate quiz.");
    } finally {
      setGeneratingQuiz(false);
    }
  };

  const handleSubmitQuiz = async () => {
    setError("");
    try {
      const data = await apiFetch("/learning/submit-quiz", {
        method: "POST",
        body: JSON.stringify({
          topic,
          difficulty: level,
          answers: userAnswers,
          questions: quizQuestions,
        }),
      });
      setQuizResult(data);
      loadProgress();
    } catch (e: any) {
      setError(e.message || "Failed to submit quiz.");
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-8 max-w-5xl mx-auto w-full space-y-6">
      {/* Learning Setup Header */}
      <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm">
        <div className="flex items-center gap-3 mb-3">
          <div className="w-9 h-9 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center font-bold">
            <GraduationCap size={20} />
          </div>
          <div>
            <h2 className="text-xl font-bold text-white">Learning Assistant & Interactive Quizzes</h2>
            <p className="text-xs text-slate-400">
              Personalized concept explanations by mastery level, auto-graded quizzes, and automated revision plans.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          <input
            type="text"
            value={topic}
            onChange={(e) => setTopic(e.target.value)}
            placeholder="Topic (e.g. 'Transformer Attention Mechanism')..."
            className="md:col-span-2 bg-navy-800 border border-slate-700/80 rounded-xl px-4 py-2 text-sm text-white placeholder-slate-500 focus:outline-none focus:border-brand-blue"
          />
          <select
            value={level}
            onChange={(e) => setLevel(e.target.value)}
            className="bg-navy-800 border border-slate-700 text-xs text-slate-200 rounded-xl px-3 py-2 focus:outline-none"
          >
            <option value="beginner">Beginner Level (Analogies)</option>
            <option value="intermediate">Intermediate Level (College)</option>
            <option value="advanced">Advanced Level (Research)</option>
          </select>
        </div>

        <div className="flex gap-3 mt-4">
          <button
            onClick={handleExplain}
            disabled={explaining || !topic.trim()}
            className="px-4 py-2 bg-brand-blue hover:bg-blue-600 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-brand-blue/30 flex items-center gap-2 transition-all"
          >
            <BookOpen size={14} /> {explaining ? "Explaining..." : "Explain Concept"}
          </button>
          <button
            onClick={handleGenerateQuiz}
            disabled={generatingQuiz || !topic.trim()}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white rounded-xl text-xs font-semibold shadow-md shadow-rose-600/30 flex items-center gap-2 transition-all"
          >
            <Sparkles size={14} /> {generatingQuiz ? "Generating Quiz..." : "Generate Practice Quiz"}
          </button>
        </div>

        {error && (
          <div className="mt-4 p-3 bg-rose-500/10 border border-rose-500/30 rounded-xl text-rose-400 text-xs flex items-center gap-2">
            <AlertCircle size={14} className="shrink-0" /> {error}
          </div>
        )}
      </div>

      {/* Mastery Progress Banner */}
      {learningStats && learningStats.total_quizzes_taken > 0 && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="p-4 bg-navy-900 border border-slate-800 rounded-xl">
            <span className="text-[11px] text-slate-400">Quizzes Completed</span>
            <div className="text-xl font-bold text-white mt-0.5">{learningStats.total_quizzes_taken}</div>
          </div>
          <div className="p-4 bg-navy-900 border border-slate-800 rounded-xl">
            <span className="text-[11px] text-slate-400">Average Mastery Score</span>
            <div className="text-xl font-bold text-emerald-400 mt-0.5">{learningStats.average_score_percentage}%</div>
          </div>
          <div className="p-4 bg-navy-900 border border-slate-800 rounded-xl">
            <span className="text-[11px] text-slate-400">Focus Areas</span>
            <div className="text-xs text-slate-200 mt-1 truncate">
              {learningStats.weak_areas_identified?.length > 0
                ? learningStats.weak_areas_identified.slice(0, 2).join(", ")
                : "No weak areas flagged"}
            </div>
          </div>
        </div>
      )}

      {/* Explanation Output */}
      {explanation && (
        <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <BookOpen size={16} className="text-brand-cyan" /> Explanation ({level})
          </h3>
          <div className="text-sm text-slate-200 leading-relaxed font-sans whitespace-pre-wrap bg-navy-950 p-5 rounded-xl border border-slate-800">
            {explanation}
          </div>
        </div>
      )}

      {/* Interactive Quiz Canvas */}
      {quizQuestions.length > 0 && !quizResult && (
        <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h3 className="text-base font-bold text-white">Quiz: {topic}</h3>
            <span className="text-xs text-rose-400 font-semibold uppercase">{level}</span>
          </div>

          <div className="space-y-4">
            {quizQuestions.map((q, qIdx) => (
              <div key={q.id} className="p-4 bg-navy-950 rounded-xl border border-slate-800 space-y-3">
                <p className="text-xs font-semibold text-slate-100">
                  {qIdx + 1}. {q.question}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {q.options.map((opt: string, oIdx: number) => {
                    const isSelected = userAnswers[q.id] === oIdx;
                    return (
                      <button
                        key={oIdx}
                        onClick={() => setUserAnswers({ ...userAnswers, [q.id]: oIdx })}
                        className={`text-left p-2.5 rounded-lg text-xs font-medium border transition-all ${
                          isSelected
                            ? "bg-brand-blue/30 border-brand-blue text-white shadow-sm"
                            : "bg-navy-900 border-slate-800 text-slate-300 hover:bg-slate-800"
                        }`}
                      >
                        <span className="font-bold text-slate-400 mr-2">{String.fromCharCode(65 + oIdx)}.</span>
                        {opt}
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          <button
            onClick={handleSubmitQuiz}
            className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-xl text-xs font-semibold shadow-md shadow-emerald-600/30 transition-all flex items-center justify-center gap-2"
          >
            <CheckCircle2 size={16} /> Submit Answers & Get Auto-Graded Feedback
          </button>
        </div>
      )}

      {/* Quiz Results and Revision Plan */}
      {quizResult && (
        <div className="bg-navy-900 border border-slate-800 rounded-2xl p-6 shadow-sm space-y-5">
          <div className="flex items-center justify-between pb-3 border-b border-slate-800">
            <h3 className="text-base font-bold text-white flex items-center gap-2">
              <CheckCircle2 size={18} className="text-emerald-400" /> Quiz Performance Breakdown
            </h3>
            <div className="text-lg font-bold text-brand-cyan">
              {quizResult.score} / {quizResult.total_questions} ({quizResult.percentage}%)
            </div>
          </div>

          {/* Personalized Revision Plan */}
          {quizResult.revision_plan && quizResult.revision_plan.length > 0 && (
            <div className="p-4 bg-navy-950 rounded-xl border border-slate-800 space-y-2">
              <h4 className="text-xs font-bold text-slate-200 uppercase tracking-wider flex items-center gap-2">
                <TrendingUp size={14} className="text-brand-violet" /> Tailored 3-Day Revision Plan
              </h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-2 pt-1">
                {quizResult.revision_plan.map((p: any, idx: number) => (
                  <div key={idx} className="p-3 bg-navy-900 rounded-lg border border-slate-800 text-xs">
                    <span className="font-bold text-brand-cyan">{p.day}: {p.focus}</span>
                    <p className="text-slate-300 mt-1 text-[11px]">{p.task}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Answer Breakdown */}
          {quizResult.answers_log && quizResult.answers_log.length > 0 && (
            <div className="space-y-2">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider">Question-by-Question Review</h4>
              {quizResult.answers_log.map((item: any, idx: number) => (
                <div
                  key={idx}
                  className={`p-3 rounded-xl border text-xs ${
                    item.is_correct
                      ? "bg-emerald-500/5 border-emerald-500/30"
                      : "bg-rose-500/5 border-rose-500/30"
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold text-white">
                    <span>{idx + 1}. {item.question}</span>
                    <span className={item.is_correct ? "text-emerald-400" : "text-rose-400"}>
                      {item.is_correct ? "Correct" : "Incorrect"}
                    </span>
                  </div>
                  {item.explanation && (
                    <p className="text-[11px] text-slate-300 mt-1">{item.explanation}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
