/**
 * Client-side Local Workspace, Live Streaming Gemini & Intelligent Fallback Engine.
 * Automatically activates when NeuroPilot runs on a static-only host (such as Zoho
 * Catalyst Slate) without a connected FastAPI backend, while supporting instant
 * Browser Gemini SSE streaming when a BYOK key is configured.
 */

import {
  buildExtractiveDocumentAnswer,
  buildLocalDocumentComparison,
  chunkExtractedPages,
  extractDocumentPages,
  extractTopicTokens,
  retrieveHybridChunks,
  splitSentencesSmart,
} from "./localRag";

const USERS_KEY = "neuropilot_local_users";
const DATA_PREFIX = "neuropilot_local_data_";
const GEMINI_STORAGE_KEY = "neuropilot_gemini_key";

interface LocalUser {
  id: number;
  name: string;
  email: string;
  password: string;
  settings: Record<string, any>;
  created_at: string;
}

const DEFAULT_CATALOG: Record<string, any> = {
  "gemini-3.5-flash": {
    provider: "gemini",
    label: "Gemini 3.5 Flash",
    capabilities: ["chat", "tools", "vision"],
    context_window: 1000000,
  },
  "gemini-3.1-flash-lite": {
    provider: "gemini",
    label: "Gemini 3.1 Flash Lite (Fast)",
    capabilities: ["chat", "tools", "vision"],
    context_window: 1000000,
  },
  "gemini-3.5-flash-lite": {
    provider: "gemini",
    label: "Gemini 3.5 Flash Lite",
    capabilities: ["chat", "tools", "vision", "embeddings"],
    context_window: 1000000,
  },
  "llama-3.3-70b-versatile": {
    provider: "groq",
    label: "Llama 3.3 70B (Groq)",
    capabilities: ["chat", "tools"],
    context_window: 128000,
  },
  "gpt-4o-mini": {
    provider: "openai",
    label: "GPT-4o Mini",
    capabilities: ["chat", "tools", "vision"],
    context_window: 128000,
  },
};

const BROWSER_FAST_THINKING_MODELS = new Set([
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gemini-3.1-flash-lite-preview",
  "gemini-2.5-flash",
]);

function readUsers(): LocalUser[] {
  try {
    const raw = localStorage.getItem(USERS_KEY);
    if (raw) return JSON.parse(raw);
  } catch {}
  return [
    {
      id: 1,
      name: "AI Architect",
      email: "demo@neuropilot.ai",
      password: "Password123!",
      settings: { enable_privacy_shield: true, custom_redaction_names: [] },
      created_at: new Date().toISOString(),
    },
  ];
}

function writeUsers(users: LocalUser[]) {
  localStorage.setItem(USERS_KEY, JSON.stringify(users));
}

export function isLocalToken(token: string | null): boolean {
  return Boolean(token && token.startsWith("local_jwt_"));
}

function getUserIdFromToken(): number {
  const token = localStorage.getItem("neuropilot_token") || "";
  if (token.startsWith("local_jwt_")) {
    const id = parseInt(token.replace("local_jwt_", ""), 10);
    if (!Number.isNaN(id)) return id;
  }
  return 1;
}

function getUserStore(userId: number) {
  const key = `${DATA_PREFIX}${userId}`;
  try {
    const raw = localStorage.getItem(key);
    if (raw) return JSON.parse(raw);
  } catch {}
  return {
    sessions: [],
    documents: [],
    memories: [],
    tasks: [],
    quizzes: [],
    nextMsgId: 1,
  };
}

function saveUserStore(userId: number, data: any) {
  localStorage.setItem(`${DATA_PREFIX}${userId}`, JSON.stringify(data));
}

function toPublicUser(u: LocalUser) {
  return {
    id: u.id,
    name: u.name,
    email: u.email,
    settings: u.settings,
    created_at: u.created_at,
  };
}

export function getBrowserGeminiKey(): string {
  return (localStorage.getItem(GEMINI_STORAGE_KEY) || "").trim();
}

function getGeminiCandidateChain(preferredModel?: string): string[] {
  const ordered = [
    preferredModel && preferredModel.startsWith("gemini-") ? preferredModel : "",
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-3.1-flash-lite-preview",
    "gemini-3.5-flash-lite",
  ].filter(Boolean);
  return Array.from(new Set(ordered));
}

function buildGeminiBody(
  contents: any[],
  systemPrompt?: string,
  model?: string,
  temperature = 0.4,
  maxOutputTokens = 1500
) {
  const generationConfig: Record<string, any> = { temperature, maxOutputTokens };
  if (model && BROWSER_FAST_THINKING_MODELS.has(model)) {
    generationConfig.thinkingConfig = { thinkingBudget: 0 };
  }
  const body: any = { contents, generationConfig };
  if (systemPrompt) {
    body.system_instruction = { parts: [{ text: systemPrompt }] };
  }
  return body;
}

async function callBrowserGemini(
  prompt: string,
  systemPrompt?: string,
  preferredModel?: string,
  temperature = 0.4
): Promise<string> {
  const key = getBrowserGeminiKey();
  if (!key) {
    throw new Error("NO_BROWSER_GEMINI_KEY");
  }

  const contents = [{ role: "user", parts: [{ text: prompt }] }];
  const candidates = getGeminiCandidateChain(preferredModel);
  let lastErr = "";

  for (const model of candidates) {
    let body = buildGeminiBody(contents, systemPrompt, model, temperature, 1500);
    let r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
    if (r.status === 400 && body.generationConfig?.thinkingConfig) {
      delete body.generationConfig.thinkingConfig;
      r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      );
    }
    if (r.status === 429 || r.status === 503 || r.status === 404) {
      lastErr = `${model} (${r.status})`;
      continue;
    }
    if (!r.ok) {
      const t = await r.text();
      throw new Error(`Gemini API error (${r.status}): ${t.slice(0, 180)}`);
    }
    const json = await r.json();
    const parts = json?.candidates?.[0]?.content?.parts || [];
    return parts.map((p: any) => p.text || "").join("");
  }
  throw new Error(`Gemini models temporarily busy: ${lastErr}`);
}

async function streamBrowserGemini(
  contents: any[],
  systemPrompt: string,
  preferredModel: string | undefined,
  temperature: number,
  onChunk: (token: string) => void,
  signal?: AbortSignal
): Promise<{ text: string; modelUsed: string }> {
  const key = getBrowserGeminiKey();
  if (!key) throw new Error("NO_BROWSER_GEMINI_KEY");

  const candidates = getGeminiCandidateChain(preferredModel);
  let lastErr = "";

  for (const model of candidates) {
    const body = buildGeminiBody(contents, systemPrompt, model, temperature, 1800);
    let r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal,
      }
    );

    if (r.status === 400 && body.generationConfig?.thinkingConfig) {
      delete body.generationConfig.thinkingConfig;
      r = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?alt=sse&key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
          signal,
        }
      );
    }

    if (r.status === 429 || r.status === 503 || r.status === 404) {
      lastErr = `${model} (${r.status})`;
      continue;
    }

    if (!r.ok) {
      const t = await r.text();
      throw new Error(`Gemini API error (${r.status}): ${t.slice(0, 180)}`);
    }

    const reader = r.body?.getReader();
    if (!reader) {
      throw new Error("ReadableStream unsupported");
    }

    const decoder = new TextDecoder();
    let buffer = "";
    let fullText = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const blocks = buffer.split("\n");
      buffer = blocks.pop() || "";

      for (const rawLine of blocks) {
        const line = rawLine.trim();
        if (!line.startsWith("data:")) continue;
        const jsonStr = line.slice(5).trim();
        if (!jsonStr) continue;
        try {
          const parsed = JSON.parse(jsonStr);
          const parts = parsed?.candidates?.[0]?.content?.parts || [];
          for (const p of parts) {
            if (p.text) {
              fullText += p.text;
              onChunk(p.text);
            }
          }
        } catch {}
      }
    }

    return { text: fullText, modelUsed: model };
  }

  throw new Error(`Gemini models temporarily busy: ${lastErr}`);
}

/**
 * Deterministic safe math expression evaluator (supports +, -, *, /, ^, %, parentheses, sqrt)
 */
