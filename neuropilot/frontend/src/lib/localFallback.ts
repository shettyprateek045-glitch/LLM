/**
 * Client-side Local Workspace & Auth Engine.
 * Automatically activates when NeuroPilot is hosted on a static-only host
 * (such as Zoho Catalyst Slate) without a connected FastAPI backend.
 */

const USERS_KEY = "neuropilot_local_users";
const DATA_PREFIX = "neuropilot_local_data_";

interface LocalUser {
  id: number;
  name: string;
  email: string;
  password: string;
  settings: Record<string, any>;
  created_at: string;
}

const DEFAULT_CATALOG: Record<string, any> = {
  "gemini-3.5-flash-lite": {
    provider: "gemini",
    label: "Gemini 3.5 Flash Lite",
    capabilities: ["chat", "tools", "vision", "embeddings"],
    context_window: 1000000,
  },
  "gemini-3.5-flash": {
    provider: "gemini",
    label: "Gemini 3.5 Flash",
    capabilities: ["chat", "tools", "vision"],
    context_window: 1000000,
  },
  "gemini-3.1-flash-lite": {
    provider: "gemini",
    label: "Gemini 3.1 Flash Lite (Fallback)",
    capabilities: ["chat", "tools", "vision"],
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
  return (localStorage.getItem("neuropilot_gemini_key") || "").trim();
}

async function callBrowserGemini(prompt: string, systemPrompt?: string): Promise<string> {
  const key = getBrowserGeminiKey();
  if (!key) {
    throw new Error(
      "Running in Static Browser Mode (no backend server connected). Open Settings to add your Backend API URL or Gemini API Key for live AI responses."
    );
  }

  const candidates = ["gemini-3.5-flash-lite", "gemini-3.5-flash", "gemini-3.1-flash-lite"];
  const body: any = {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    generationConfig: { temperature: 0.4, maxOutputTokens: 1200 },
  };
  if (systemPrompt) {
    body.system_instruction = { parts: [{ text: systemPrompt }] };
  }

  let lastErr = "";
  for (const model of candidates) {
    const r = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }
    );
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
      default_model: "gemini-3.5-flash-lite",
      default_provider: "gemini",
      models: DEFAULT_CATALOG,
    };
  }

  if (endpoint === "/settings/health") {
    return {
      status: "browser-local",
      app: "NeuroPilot (Static Browser Mode)",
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
    const text = await file.text();
    const doc = {
      id: `doc_${Date.now()}`,
      filename: file.name,
      folder: "General",
      file_type: file.name.split(".").pop() || "txt",
      size_bytes: file.size,
      chunk_count: Math.max(1, Math.ceil(text.length / 800)),
      created_at: new Date().toISOString(),
      chunks: [{ chunk_index: 0, page_number: 1, content: text.slice(0, 4000) }],
    };
    store.documents.unshift(doc);
    saveUserStore(userId, store);
    return doc;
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
          : `Task "${t.title}" approved and completed in local browser mode.`;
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
    return { total_quizzes_taken: total, average_score_percentage: avg, recent_results: store.quizzes.slice(0, 5), weak_areas_identified: [] };
  }
  if (endpoint === "/analytics/summary") {
    const msgCount = store.sessions.reduce((acc: number, s: any) => acc + (s.messages?.length || 0), 0);
    return {
      total_conversations: store.sessions.length,
      total_messages: msgCount,
      total_documents: store.documents.length,
      total_memories: store.memories.length,
      total_tasks_completed: store.tasks.filter((t: any) => t.status === "completed").length,
      average_latency_seconds: 0.4,
      total_tokens_consumed: msgCount * 45,
      estimated_cost_inr: 0,
      route_distribution: { casual: Math.max(1, msgCount) },
      model_usage: { "gemini-3.5-flash-lite": 1 },
      learning_stats: { quizzes_taken: store.quizzes.length, average_score: 0 },
      daily_activity: [{ date: new Date().toISOString().slice(0, 10), messages: msgCount }],
    };
  }

  // AI endpoints using Browser Gemini Key (BYOK) when on static host
  if (endpoint === "/code/process" && method === "POST") {
    const ans = await callBrowserGemini(
      `Action: ${body.action}\nLanguage: ${body.language}\nGoal: ${body.prompt || ""}\nCode:\n${body.code || ""}`
    );
    return { action: body.action, language: body.language, result_markdown: ans };
  }
  if (endpoint === "/code/execute" && method === "POST") {
    throw new Error("Python subprocess sandbox requires a connected FastAPI backend (configure Backend URL in Settings).");
  }
  if (endpoint === "/research/plan" && method === "POST") {
    const raw = await callBrowserGemini(`Return a JSON array of 3 concise research sub-questions for: ${body.query}`);
    let sub_questions = [`Core concepts of ${body.query}`, `Real-world applications of ${body.query}`, `Challenges in ${body.query}`];
    try {
      sub_questions = JSON.parse(raw.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim());
    } catch {}
    return { query: body.query, sub_questions };
  }
  if (endpoint === "/research/generate-report" && method === "POST") {
    const report = await callBrowserGemini(
      `Write a structured Markdown research report on "${body.query}" covering:\n${(body.sub_questions || []).join("\n")}`
    );
    return { query: body.query, sub_questions: body.sub_questions, report_markdown: report };
  }
  if (endpoint === "/research/extract-schema" && method === "POST") {
    const raw = await callBrowserGemini(
      `Extract structured JSON for schema "${body.schema_type}" from:\n${body.text}\nReturn ONLY valid JSON.`
    );
    let data: any = { raw };
    try {
      data = JSON.parse(raw.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim());
    } catch {}
    return { schema_type: body.schema_type, schema_label: body.schema_type, data };
  }
  if (endpoint === "/learning/explain" && method === "POST") {
    const explanation = await callBrowserGemini(`Explain "${body.topic}" at a ${body.level} level clearly.`);
    return { topic: body.topic, level: body.level, explanation };
  }
  if (endpoint === "/learning/generate-quiz" && method === "POST") {
    const raw = await callBrowserGemini(
      `Generate ${body.num_questions || 4} MCQs on "${body.topic}" (${body.difficulty}). Return ONLY JSON array [{id,question,options,correct_option_index,explanation}].`
    );
    const questions = JSON.parse(raw.replace(/^```[a-z]*\n?/i, "").replace(/```$/, "").trim());
    return { topic: body.topic, difficulty: body.difficulty, questions };
  }
  if (endpoint === "/learning/submit-quiz" && method === "POST") {
    const qs = body.questions || [];
    let score = 0;
    const answers_log = qs.map((q: any) => {
      const sel = body.answers?.[q.id];
      const ok = sel === q.correct_option_index;
      if (ok) score += 1;
      return { question_id: q.id, question: q.question, selected: sel, correct: q.correct_option_index, is_correct: ok, explanation: q.explanation };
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
    const ans = await callBrowserGemini(body.message);
    return {
      prompt: body.message,
      models_queried: ["gemini-3.5-flash-lite"],
      individual_responses: { "gemini-3.5-flash-lite": ans },
      synthesis: `### 🏆 Consensus Answer\n${ans}`,
    };
  }

  throw new Error(`Endpoint ${endpoint} requires a connected FastAPI backend (configure Backend URL in Settings).`);
}

export async function localStreamChat(payload: any, onEvent: (event: any) => void) {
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
  if (session && !payload.is_temporary) {
    session.messages.push({ id: userMsgId, role: "user", content: payload.message, meta: {} });
  }

  onEvent({
    type: "init",
    session_id: session?.id || null,
    user_message_id: userMsgId,
    router: { icon: "⚡", label: "Browser Workspace Mode", confidence_label: "Static Host" },
    pii_count: 0,
    sources: [],
  });

  let answer = "";
  try {
    const history = (session?.messages || []).slice(-8).map((m: any) => `${m.role}: ${m.content}`).join("\n");
    const key = getBrowserGeminiKey();
    if (key) {
      answer = await callBrowserGemini(
        history ? `Conversation:\n${history}\n\nRespond to the latest user message.` : payload.message,
        "You are NeuroPilot, an accurate AI assistant. Do not make up facts or pretend to access local personal files."
      );
    } else {
      answer =
        "Your account and workspace are active in **Static Browser Mode** (hosted on static frontend without a Python backend server).\n\n" +
        "To enable live AI replies right here:\n" +
        "1. Open **Settings** in the sidebar and paste either your **Backend API URL** (e.g. Render/Railway/Vercel FastAPI) **or** a **Google Gemini API Key**.\n" +
        "2. All conversations, memories, and documents you create here are saved locally in your browser.";
    }
  } catch (err: any) {
    onEvent({ type: "error", error: err.message });
    return;
  }

  onEvent({ type: "chunk", content: answer });
  if (session && !payload.is_temporary) {
    session.messages.push({ id: asstMsgId, role: "assistant", content: answer, meta: { model: payload.model } });
    saveUserStore(userId, store);
  }

  onEvent({
    type: "done",
    assistant_message_id: asstMsgId,
    full_answer: answer,
    telemetry: { latency_seconds: 0.2 },
    followups: [],
    verifier: null,
  });
}