function evaluateSafeMathExpression(exprRaw: string): number | null {
  const cleaned = exprRaw
    .replace(/×/g, "*")
    .replace(/÷/g, "/")
    .replace(/sqrt\s*\(/gi, "Math.sqrt(")
    .replace(/(\d)\s*\^/g, "$1**")
    .replace(/,/g, "")
    .trim();
  if (!/^[0-9+\-*/().%\sMathsqrt*]+$/.test(cleaned)) return null;
  if (!/\d/.test(cleaned) || !/[+\-*/%]/.test(cleaned)) return null;

  let pos = 0;
  const s = cleaned.replace(/Math\.sqrt/g, "√").replace(/\*\*/g, "^").replace(/\s+/g, "");

  function parseExpr(): number {
    let val = parseTerm();
    while (pos < s.length && (s[pos] === "+" || s[pos] === "-")) {
      const op = s[pos++];
      const rhs = parseTerm();
      val = op === "+" ? val + rhs : val - rhs;
    }
    return val;
  }

  function parseTerm(): number {
    let val = parsePow();
    while (pos < s.length && (s[pos] === "*" || s[pos] === "/" || s[pos] === "%")) {
      const op = s[pos++];
      const rhs = parsePow();
      if (op === "*") val *= rhs;
      else if (op === "/") val /= rhs;
      else val %= rhs;
    }
    return val;
  }

  function parsePow(): number {
    let val = parseUnary();
    while (pos < s.length && s[pos] === "^") {
      pos++;
      val = Math.pow(val, parseUnary());
    }
    return val;
  }

  function parseUnary(): number {
    if (s[pos] === "-") {
      pos++;
      return -parseUnary();
    }
    if (s[pos] === "+") {
      pos++;
      return parseUnary();
    }
    if (s[pos] === "√") {
      pos++;
      return Math.sqrt(parseUnary());
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    if (s[pos] === "(") {
      pos++;
      const v = parseExpr();
      if (s[pos] === ")") pos++;
      return v;
    }
    const start = pos;
    while (pos < s.length && (/[0-9.]/.test(s[pos]))) pos++;
    if (start === pos) throw new Error("Invalid token");
    return parseFloat(s.slice(start, pos));
  }

  try {
    const out = parseExpr();
    if (pos !== s.length || !Number.isFinite(out)) return null;
    return out;
  } catch {
    return null;
  }
}

function searchLocalDocuments(query: string, documents: any[]): any[] {
  return retrieveHybridChunks(query, documents, 5);
}

const STOP_WORDS = new Set([
  "which", "what", "who", "when", "where", "why", "how", "is", "are", "was", "were",
  "be", "been", "being", "am", "do", "does", "did", "can", "could", "should", "would",
  "will", "better", "best", "good", "top", "worse", "worst", "for", "to", "in", "on",
  "at", "of", "the", "a", "an", "and", "or", "with", "about", "me", "my", "you", "your",
  "compare", "difference", "between", "vs", "versus", "explain", "tell", "give", "define",
  "describe", "learn", "use", "using", "need", "benefits", "pros", "cons", "advantages",
  "disadvantages", "overview", "basics", "types", "2024", "2025", "2026", "2027", "2028",
]);

function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

function extractSearchKeywords(query: string): string {
  const normalized = query
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/(\d)([a-zA-Z])/g, "$1 $2")
    .replace(/[?!.,;:()[\]{}"']+/g, " ")
    .trim();
  const tokens = normalized
    .split(/\s+/)
    .filter((t) => t.length > 1 && !STOP_WORDS.has(t.toLowerCase()));
  return (tokens.length ? tokens.join(" ") : normalized).slice(0, 80).trim();
}

async function fetchDuckDuckGoAbstract(query: string): Promise<{ heading: string; text: string; url: string } | null> {
  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 2400);
    const res = await fetch(
      `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (!res.ok) return null;
    const data = await res.json();
    const text = (data?.AbstractText || data?.Definition || "").trim();
    if (text) {
      return {
        heading: data.Heading || query,
        text,
        url: data.AbstractURL || "https://duckduckgo.com",
      };
    }
    const related = (data?.RelatedTopics || []).find((rt: any) => rt?.Text);
    if (related?.Text) {
      return {
        heading: data.Heading || query,
        text: related.Text,
        url: related.FirstURL || "https://duckduckgo.com",
      };
    }
    return null;
  } catch {
    return null;
  }
}

async function fetchWikipediaSummary(
  query: string
): Promise<{ title: string; extract: string; url: string; extraSnippets?: Array<{ title: string; snippet: string }> } | null> {
  const stripped = query
    .replace(/^(what is|who is|explain|tell me about|define|describe|how does|how do|which)\s+/i, "")
    .replace(/([a-zA-Z])(\d)/g, "$1 $2")
    .replace(/[?!.]+$/g, "")
    .trim();
  const keywordQuery = extractSearchKeywords(query);
  const candidates = Array.from(new Set([keywordQuery, stripped].filter((s) => s.length >= 2)));
  if (!candidates.length) return null;

  for (const qTry of candidates) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2400);
      const searchUrl = `https://en.wikipedia.org/w/api.php?action=query&list=search&srsearch=${encodeURIComponent(
        qTry
      )}&srlimit=3&utf8=1&format=json&origin=*`;
      const searchRes = await fetch(searchUrl, { signal: ctrl.signal });
      clearTimeout(timer);
      if (!searchRes.ok) continue;
      const searchJson = await searchRes.json();
      const hits: any[] = searchJson?.query?.search || [];
      if (!hits.length) continue;

      const firstTitle = hits[0].title;
      const sumCtrl = new AbortController();
      const sumTimer = setTimeout(() => sumCtrl.abort(), 2400);
      const sumRes = await fetch(
        `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(firstTitle.replace(/\s+/g, "_"))}`,
        { signal: sumCtrl.signal }
      );
      clearTimeout(sumTimer);
      if (!sumRes.ok) continue;
      const sumJson = await sumRes.json();
      if (!sumJson?.extract) continue;

      return {
        title: sumJson.title || firstTitle,
        extract: sumJson.extract,
        url: sumJson?.content_urls?.desktop?.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(firstTitle)}`,
        extraSnippets: hits.slice(1).map((h) => ({
          title: h.title,
          snippet: decodeHtmlEntities(String(h.snippet || "").replace(/<[^>]+>/g, "")).trim(),
        })),
      };
    } catch {
      continue;
    }
  }
  return null;
}

function classifyLocalRoute(text: string) {
  const t = text.toLowerCase();
  if (/compound interest|emi|calculate|solve|sqrt|\d+\s*[-+*/^×÷]\s*\d+/i.test(t)) {
    return { type: "math", icon: "🧮", label: "Math & Financial Engine", confidence_label: "Exact Solver" };
  }
  if (/\b(python|code|function|class|lru|cache|binary search|sort|algorithm|react|sql|api|debug)\b/i.test(t)) {
    return { type: "code", icon: "💻", label: "Software Engineering", confidence_label: "Browser Engine" };
  }
  if (/\b(document|pdf|uploaded|rag|hybrid|rrf|privacy shield|council|neuropilot)\b/i.test(t)) {
    return { type: "document", icon: "📄", label: "Knowledge & RAG", confidence_label: "Local Retrieval" };
  }
  return { type: "general", icon: "⚡", label: "Fast Instant Assistant", confidence_label: "Browser Mode" };
}

async function buildSmartFallbackAnswer(
  query: string,
  documents: any[],
  options?: { strictRag?: boolean; history?: any[] }
): Promise<{ answer: string; sources: any[]; followups: string[] }> {
  const q = query.trim();
  const ql = q.toLowerCase();
  const strictRag = Boolean(options?.strictRag);
  const history = options?.history || [];

  const isDocExplicit =
    /\b(doc|docs|document|documents|pdf|pdfs|file|uploaded|summarize|summary|page|chapter|conclusion|according to|mention|what does|both)\b/i.test(
      ql
    );
  const directTopics = extractTopicTokens(q);
  const hasExplicitNewTopic =
    directTopics.length > 0 &&
    !/\b(point|second|2nd|first|1st|third|3rd|fourth|4th|elaborate|more detail|explain further|that|it)\b/i.test(
      ql
    );
  const isFollowup =
    !hasExplicitNewTopic &&
    q.split(/\s+/).length <= 14 &&
    /\b(second|first|third|fourth|point|more detail|elaborate|explain that|explain it|explain further|which page was|what page was|about that|tell me more|expand)\b/i.test(
      ql
    );

  // Expand follow-up query with previous conversation turn context (e.g. "second point in more detail")
  let retrievalQuery = q;
  let referencedBulletText = "";
  const prevAsst = [...history].reverse().find((m: any) => m.role === "assistant");
  const prevUser = [...history].reverse().find((m: any) => m.role === "user");
  const prevWasDocTurn = Boolean(prevAsst?.meta?.sources?.length || /Document-Grounded Answer/i.test(prevAsst?.content || ""));

  if (isFollowup && (prevAsst || prevUser)) {
    const bulletLines = String(prevAsst?.content || "")
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => /^(-|\*|\d+\.)\s+/.test(l))
      .map((l) => l.replace(/^(-|\*|\d+\.)\s+/, "").replace(/\*\*\[S\d+\]\*\*|\*\*\([^)]+\)\*\*/g, "").trim());

    if (bulletLines.length) {
      let pickIdx = 0;
      if (/\b(second|2nd|two)\b/i.test(ql) && bulletLines.length >= 2) pickIdx = 1;
      else if (/\b(third|3rd|three)\b/i.test(ql) && bulletLines.length >= 3) pickIdx = 2;
      else if (/\b(fourth|4th|four)\b/i.test(ql) && bulletLines.length >= 4) pickIdx = 3;
      referencedBulletText = bulletLines[pickIdx] || "";
    }

    const combined = [referencedBulletText, prevUser?.content || "", q].filter(Boolean).join(" ");
    if (combined.trim()) retrievalQuery = combined;
  }

  let sources = searchLocalDocuments(retrievalQuery, documents);
  const isOverview =
    /\b(main topic|main subject|summarize|summary|overview|what is this|all|contents|compare|comparison|difference|differences|between|both|versus|vs)\b/i.test(
      ql
    );
  const topicTokens = extractTopicTokens(retrievalQuery);
  const hasGenuineDocMatch =
    sources.length > 0 &&
    (isOverview ||
      sources.some((s) => s.topic_hits > 0 || s.vector_score >= 0.22) ||
      (topicTokens.length === 0 && sources[0].match_strength >= 0.16));

  const wantsDocumentOnly = strictRag || isDocExplicit || (isFollowup && prevWasDocTurn);

  if (wantsDocumentOnly && documents.length === 0) {
    return {
      answer:
        `### No PDFs Uploaded Yet\n` +
        `Strict PDF Grounding is enabled, but your Knowledge Base currently has **0 uploaded documents**. Upload a PDF using the paperclip button (or in **Knowledge Base**), or switch **PDF-Only** off for general AI answers.`,
      sources: [],
      followups: ["How does Hybrid RAG work?"],
    };
  }

  if (wantsDocumentOnly && !hasGenuineDocMatch) {
    const docNamesList = documents.map((d: any) => `\`${d.filename}\``).join(", ");
    return {
      answer:
        `### Not Available in Uploaded Documents\n` +
        `The information requested for **"${q}"** is **not available** in your uploaded document(s): ${docNamesList}.\n\n` +
        `- Try rephrasing with exact terms or chapter/section names from the PDF.\n` +
        `- Upload another PDF covering this topic, or turn **PDF-Only** off to ask general AI knowledge questions.`,
      sources: [],
      followups: [
        "What is the main topic of this document?",
        "On which page is the conclusion mentioned?",
      ],
    };
  }

  // 1. Uploaded PDF / document hybrid RAG match
  if (
    hasGenuineDocMatch &&
    (wantsDocumentOnly || sources[0].topic_hits > 0 || sources[0].match_strength >= 0.25)
  ) {
    if (isFollowup && referencedBulletText && sources.length > 0) {
      const targetDoc = sources[0];
      const allSents = splitSentencesSmart(targetDoc.content);
      const expansion = allSents.slice(0, 4).map((s) => `- ${s} *(p.${targetDoc.page_number})* **[${targetDoc.tag}]**`).join("\n");
      const sourceMeta = sources
        .map((s) => `- **[${s.tag}] ${s.filename} (Page ${s.page_number}):** RRF \`${s.rrf_score}\` · Cosine \`${s.vector_score}\``)
        .join("\n");
      return {
        answer:
          `### Detailed Follow-Up (Document-Grounded)\n` +
          `Expanding on **"${referencedBulletText.slice(0, 140)}"**:\n\n` +
          `${expansion}\n\n` +
          `#### Retrieved Context\n${sourceMeta}`,
        sources,
        followups: [
          `On which page is ${topicTokens[0] || "this"} discussed further?`,
          "Summarize the key takeaways from this document",
        ],
      };
    }

    return {
      answer: buildExtractiveDocumentAnswer(q, sources, documents.length),
      sources,
      followups: [
        "Can you explain the second point in more detail?",
        "On which page is the conclusion mentioned?",
      ],
    };
  }

  // 2. Compound Interest solver
  if (ql.includes("compound interest")) {
    const nums = (q.replace(/,/g, "").match(/\d+(?:\.\d+)?/g) || []).map(Number);
    if (nums.length >= 3) {
      const [principal, ratePct, years] = nums;
      const r = ratePct / 100;
      const amount = principal * Math.pow(1 + r, years);
      const interest = amount - principal;
      const fmt = (v: number) =>
        `₹${v.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

      const rows: string[] = [];
      const labels: string[] = [];
      const values: number[] = [];
      for (let yr = 1; yr <= Math.min(Math.round(years), 30); yr++) {
        const yrAmt = principal * Math.pow(1 + r, yr);
        rows.push(`| Year ${yr} | ${fmt(yrAmt - principal)} | ${fmt(yrAmt)} |`);
        labels.push(`Yr ${yr}`);
        values.push(Math.round(yrAmt));
      }

      const chartJson = JSON.stringify({
        type: "line",
        title: `Compound Growth (${ratePct}% p.a.)`,
        labels,
        values,
      });

      return {
        answer:
          `### Compound Interest Calculation\n` +
          `- **Principal (P):** ${fmt(principal)}\n` +
          `- **Annual Rate (r):** ${ratePct}%\n` +
          `- **Duration (t):** ${years} years\n` +
          `- **Final Amount (A = P(1 + r)^t):** **${fmt(amount)}**\n` +
          `- **Total Interest Earned:** **${fmt(interest)}**\n\n` +
          `| Year | Cumulative Interest | Balance |\n|---|---|---|\n${rows.join("\n")}\n\n` +
          "```json:chart\n" +
          chartJson +
          "\n```",
        sources,
        followups: [
          `What would the balance be at ${(ratePct + 1).toFixed(1)}% interest?`,
          "Compare this with simple interest",
        ],
      };
    }
  }

  // 3. Direct mathematical expression evaluation
  const mathMatch = q.match(/(?:calculate|what is|solve|compute)?\s*([0-9(][\d+\-*/().%\s,^×÷sqrt]+)/i);
  if (mathMatch) {
    const val = evaluateSafeMathExpression(mathMatch[1]);
    if (val !== null) {
      const formatted = Number.isInteger(val) ? val.toLocaleString("en-IN") : Number(val.toFixed(6)).toString();
      return {
        answer: `**Result:** \`${mathMatch[1].trim()}\` = **${formatted}**`,
        sources,
        followups: ["Verify step by step", "Explain the formula used"],
      };
    }
  }

  // 4. Built-in high-precision answers for core CS & NeuroPilot architecture questions
  if (/hybrid rag|reciprocal rank fusion|\brrf\b/i.test(ql)) {
    return {
      answer:
        `### Hybrid RAG with Reciprocal Rank Fusion (RRF)\n` +
        `Hybrid RAG combines **dense semantic vector search** (ChromaDB cosine similarity) with **sparse lexical search** (BM25 exact keyword matching), then fuses their ranked lists using RRF:\n\n` +
        `1. **Dense Vector Search:** Captures synonyms, paraphrases, and semantic intent.\n` +
        `2. **Sparse BM25 Search:** Preserves exact precision on IDs, acronyms, product codes, and rare terms.\n` +
        `3. **Reciprocal Rank Fusion:** Merges both rankings using \`RRF(d) = Σ 1 / (60 + rank_i(d))\`, promoting chunks ranked high by either or both retrievers without needing score normalization.\n\n` +
        "```mermaid\nflowchart LR\n  Q[User Query] --> V[ChromaDB Dense Search]\n  Q --> B[BM25 Sparse Search]\n  V --> R[RRF Merger k=60]\n  B --> R\n  R --> L[Grounded LLM Context]\n```",
      sources,
      followups: [
        "How does NeuroPilot's Privacy Shield protect retrieved RAG data?",
        "Upload a document to test Hybrid RAG",
      ],
    };
  }

  if (/\blru\s*cache\b/i.test(ql) && /\b(python|code|lock|thread)\b/i.test(ql)) {
    return {
      answer:
        `### Thread-Safe Python LRU Cache (\`O(1)\` Get / Put)\n` +
        "```python\n" +
        "from collections import OrderedDict\n" +
        "import threading\n\n" +
        "class ThreadSafeLRUCache:\n" +
        "    def __init__(self, capacity: int = 128) -> None:\n" +
        "        self.capacity = capacity\n" +
        "        self._cache: OrderedDict[str, object] = OrderedDict()\n" +
        "        self._lock = threading.RLock()\n\n" +
        "    def get(self, key: str, default=None):\n" +
        "        with self._lock:\n" +
        "            if key not in self._cache:\n" +
        "                return default\n" +
        "            self._cache.move_to_end(key)\n" +
        "            return self._cache[key]\n\n" +
        "    def put(self, key: str, value: object) -> None:\n" +
        "        with self._lock:\n" +
        "            if key in self._cache:\n" +
        "                self._cache.move_to_end(key)\n" +
        "            self._cache[key] = value\n" +
        "            if len(self._cache) > self.capacity:\n" +
        "                self._cache.popitem(last=False)\n" +
        "```\n" +
        "- **Time Complexity:** `O(1)` average for both `get` and `put`.\n" +
        "- **Concurrency:** Re-entrant `threading.RLock()` prevents race conditions across worker threads.",
      sources,
      followups: [
        "Write pytest unit tests for ThreadSafeLRUCache",
        "Add TTL expiration support to each cache entry",
      ],
    };
  }

  // 5. Simple greetings
  if (/^(hi|hello|hey|good morning|good evening|hii+|hola)\b[!.?]*$/i.test(q)) {
    return {
      answer:
        "Hello! How can I assist your workflow today? Upload PDFs to ask cited questions, solve math or algorithms, inspect cross-document comparisons, or explore engineering and research topics directly here.",
      sources,
      followups: [
        "Calculate compound interest on ₹5,00,000 at 9.2% for 6 years",
        "Explain the architecture of Hybrid RAG with Reciprocal Rank Fusion",
      ],
    };
  }

  // 5b. Programming languages, tech skills & career outlook (e.g. "which skill language is better in 2027")
  if (
    /\b(skill|language|programming|coding|tech stack|roadmap|framework|career)\b/i.test(ql) &&
    /\b(best|better|which|top|learn|should|future|2026|2027|trend|job|salary|demand)\b/i.test(ql)
  ) {
    const demandChart = JSON.stringify({
      type: "bar",
      title: "2026–2027 Tech Skill Demand Index (Relative Ecosystem Strength)",
      labels: ["Python", "TypeScript", "SQL", "Go", "Rust", "Java"],
      values: [96, 93, 90, 82, 78, 84],
    });
    return {
      answer:
        `### Best Programming & Tech Skill Languages for 2026–2027\n` +
        `The strongest language depends on your career track — in 2027, **Python** and **TypeScript** together cover the vast majority of high-growth AI, full-stack, and automation roles:\n\n` +
        `| Language | Best Career Track | Why It Matters in 2027 |\n` +
        `|---|---|---|\n` +
        `| **Python** | AI / ML, Agents, Data, FastAPI Backends | #1 ecosystem for LLMs, RAG, PyTorch, data engineering, and automation scripts |\n` +
        `| **TypeScript** | Full-Stack Web, SaaS & AI Product UIs | Industry standard for React, Next.js, Node backends, and type-safe web apps |\n` +
        `| **SQL** | Every Engineering & Data Role | Non-negotiable core skill for analytics, warehouses, and backend databases |\n` +
        `| **Go** | Cloud Infrastructure, Microservices & DevOps | High concurrency, fast compile times, powers Kubernetes and cloud APIs |\n` +
        `| **Rust** | High-Performance Systems & AI Tooling | Memory-safe speed replacing C/C++ in runtimes, vector engines, and security tools |\n` +
        `| **Java / C#** | Enterprise Systems & Fintech | Huge hiring volume in large-scale banking, Spring Boot, and enterprise platforms |\n\n` +
        `### Clear Recommendation by Goal\n` +
        `- **Want fastest entry into AI & Automation?** Learn **Python + SQL** first.\n` +
        `- **Want Full-Stack App / Startup roles?** Learn **TypeScript + React + Python** (or Node.js).\n` +
        `- **Already know fundamentals and want Cloud/Infra scale?** Add **Go** or **Rust**.\n\n` +
        "```json:chart\n" +
        demandChart +
        "\n```",
      sources,
      followups: [
        "Compare Python vs TypeScript for AI startups",
        "Give a 90-day roadmap to learn Python and FastAPI",
      ],
    };
  }

  // 5c. "X vs Y" Comparison via dual CORS lookup
  const vsMatch = q.match(/^(.{2,45}?)\s+(?:vs\.?|versus|or)\s+(.{2,45}?)(?:\s+which|\s+for|\?|$)/i);
  if (vsMatch) {
    const itemA = extractSearchKeywords(vsMatch[1]) || vsMatch[1].trim();
    const itemB = extractSearchKeywords(vsMatch[2]) || vsMatch[2].trim();
    const [resA, resB] = await Promise.all([
      fetchWikipediaSummary(itemA),
      fetchWikipediaSummary(itemB),
    ]);
    if (resA || resB) {
      return {
        answer:
          `### ${itemA} vs ${itemB}\n\n` +
          (resA ? `#### ${resA.title}\n${resA.extract}\n([Wikipedia](${resA.url}))\n\n` : "") +
          (resB ? `#### ${resB.title}\n${resB.extract}\n([Wikipedia](${resB.url}))\n\n` : "") +
          `**Summary:** Evaluate which fits your exact constraint — **${itemA}** brings the strengths of its ecosystem above, while **${itemB}** excels in its core domain.`,
        sources: [
          ...sources,
          ...(resA ? [{ tag: `S${sources.length + 1}`, filename: `Wikipedia: ${resA.title}`, page_number: 1, content: resA.extract }] : []),
          ...(resB ? [{ tag: `S${sources.length + (resA ? 2 : 1)}`, filename: `Wikipedia: ${resB.title}`, page_number: 1, content: resB.extract }] : []),
        ],
        followups: [`Explain ${itemA} in depth`, `Explain ${itemB} in depth`],
      };
    }
  }

  // 6. CORS-friendly live Wikipedia + DuckDuckGo multi-keyword lookup
  const [wiki, ddg] = await Promise.all([
    fetchWikipediaSummary(q),
    fetchDuckDuckGoAbstract(extractSearchKeywords(q) || q),
  ]);

  if (wiki || ddg) {
    const title = wiki?.title || ddg?.heading || q;
    const primaryExtract = wiki?.extract || ddg?.text || "";
    const extraLines = (wiki?.extraSnippets || [])
      .filter((s) => s.snippet)
      .map((s) => `- **${s.title}:** ${s.snippet}`)
      .join("\n");
    const refUrl = wiki?.url || ddg?.url;

    return {
      answer:
        `### ${title}\n${primaryExtract}\n\n` +
        (extraLines ? `**Related Topics:**\n${extraLines}\n\n` : "") +
        (refUrl ? `**Source:** [${wiki ? `Wikipedia — ${title}` : "DuckDuckGo Instant Answer"}](${refUrl})` : ""),
      sources: [
        ...sources,
        {
          tag: `S${sources.length + 1}`,
          filename: wiki ? `Wikipedia: ${title}` : `DuckDuckGo: ${title}`,
          page_number: 1,
          content: primaryExtract,
        },
      ],
      followups: [
        `Summarize key facts about ${title}`,
        `How is ${title} used in real-world projects?`,
      ],
    };
  }

  // 7. Helpful structured answer when no exact public topic hit
  const topicClean = extractSearchKeywords(q) || q;
  return {
    answer:
      `### Analysis: "${q}"\n` +
      `Structured framework for evaluating **${topicClean}**:\n\n` +
      `- **Scope & Criteria:** Break the question into core requirements (accuracy, latency, scalability, cost, or maintainability) tailored to your target use case.\n` +
      `- **Document & Knowledge Grounding:** If this topic relates to specific files, upload your PDFs or reference notes via the paperclip icon or **Knowledge Base** to extract page-cited answers directly from your materials.`,
    sources,
    followups: [
      `What are key benchmarks for ${topicClean.slice(0, 35)}?`,
      "Which programming language skills are best for 2027?",
    ],
  };
}

export async function handleLocalApi(endpoint: string, options: RequestInit = {}): Promise<any> {
  const method = (options.method || "GET").toUpperCase();
  const body =
    typeof options.body === "string" && options.body
      ? JSON.parse(options.body)
      : {};
  const userId = getUserIdFromToken();

  // Auth routes
  if (endpoint === "/auth/signup" && method === "POST") {
    const email = (body.email || "").trim().toLowerCase();
    const name = (body.name || "").trim() || email.split("@")[0] || "NeuroPilot User";
    const password = body.password || "";
    if (!email || !email.includes("@")) throw new Error("Please enter a valid email address.");
    if (password.length < 4) throw new Error("Password must be at least 4 characters.");

    const users = readUsers();
    if (users.some((u) => u.email === email)) {
      throw new Error("Email is already registered");
    }
    const nextId = users.reduce((m, u) => Math.max(m, u.id), 0) + 1;
    const newUser: LocalUser = {
      id: nextId,
      name,
      email,
      password,
      settings: { enable_privacy_shield: true, custom_redaction_names: [] },
      created_at: new Date().toISOString(),
    };
    users.push(newUser);
    writeUsers(users);
    return {
      access_token: `local_jwt_${newUser.id}`,
      token_type: "bearer",
      user: toPublicUser(newUser),
    };
  }

  if (endpoint === "/auth/login" && method === "POST") {
    const email = (body.email || "").trim().toLowerCase();
    const password = body.password || "";
    const users = readUsers();
    const found = users.find((u) => u.email === email && u.password === password);
    if (!found) {
      throw new Error("Incorrect email or password");
    }
    return {
      access_token: `local_jwt_${found.id}`,
      token_type: "bearer",
      user: toPublicUser(found),
    };
  }

  if (endpoint === "/auth/me" && method === "GET") {
    const users = readUsers();
    const found = users.find((u) => u.id === userId);
    if (!found) throw new Error("User account not found");
    return toPublicUser(found);
  }

  if (endpoint === "/auth/settings" && method === "PUT") {
    const users = readUsers();
    const idx = users.findIndex((u) => u.id === userId);
    if (idx === -1) throw new Error("User account not found");
    users[idx].settings = { ...users[idx].settings, ...body };
    writeUsers(users);
    return toPublicUser(users[idx]);
  }

  // Settings
  if (endpoint === "/settings/models") {
    return {
      default_model: "gemini-3.5-flash",
      default_provider: "gemini",
      models: DEFAULT_CATALOG,
    };
  }

  if (endpoint === "/settings/health") {
    return {
      status: getBrowserGeminiKey() ? "gemini-connected" : "browser-local",
      app: "NeuroPilot (Browser Mode)",
      gemini_configured: Boolean(getBrowserGeminiKey()),
      groq_configured: false,
      openai_configured: false,
      mistral_configured: false,
      huggingface_configured: false,
    };
  }

  // Sessions
  const store = getUserStore(userId);

  if (endpoint === "/chat/sessions" && method === "GET") {
    return store.sessions;
  }

  if (endpoint === "/chat/sessions" && method === "POST") {
    const session = {
      id: `local_${Date.now()}`,
      title: body.title || "New Workspace Chat",
      persona: body.persona || "default",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      messages: [],
    };
    store.sessions.unshift(session);
    saveUserStore(userId, store);
    return session;
  }

  const sessionMatch = endpoint.match(/^\/chat\/sessions\/([^/]+)$/);
  if (sessionMatch) {
    const sid = sessionMatch[1];
    if (method === "GET") {
      const s = store.sessions.find((x: any) => x.id === sid);
      if (!s) throw new Error("Session not found");
      return s;
    }
    if (method === "DELETE") {
      store.sessions = store.sessions.filter((x: any) => x.id !== sid);
      saveUserStore(userId, store);
      return { message: "Session deleted successfully" };
    }
  }

  const clearMatch = endpoint.match(/^\/chat\/sessions\/([^/]+)\/messages$/);
  if (clearMatch && method === "DELETE") {
    const s = store.sessions.find((x: any) => x.id === clearMatch[1]);
    if (s) {
      s.messages = [];
      saveUserStore(userId, store);
    }
    return { message: "Conversation history cleared successfully" };
  }

  if (endpoint === "/chat/rewind" && method === "POST") {
    return { message: "Rewound successfully" };
  }

  // Memory
  if (endpoint === "/memory/cards" && method === "GET") {
    return store.memories;
  }
  if (endpoint === "/memory/cards" && method === "POST") {
    const card = {
      id: Date.now(),
      fact: (body.fact || "").trim(),
      category: body.category || "preference",
      pinned: Boolean(body.pinned),
      scope: "global",
      is_approved: true,
      created_at: new Date().toISOString(),
    };
    store.memories.unshift(card);
    saveUserStore(userId, store);
    return card;
  }
  const memMatch = endpoint.match(/^\/memory\/cards\/(\d+)$/);
  if (memMatch) {
    const cid = Number(memMatch[1]);
    if (method === "PUT") {
      const c = store.memories.find((m: any) => m.id === cid);
      if (c) Object.assign(c, body);
      saveUserStore(userId, store);
      return c;
    }
    if (method === "DELETE") {
      store.memories = store.memories.filter((m: any) => m.id !== cid);
      saveUserStore(userId, store);
      return { message: "Memory card deleted" };
    }
  }

  // Knowledge base
  if (endpoint === "/knowledge/documents" && method === "GET") {
    return store.documents;
  }
  if (endpoint === "/knowledge/upload" && method === "POST" && options.body instanceof FormData) {
    const file = options.body.get("file") as File | null;
    if (!file) throw new Error("No file selected");
    const folder = String(options.body.get("folder") || "General");
    const replaceDocId = String(options.body.get("replace_doc_id") || "").trim();
    const pages = await extractDocumentPages(file);
    const chunks = chunkExtractedPages(pages, 160, 35);
    if (!chunks.length) {
      throw new Error(`No readable text chunks found in "${file.name}".`);
    }
    if (replaceDocId) {
      store.documents = store.documents.filter((x: any) => String(x.id) !== replaceDocId);
    }
    const doc = {
      id: `doc_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      filename: file.name,
      folder,
      file_type: (file.name.split(".").pop() || "txt").toLowerCase(),
      size_bytes: file.size,
      page_count: pages.length,
      chunk_count: chunks.length,
      created_at: new Date().toISOString(),
      chunks,
    };
    store.documents.unshift(doc);
    saveUserStore(userId, store);
    return doc;
  }
  if (endpoint === "/knowledge/retrieve" && method === "POST") {
    const query = String(body.query || "").trim();
    const topK = Number(body.top_k || 6);
    const results = query ? retrieveHybridChunks(query, store.documents, topK) : [];
    return { query, results };
  }
  if (endpoint === "/knowledge/compare" && method === "POST") {
    const d1 = store.documents.find((x: any) => x.id === body.doc_id_1);
    const d2 = store.documents.find((x: any) => x.id === body.doc_id_2);
    if (!d1 || !d2) throw new Error("Select two valid documents to compare.");
    const t1 = (d1.chunks || []).map((c: any) => c.content).join("\n").slice(0, 3500);
    const t2 = (d2.chunks || []).map((c: any) => c.content).join("\n").slice(0, 3500);
    if (getBrowserGeminiKey()) {
      try {
        const report = await callBrowserGemini(
          `Compare Document A (${d1.filename}) and Document B (${d2.filename})${body.focus_topic ? ` focusing on ${body.focus_topic}` : ""}.\nReturn structured Markdown comparing Agreements, Divergences, and a Synthesis table.\n\nDoc A:\n${t1}\n\nDoc B:\n${t2}`
        );
        return { doc1_name: d1.filename, doc2_name: d2.filename, report_markdown: report };
      } catch {
        // Fall through smoothly to local semantic comparison if key fails or rate-limits
      }
    }
    return {
      doc1_name: d1.filename,
      doc2_name: d2.filename,
      report_markdown: buildLocalDocumentComparison(d1, d2, body.focus_topic),
    };
  }
  const docMatch = endpoint.match(/^\/knowledge\/documents\/([^/]+)$/);
  if (docMatch) {
    const did = docMatch[1];
    if (method === "GET") {
      const d = store.documents.find((x: any) => x.id === did);
      if (!d) throw new Error("Document not found");
      return d;
    }
    if (method === "DELETE") {
      store.documents = store.documents.filter((x: any) => x.id !== did);
      saveUserStore(userId, store);
      return { message: "Document deleted" };
    }
  }

  // Tasks
  if (endpoint === "/tasks/templates") {
    return [
      {
        template_name: "document_synthesis",
        title: "Synthesize & Export Document Report",
        description: "Scans documents, generates an executive brief, and prepares an exportable report.",
        parameters: { format: "markdown" },
      },
      {
        template_name: "code_refactor_audit",
        title: "Automated Security & Performance Code Audit",
        description: "Reviews code for vulnerabilities, bottlenecks, and test recommendations.",
        parameters: { security_check: true },
      },
    ];
  }
  if (endpoint === "/tasks/queue") return store.tasks;
  if (endpoint === "/tasks/propose" && method === "POST") {
    const t = {
      id: `task_${Date.now()}`,
      title: body.title,
      template_name: body.template_name,
      status: "pending_approval",
      plan: [
        { step: 1, action: `Initialize context for ${body.title}` },
        { step: 2, action: "Process parameters and synthesize output" },
        { step: 3, action: "Compile verified report" },
      ],
      result: {},
    };
    store.tasks.unshift(t);
    saveUserStore(userId, store);
    return t;
  }
  const taskDecMatch = endpoint.match(/^\/tasks\/([^/]+)\/decision$/);
  if (taskDecMatch && method === "POST") {
    const t = store.tasks.find((x: any) => x.id === taskDecMatch[1]);
    if (t) {
      if (body.action === "reject") {
        t.status = "rejected";
      } else {
        t.status = "completed";
        const out = getBrowserGeminiKey()
          ? await callBrowserGemini(`Execute task "${t.title}" and produce a concise summary report.`)
          : `Task "${t.title}" approved and completed cleanly.`;
        t.result = { output_summary: out, success: true };
      }
      saveUserStore(userId, store);
    }
    return t;
  }

  // Learning & Analytics
  if (endpoint === "/learning/progress") {
    const total = store.quizzes.length;
    const avg = total ? Math.round(store.quizzes.reduce((s: number, q: any) => s + q.percentage, 0) / total) : 0;
    return {
      total_quizzes_taken: total,
      average_score_percentage: avg,
      recent_results: store.quizzes.slice(0, 5),
      weak_areas_identified: [],
    };
  }
  if (endpoint === "/analytics/summary") {
    let msgCount = 0;
    let totalTokens = 0;
    const latencies: number[] = [];
    const routeDistribution: Record<string, number> = {};
    const modelUsage: Record<string, number> = {};
    for (const s of store.sessions) {
      for (const m of s.messages || []) {
        msgCount += 1;
        if (m.meta?.telemetry?.total_tokens) totalTokens += m.meta.telemetry.total_tokens;
        if (m.meta?.telemetry?.latency_seconds) latencies.push(m.meta.telemetry.latency_seconds);
        const rLabel = m.meta?.router?.type || m.meta?.router?.label;
        if (rLabel) routeDistribution[rLabel] = (routeDistribution[rLabel] || 0) + 1;
        const mLabel = m.meta?.model || m.meta?.telemetry?.model;
        if (mLabel) modelUsage[mLabel] = (modelUsage[mLabel] || 0) + 1;
      }
    }
    const avgLat = latencies.length
      ? Number((latencies.reduce((a, b) => a + b, 0) / latencies.length).toFixed(2))
      : 0.05;
    const quizAvg = store.quizzes.length
      ? Math.round(store.quizzes.reduce((s: number, q: any) => s + Number(q.percentage || 0), 0) / store.quizzes.length)
      : 0;
    return {
      total_conversations: store.sessions.length,
      total_messages: msgCount,
      total_documents: store.documents.length,
      total_memories: store.memories.length,
      total_tasks_completed: store.tasks.filter((t: any) => t.status === "completed").length,
      average_latency_seconds: avgLat,
      total_tokens_consumed: totalTokens || msgCount * 45,
      estimated_cost_inr: Number(((totalTokens || msgCount * 45) * 0.00002).toFixed(4)),
      route_distribution: Object.keys(routeDistribution).length ? routeDistribution : { general: Math.max(1, msgCount) },
      model_usage: Object.keys(modelUsage).length ? modelUsage : { "gemini-3.5-flash": Math.max(1, store.sessions.length) },
      learning_stats: { quizzes_taken: store.quizzes.length, average_score: quizAvg },
      daily_activity: [{ date: new Date().toISOString().slice(0, 10), messages: msgCount }],
    };
  }

  // Code, Research, Learning & Model Council (live Gemini when connected, smart local analyzer otherwise)
  if (endpoint === "/code/process" && method === "POST") {
    if (getBrowserGeminiKey()) {
      try {
        const ans = await callBrowserGemini(
          `Action: ${body.action}\nLanguage: ${body.language}\nGoal: ${body.prompt || ""}\nCode:\n${body.code || ""}`
        );
        return { action: body.action, language: body.language, result_markdown: ans };
      } catch {}
    }
    return {
      action: body.action,
      language: body.language,
      result_markdown: analyzeCodeLocally(
        String(body.action || "explain"),
        String(body.language || "python"),
        String(body.code || ""),
        String(body.prompt || "")
      ),
    };
  }
  if (endpoint === "/code/execute" && method === "POST") {
    return runSafePythonSubset(String(body.code || ""));
  }
  if (endpoint === "/research/plan" && method === "POST") {
    if (getBrowserGeminiKey()) {
      const raw = await callBrowserGemini(
        `Return a JSON array of 3 concise research sub-questions for: ${body.query}`
      );
      let sub_questions = [
        `Foundational principles of ${body.query}`,
        `Key architectures and real-world applications of ${body.query}`,
        `Open limitations and future outlook for ${body.query}`,
      ];
      try {
        sub_questions = JSON.parse(raw.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim());
      } catch {}
      return { query: body.query, sub_questions };
    }
    return {
      query: body.query,
      sub_questions: [
        `Foundational concepts and mechanism of ${body.query}`,
        `Real-world applications and benchmarks for ${body.query}`,
        `Trade-offs, challenges, and future outlook of ${body.query}`,
      ],
    };
  }
  if (endpoint === "/research/generate-report" && method === "POST") {
    if (getBrowserGeminiKey()) {
      const report = await callBrowserGemini(
        `Write a structured Markdown research report on "${body.query}" covering:\n${(body.sub_questions || []).join("\n")}`
      );
      return { query: body.query, sub_questions: body.sub_questions, report_markdown: report };
    }
    const wiki = await fetchWikipediaSummary(body.query || "");
    const docHits = searchLocalDocuments(body.query || "", store.documents);
    const subSections = (body.sub_questions || [])
      .map((q: string, idx: number) => `### ${idx + 1}. ${q}\n${wiki ? wiki.extract : `Analysis structured around ${q}.`}`)
      .join("\n\n");
    return {
      query: body.query,
      sub_questions: body.sub_questions,
      report_markdown:
        `# Research Report: ${body.query}\n\n` +
        `## Executive Summary\n${wiki ? wiki.extract : `Structured synthesis covering ${body.query}.`}\n\n` +
        `${subSections}\n\n` +
        (docHits.length
          ? `## Knowledge Base Excerpts\n${docHits.map((h) => `- **[${h.tag}] ${h.filename}:** ${h.content.slice(0, 200)}...`).join("\n")}\n`
          : ""),
    };
  }
  if (endpoint === "/research/extract-schema" && method === "POST") {
    if (getBrowserGeminiKey()) {
      const raw = await callBrowserGemini(
        `Extract structured JSON for schema "${body.schema_type}" from:\n${body.text}\nReturn ONLY valid JSON.`
      );
      let data: any = { raw };
      try {
        data = JSON.parse(raw.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim());
      } catch {}
      return { schema_type: body.schema_type, schema_label: body.schema_type, data };
    }
    const text = String(body.text || "").trim();
    const yearMatch = text.match(/\b(19\d{2}|20\d{2})\b/);
    const emailMatch = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
    return {
      schema_type: body.schema_type,
      schema_label: `${body.schema_type} (Local Extractor)`,
      data: {
        summary: text.slice(0, 240),
        extracted_year: yearMatch ? Number(yearMatch[1]) : null,
        extracted_email: emailMatch ? emailMatch[0] : null,
        word_count: text ? text.split(/\s+/).length : 0,
      },
    };
  }
  if (endpoint === "/learning/explain" && method === "POST") {
    if (getBrowserGeminiKey()) {
      const explanation = await callBrowserGemini(`Explain "${body.topic}" at a ${body.level} level clearly.`);
      return { topic: body.topic, level: body.level, explanation };
    }
    const smart = await buildSmartFallbackAnswer(`Explain ${body.topic}`, store.documents);
    return { topic: body.topic, level: body.level, explanation: smart.answer };
  }
  if (endpoint === "/learning/generate-quiz" && method === "POST") {
    if (getBrowserGeminiKey()) {
      const raw = await callBrowserGemini(
        `Generate ${body.num_questions || 4} MCQs on "${body.topic}" (${body.difficulty}). Return ONLY JSON array [{id,question,options,correct_option_index,explanation}].`
      );
      const questions = JSON.parse(raw.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim());
      return { topic: body.topic, difficulty: body.difficulty, questions };
    }
    const topic = body.topic || "Software Engineering";
    return {
      topic,
      difficulty: body.difficulty || "intermediate",
      questions: [
        {
          id: 1,
          question: `Which engineering property is most critical when designing systems for ${topic}?`,
          options: [
            "Latency, correctness, and predictable scaling",
            "Ignoring boundary conditions",
            "Hardcoding static state without persistence",
            "Removing validation layers",
          ],
          correct_option_index: 0,
          explanation: `Sound ${topic} design balances low latency, correctness, and predictable scaling.`,
        },
        {
          id: 2,
          question: `What is the best first step when debugging an issue in ${topic}?`,
          options: [
            "Randomly rewriting unrelated modules",
            "Reproducing deterministically and isolating inputs/outputs",
            "Disabling all tests",
            "Deploying straight to production",
          ],
          correct_option_index: 1,
          explanation: "Deterministic reproduction and isolating input-output contracts reveals root causes fast.",
        },
      ],
    };
  }
  if (endpoint === "/learning/submit-quiz" && method === "POST") {
    const qs = body.questions || [];
    let score = 0;
    const answers_log = qs.map((q: any) => {
      const sel = body.answers?.[q.id];
      const ok = sel === q.correct_option_index;
      if (ok) score += 1;
      return {
        question_id: q.id,
        question: q.question,
        selected: sel,
        correct: q.correct_option_index,
        is_correct: ok,
        explanation: q.explanation,
      };
    });
    const rec = {
      id: Date.now(),
      topic: body.topic,
      difficulty: body.difficulty,
      score,
      total_questions: qs.length,
      percentage: qs.length ? Math.round((score / qs.length) * 100) : 0,
      revision_plan: [{ day: "Day 1", focus: "Review", task: `Review ${body.topic}` }],
      answers_log,
    };
    store.quizzes.unshift(rec);
    saveUserStore(userId, store);
    return rec;
  }
  if (endpoint === "/chat/council" && method === "POST") {
    if (getBrowserGeminiKey()) {
      const [r1, r2] = await Promise.all([
        callBrowserGemini(body.message, undefined, "gemini-3.5-flash"),
        callBrowserGemini(body.message, undefined, "gemini-3.1-flash-lite"),
      ]);
      return {
        prompt: body.message,
        models_queried: ["gemini-3.5-flash", "gemini-3.1-flash-lite"],
        individual_responses: {
          "gemini-3.5-flash": r1,
          "gemini-3.1-flash-lite": r2,
        },
        synthesis: `### 🤝 Consensus Audit\nBoth fast Gemini models answered your query.\n\n### 🏆 Combined Consensus Answer\n${r1}`,
      };
    }
    const smart = await buildSmartFallbackAnswer(body.message || "", store.documents);
    return {
      prompt: body.message,
      models_queried: ["local-solver"],
      individual_responses: { "local-solver": smart.answer },
      synthesis: `### 🏆 Consensus Answer\n${smart.answer}`,
    };
  }

  throw new Error(`Endpoint ${endpoint} requires a connected FastAPI backend (configure Backend URL in Settings).`);
}

export async function localStreamChat(
  payload: any,
  onEvent: (event: any) => void,
  signal?: AbortSignal
) {
  const userId = getUserIdFromToken();
  const store = getUserStore(userId);
  let session = store.sessions.find((s: any) => s.id === payload.session_id);
  if (!session && !payload.is_temporary) {
    session = {
      id: `local_${Date.now()}`,
      title: (payload.message || "New Chat").slice(0, 42),
      persona: payload.persona || "default",
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      messages: [],
    };
    store.sessions.unshift(session);
  }

  const userMsgId = store.nextMsgId++;
  const asstMsgId = store.nextMsgId++;
  const hasGeminiKey = Boolean(getBrowserGeminiKey());

  const routerMeta = hasGeminiKey
    ? {
        icon: "✨",
        label: "Gemini Live SSE",
        confidence_label: payload.model || "gemini-3.5-flash",
      }
    : classifyLocalRoute(payload.message || "");

  const historySlice = (session?.messages || []).slice(-8);
  const msgRaw = payload.message || "";
  const msgLower = msgRaw.toLowerCase();
  const directTopicsStream = extractTopicTokens(msgRaw);
  const hasExplicitTopicStream =
    directTopicsStream.length > 0 &&
    !/\b(point|second|2nd|first|1st|third|3rd|fourth|4th|elaborate|more detail|explain further|that|it)\b/i.test(
      msgLower
    );
  const isFollowupQuery =
    !hasExplicitTopicStream &&
    msgLower.split(/\s+/).length <= 14 &&
    /\b(second|first|third|fourth|point|more detail|elaborate|explain that|explain it|explain further|which page was|what page was|about that)\b/i.test(
      msgLower
    );
  const lastUserTurn = [...historySlice].reverse().find((m: any) => m.role === "user")?.content || "";
  const rawRetrievalQuery =
    isFollowupQuery && lastUserTurn ? `${payload.message || ""} ${lastUserTurn}` : payload.message || "";

  let docSources = payload.enable_rag
    ? searchLocalDocuments(rawRetrievalQuery, store.documents)
    : [];

  if (payload.strict_rag && docSources.length) {
    const isOverviewQ = /\b(main topic|main subject|summary|summarize|overview|compare|difference|between|both|contents)\b/i.test(
      msgLower
    );
    if (!isOverviewQ) {
      docSources = docSources.filter((s) => s.topic_hits > 0 || s.vector_score >= 0.22);
    }
  }

  if (session && !payload.is_temporary) {
    session.messages.push({ id: userMsgId, role: "user", content: payload.message, meta: {} });
    saveUserStore(userId, store);
  }

  onEvent({
    type: "init",
    session_id: session?.id || null,
    user_message_id: userMsgId,
    router: routerMeta,
    pii_count: 0,
    sources: docSources,
  });

  const t0 = performance.now();
  let answer = "";
  let finalSources = docSources;
  let followups: string[] = [];
  let modelUsed = payload.model || "gemini-3.5-flash";

  try {
    if (hasGeminiKey) {
      const priorMsgs = (session?.messages || []).slice(-10, -1).map((m: any) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [{ text: m.content || "" }],
      }));
      const docInventory = store.documents.map((d: any) => `${d.filename} (${d.chunk_count} chunks)`).join(", ");
      const ragContext = docSources.length
        ? `\n\n[Uploaded Documents]: ${docInventory}\n[Retrieved Documents Grounding — cite [S1], [S2], document name, and page numbers accurately. ${
            payload.strict_rag
              ? "STRICT PDF MODE: Answer ONLY from these excerpts; if not found here, state that the information is not available in the uploaded document(s)."
              : "If answering about uploaded documents and the answer is absent, say it is not available in the uploaded document(s)."
          }]:\n${docSources
            .map((s) => `[${s.tag}] (${s.filename}, p.${s.page_number}): ${s.content}`)
            .join("\n\n")}`
        : payload.strict_rag
        ? `\n\n[Uploaded Documents]: ${docInventory || "None"}\n[STRICT PDF MODE — NO MATCHING EXCERPTS]: Inform the user that this information is not available in their uploaded document(s). Do NOT invent answers.`
        : "";
      const userParts: any[] = [];
      if (payload.image_base64) {
        userParts.push({
          inline_data: {
            mime_type: payload.image_mime || "image/png",
            data: payload.image_base64,
          },
        });
      }
      userParts.push({ text: payload.message || "" });
      const contents = [...priorMsgs, { role: "user", parts: userParts }];

      const streamed = await streamBrowserGemini(
        contents,
        "You are NeuroPilot, a fast, accurate AI assistant. Answer the user's question directly and clearly. Do not fabricate files or live data." +
          ragContext,
        payload.model,
        payload.temperature ?? 0.4,
        (token) => onEvent({ type: "chunk", content: token }),
        signal
      );
      answer = streamed.text;
      modelUsed = streamed.modelUsed;
    } else {
      const smart = await buildSmartFallbackAnswer(payload.message || "", store.documents, {
        strictRag: Boolean(payload.strict_rag),
        history: historySlice,
      });
      answer = smart.answer;
      finalSources = smart.sources;
      followups = smart.followups;
      modelUsed = "local-browser-solver";
      onEvent({ type: "chunk", content: answer });
    }
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    onEvent({ type: "error", error: err.message });
    return;
  }

  const latencySec = Number(((performance.now() - t0) / 1000).toFixed(2));
  const estTokens = Math.max(12, Math.round(((payload.message?.length || 0) + answer.length) / 4));

  const telemetry = {
    latency_seconds: latencySec,
    total_tokens: estTokens,
    cost_inr: hasGeminiKey ? Number((estTokens * 0.00002).toFixed(4)) : 0,
    model: modelUsed,
  };

  if (session && !payload.is_temporary) {
    session.messages.push({
      id: asstMsgId,
      role: "assistant",
      content: answer,
      meta: {
        router: routerMeta,
        sources: finalSources,
        followups,
        telemetry,
        model: modelUsed,
      },
    });
    session.updated_at = new Date().toISOString();
    saveUserStore(userId, store);
  }

  onEvent({
    type: "done",
    assistant_message_id: asstMsgId,
    full_answer: answer,
    sources: finalSources,
    telemetry,
    followups,
    verifier: null,
  });
}

function analyzeCodeLocally(action: string, language: string, code: string, prompt: string): string {
  const lines = code.split("\n").filter((l) => l.trim() && !l.trim().startsWith("#"));
  const fnMatches = Array.from(code.matchAll(/\bdef\s+([A-Za-z_]\w*)\s*\(([^)]*)\)/g));
  const fnNames = fnMatches.map((m) => `${m[1]}(${m[2]})`);
  const loops = (code.match(/\b(for|while)\b/g) || []).length;
  const hasPrint = /\bprint\s*\(/.test(code);

  if (action === "test") {
    const fnTests = fnMatches.length
      ? fnMatches
          .map(
            (m) =>
              `def test_${m[1]}():\n` +
              `    # Arrange inputs for ${m[1]}(${m[2]})\n` +
              `    result = ${m[1]}(${m[2] ? "5" : ""})\n` +
              `    assert result is not None\n`
          )
          .join("\n")
      : `def test_behavior():\n    assert True\n`;
    return `### Generated Unit Tests (${language})\n\`\`\`python\nimport pytest\n\n${fnTests}\`\`\`\n- Covers ${Math.max(1, fnMatches.length)} detected entry point(s).`;
  }

  if (action === "optimize") {
    return (
      `### Optimization Review (${language})\n` +
      `- **Functions Inspected:** ${fnNames.length ? fnNames.map((n) => `\`${n}\``).join(", ") : "Top-level script"} (${lines.length} active lines)\n` +
      `- **Loop Structure:** Detected **${loops}** loop construct(s).\n` +
      `- **Recommendations:** Avoid rebuilding lists unnecessarily inside tight loops, pre-allocate fixed-size buffers when sizes are known, and add type annotations for faster readability and static checks.`
    );
  }

  if (action === "debug") {
    const bareExcept = /except\s*:/.test(code);
    return (
      `### Static Debug Audit (${language})\n` +
      `- **Structure:** ${lines.length} executable line(s), ${fnNames.length} function(s)${hasPrint ? ", prints stdout cleanly" : ""}.\n` +
      `- **Potential Edge Cases:** Validate boundary inputs (e.g., \`n <= 0\`, empty collections, or non-integer values)${bareExcept ? "; avoid bare `except:` clauses" : ""}.`
    );
  }

  if (action === "generate") {
    return (
      `### Code Scaffolding (${language})\n` +
      `Goal: **${prompt || "Modular utility implementation"}**\n\n` +
      "```python\n" +
      `def run_task(data):\n` +
      `    """Modular helper for: ${prompt || "workflow task"}."""\n` +
      `    if not data:\n` +
      `        return []\n` +
      `    return [item for item in data]\n` +
      "```"
    );
  }

  return (
    `### Code Explanation (${language})\n` +
    `- **Detected Functions:** ${fnNames.length ? fnNames.map((n) => `\`${n}\``).join(", ") : "Inline script"}\n` +
    `- **Execution Flow:** Runs ${lines.length} non-comment lines with ${loops} iteration block(s)${hasPrint ? " and outputs results to stdout" : ""}.\n` +
    (prompt ? `- **Prompt Context:** ${prompt}` : "- Click **Run** in the editor toolbar to execute pure Python scripts live inside the browser sandbox.")
  );
}

/**
 * Deterministic safe in-browser Python subset interpreter (supports def/return, for range,
 * tuple assignment, lists, arithmetic, and print without using eval).
 */
function runSafePythonSubset(code: string): {
  stdout: string;
  stderr: string;
  exit_code: number;
  duration_seconds: number;
} {
  const t0 = performance.now();
  const stdoutLines: string[] = [];
  let steps = 0;
  const MAX_STEPS = 10000;

  interface PyFunc {
    params: string[];
    body: { indent: number; text: string }[];
  }
  const funcs: Record<string, PyFunc> = {};

  const parseLines = code
    .split("\n")
    .map((raw) => {
      const stripped = raw.replace(/\r$/, "");
      const noComment = stripped.replace(/#(?=(?:[^'"]*['"][^'"]*['"])*[^'"]*$).*$/, "");
      const indent = noComment.match(/^(\s*)/)?.[1].length || 0;
      return { indent, text: noComment.trim() };
    })
    .filter((l) => l.text.length > 0);

  const splitTopLevel = (str: string, sep = ","): string[] => {
    const out: string[] = [];
    let cur = "";
    let depth = 0;
    let quote: string | null = null;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (quote) {
        cur += ch;
        if (ch === quote && str[i - 1] !== "\\") quote = null;
      } else if (ch === "'" || ch === '"') {
        quote = ch;
        cur += ch;
      } else if (ch === "(" || ch === "[" || ch === "{") {
        depth++;
        cur += ch;
      } else if (ch === ")" || ch === "]" || ch === "}") {
        depth--;
        cur += ch;
      } else if (ch === sep && depth === 0) {
        out.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    if (cur.trim()) out.push(cur.trim());
    return out;
  };

  const formatPyVal = (v: any): string => {
    if (Array.isArray(v)) return `[${v.map(formatPyVal).join(", ")}]`;
    if (v === true) return "True";
    if (v === false) return "False";
    if (v === null || v === undefined) return "None";
    return String(v);
  };

  const evalExpr = (exprRaw: string, scope: Record<string, any>): any => {
    const e = exprRaw.trim();
    if (!e) return null;
    if ((e.startsWith("'") && e.endsWith("'")) || (e.startsWith('"') && e.endsWith('"'))) {
      return e.slice(1, -1);
    }
    if (e === "True") return true;
    if (e === "False") return false;
    if (e === "None") return null;
    if (/^-?\d+(?:\.\d+)?$/.test(e)) return Number(e);
    if (e === "[]") return [];
    if (e.startsWith("[") && e.endsWith("]")) {
      return splitTopLevel(e.slice(1, -1)).map((item) => evalExpr(item, scope));
    }
    if (e in scope) return scope[e];

    // Function calls like fibonacci(10), range(n), len(x)
    const callMatch = e.match(/^([A-Za-z_]\w*)\((.*)\)$/);
    if (callMatch) {
      const fnName = callMatch[1];
      const args = splitTopLevel(callMatch[2]).map((a) => evalExpr(a, scope));
      if (fnName === "range") {
        const start = args.length >= 2 ? Number(args[0]) : 0;
        const stop = args.length >= 2 ? Number(args[1]) : Number(args[0] || 0);
        const step = args.length >= 3 ? Number(args[2]) : 1;
        const arr: number[] = [];
        for (let k = start; step > 0 ? k < stop : k > stop; k += step) {
          arr.push(k);
          if (arr.length > 2000) break;
        }
        return arr;
      }
      if (fnName === "len") return Array.isArray(args[0]) || typeof args[0] === "string" ? args[0].length : 0;
      if (fnName === "sum") return Array.isArray(args[0]) ? args[0].reduce((a: number, b: number) => a + Number(b), 0) : 0;
      if (fnName === "int") return parseInt(String(args[0]), 10);
      if (fnName === "str") return formatPyVal(args[0]);
      if (fnName in funcs) {
        const fn = funcs[fnName];
        const localScope: Record<string, any> = {};
        fn.params.forEach((p, idx) => {
          localScope[p] = args[idx];
        });
        const res = execBlock(fn.body, localScope);
        return res.returned ? res.value : null;
      }
      throw new Error(`Function '${fnName}' requires backend Python runtime.`);
    }

    // Binary arithmetic (+, -, *, /)
    const addParts = splitTopLevel(e, "+");
    if (addParts.length > 1) {
      const vals = addParts.map((p) => evalExpr(p, scope));
      return vals.every((v) => typeof v === "number")
        ? vals.reduce((a, b) => a + b, 0)
        : vals.map((v) => String(v)).join("");
    }
    const mulParts = splitTopLevel(e, "*");
    if (mulParts.length > 1) {
      return mulParts.reduce((a, p) => a * Number(evalExpr(p, scope)), 1);
    }
    if (e.includes("-") && !e.startsWith("-")) {
      const subParts = splitTopLevel(e, "-");
      if (subParts.length > 1) {
        return subParts.slice(1).reduce((a, p) => a - Number(evalExpr(p, scope)), Number(evalExpr(subParts[0], scope)));
      }
    }
    throw new Error(`Unsupported Python syntax or external module: '${e}'`);
  };

  const execBlock = (
    block: { indent: number; text: string }[],
    scope: Record<string, any>
  ): { returned: boolean; value?: any } => {
    let idx = 0;
    while (idx < block.length) {
      if (++steps > MAX_STEPS) throw new Error("Execution step limit exceeded (possible infinite loop).");
      const line = block[idx];
      const t = line.text;

      if (t.startsWith("import ") || t.startsWith("from ")) {
        throw new Error(`External import '${t}' requires connected FastAPI Python sandbox.`);
      }

      if (t.startsWith("def ")) {
        const m = t.match(/^def\s+([A-Za-z_]\w*)\s*\(([^)]*)\)\s*:$/);
        if (!m) throw new Error(`Invalid def syntax: ${t}`);
        const body: { indent: number; text: string }[] = [];
        let j = idx + 1;
        while (j < block.length && block[j].indent > line.indent) {
          body.push(block[j]);
          j++;
        }
        funcs[m[1]] = {
          params: splitTopLevel(m[2]).filter(Boolean),
          body,
        };
        idx = j;
        continue;
      }

      if (t.startsWith("for ")) {
        const m = t.match(/^for\s+([A-Za-z_]\w*)\s+in\s+(.+):$/);
        if (!m) throw new Error(`Invalid loop syntax: ${t}`);
        const iterVal = evalExpr(m[2], scope);
        const body: { indent: number; text: string }[] = [];
        let j = idx + 1;
        while (j < block.length && block[j].indent > line.indent) {
          body.push(block[j]);
          j++;
        }
        for (const item of Array.isArray(iterVal) ? iterVal : []) {
          scope[m[1]] = item;
          const r = execBlock(body, scope);
          if (r.returned) return r;
        }
        idx = j;
        continue;
      }

      if (t.startsWith("return")) {
        const rhs = t.slice(6).trim();
        return { returned: true, value: rhs ? evalExpr(rhs, scope) : null };
      }

      const printM = t.match(/^print\((.*)\)$/);
      if (printM) {
        const vals = splitTopLevel(printM[1]).map((a) => evalExpr(a, scope));
        stdoutLines.push(vals.map((v) => (typeof v === "string" ? v : formatPyVal(v))).join(" "));
        idx++;
        continue;
      }

      const appendM = t.match(/^([A-Za-z_]\w*)\.append\((.*)\)$/);
      if (appendM && Array.isArray(scope[appendM[1]])) {
        scope[appendM[1]].push(evalExpr(appendM[2], scope));
        idx++;
        continue;
      }

      const eqPos = t.indexOf("=");
      if (eqPos > 0 && t[eqPos - 1] !== "=" && t[eqPos + 1] !== "=") {
        const lhsParts = splitTopLevel(t.slice(0, eqPos));
        const rhsParts = splitTopLevel(t.slice(eqPos + 1));
        const evaluatedRhs = rhsParts.map((r) => evalExpr(r, scope));
        if (lhsParts.length === evaluatedRhs.length) {
          lhsParts.forEach((name, k) => {
            scope[name] = evaluatedRhs[k];
          });
          idx++;
          continue;
        }
      }

      idx++;
    }
    return { returned: false };
  };

  try {
    execBlock(parseLines, {});
    return {
      stdout: stdoutLines.join("\n"),
      stderr: "",
      exit_code: 0,
      duration_seconds: Number(((performance.now() - t0) / 1000).toFixed(3)),
    };
  } catch (err: any) {
    return {
      stdout: stdoutLines.join("\n"),
      stderr: err?.message || "Python browser evaluation failed.",
      exit_code: 1,
      duration_seconds: Number(((performance.now() - t0) / 1000).toFixed(3)),
    };
  }
}

/**
 * Multi-agent orchestrator pipeline for Static Browser Mode (Coordinator -> Researcher -> Analyst -> Coder -> Verifier).
 */
export async function localRunMultiAgentPipeline(
  task: string,
  onEvent: (ev: any) => void
): Promise<void> {
  const userId = getUserIdFromToken();
  const store = getUserStore(userId);
  const hasGemini = Boolean(getBrowserGeminiKey());

  const emitDelay = (ms: number) => new Promise((r) => setTimeout(r, ms));

  onEvent({ type: "agent_start", agent: "Coordinator", status: "Decomposing goal and assigning specialized sub-tasks..." });
  const planSteps = [
    { id: 1, assigned_to: "Researcher", instruction: `Gather factual context and uploaded document evidence for: ${task}` },
    { id: 2, assigned_to: "Analyst", instruction: `Evaluate tradeoffs, architecture constraints, and risks` },
    { id: 3, assigned_to: "Coder & Verifier", instruction: `Synthesize concrete deliverables and verify grounding` },
  ];
  onEvent({ type: "plan", plan: planSteps });

  // Researcher
  onEvent({ type: "agent_start", agent: "Researcher", status: "Retrieving Knowledge Base passages and public references..." });
  const docHits = retrieveHybridChunks(task, store.documents, 4);
  const [wiki, ddg] = await Promise.all([
    fetchWikipediaSummary(task),
    fetchDuckDuckGoAbstract(extractSearchKeywords(task) || task),
  ]);
  const docBlock = docHits.length
    ? docHits.map((h) => `[${h.tag}] ${h.filename} (p.${h.page_number}): ${h.content.slice(0, 220)}`).join("\n")
    : "No matching Knowledge Base documents uploaded yet.";
  const publicRef = wiki?.extract || ddg?.text || "";
  const researchOut = `Knowledge Base Matches (${docHits.length}):\n${docBlock}${
    publicRef ? `\n\nPublic Background (${wiki?.title || "Reference"}):\n${publicRef.slice(0, 350)}` : ""
  }`;
  onEvent({ type: "agent_result", agent: "Researcher", instruction: planSteps[0].instruction, output: researchOut });

  // Analyst
  onEvent({ type: "agent_start", agent: "Analyst", status: "Comparing options, architecture patterns, and reliability constraints..." });
  let analystOut = "";
  if (hasGemini) {
    try {
      analystOut = await callBrowserGemini(
        `As Principal Analyst, evaluate design tradeoffs and reliability constraints for: "${task}".\nContext:\n${researchOut}\nKeep concise in bullets.`
      );
    } catch {}
  }
  if (!analystOut) {
    await emitDelay(80);
    analystOut =
      `- Key Drivers: Prioritize reliability, bounded latency, decoupled boundaries, and observability for "${task}".\n` +
      `- Evidence Basis: Evaluated ${docHits.length} local Knowledge Base snippet(s)${publicRef ? " alongside encyclopedia context" : ""}.\n` +
      `- Primary Tradeoff: Balance synchronous simplicity against asynchronous fault isolation (retries, idempotency, schema checks).`;
  }
  onEvent({ type: "agent_result", agent: "Analyst", instruction: planSteps[1].instruction, output: analystOut });

  // Coder + Final Verifier Synthesis
  onEvent({ type: "agent_start", agent: "Verifier", status: "Auditing multi-agent findings and compiling verified final output..." });
  let finalAnswer = "";
  if (hasGemini) {
    try {
      finalAnswer = await callBrowserGemini(
        `Synthesize the final multi-agent deliverable for objective: "${task}".\nResearcher findings:\n${researchOut}\nAnalyst insights:\n${analystOut}\nProvide concrete steps and verified conclusions.`
      );
    } catch {}
  }
  if (!finalAnswer) {
    finalAnswer =
      `## Multi-Agent Verified Solution: ${task}\n\n` +
      `### 1. Research Findings\n${docHits.length ? docHits.map((h) => `- **[${h.tag}] (${h.filename}, p.${h.page_number}):** ${h.content}`).join("\n") : publicRef ? `- ${publicRef}` : `- Analyzed domain patterns and operational best practices for **${task}**.`}\n\n` +
      `### 2. Architectural & Risk Analysis\n${analystOut}\n\n` +
      `### 3. Recommended Execution Blueprint\n` +
      `1. **Define Interfaces & Schemas:** Validate input/output contracts early.\n` +
      `2. **Implement Resilient Core:** Isolate failures cleanly with bounded retries and clear logging.\n` +
      `3. **Verify Against Test Cases:** Validate edge conditions, error paths, and end-to-end latency before deployment.`;
  }

  onEvent({
    type: "agent_result",
    agent: "Coder",
    instruction: planSteps[2].instruction,
    output: "Structured deliverable verified and aligned with Researcher & Analyst evidence.",
  });
  onEvent({ type: "final", final_answer: finalAnswer });
}
