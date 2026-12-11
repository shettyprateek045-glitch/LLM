import React, { useState, useEffect, useRef } from "react";
import {
  Send,
  Sparkles,
  Paperclip,
  Volume2,
  VolumeX,
  Mic,
  MicOff,
  Globe,
  Radio,
  RotateCcw,
  Rewind,
  Copy,
  Check,
  Shield,
  Layers,
  CheckCircle2,
  AlertTriangle,
  XCircle,
  HelpCircle,
  ArrowRight,
  StopCircle,
  Download,
  Share2,
  ExternalLink,
  Scale,
  Trash2,
  Key,
  X,
  FileText,
  Plus,
} from "lucide-react";
import {
  apiFetch,
  clearApiCache,
  getApiBase,
  getBrowserGeminiKey,
  getToken,
  setBrowserGeminiKey,
  setCustomApiBase,
  streamChat,
} from "../lib/api";
import { isLocalToken } from "../lib/localFallback";
import { InteractiveChart } from "../components/InteractiveChart";

const VOICE_LANGUAGES = [
  { code: "en-US", label: "English (US)", flag: "🇺🇸", tts: "en" },
  { code: "en-IN", label: "English (India)", flag: "🇮🇳", tts: "en" },
  { code: "hi-IN", label: "हिन्दी (Hindi)", flag: "🇮🇳", tts: "hi" },
  { code: "kn-IN", label: "ಕನ್ನಡ (Kannada)", flag: "🇮🇳", tts: "kn" },
  { code: "es-ES", label: "Español (Spanish)", flag: "🇪🇸", tts: "es" },
  { code: "fr-FR", label: "Français (French)", flag: "🇫🇷", tts: "fr" },
  { code: "de-DE", label: "Deutsch (German)", flag: "🇩🇪", tts: "de" },
  { code: "ja-JP", label: "日本語 (Japanese)", flag: "🇯🇵", tts: "ja" },
  { code: "zh-CN", label: "中文 (Mandarin)", flag: "🇨🇳", tts: "zh-CN" },
  { code: "ar-SA", label: "العربية (Arabic)", flag: "🇸🇦", tts: "ar" },
];

interface ChatPageProps {
  selectedModel: string;
  selectedPersona?: string;
  isTemporary: boolean;
  user: any;
  externalSessionId?: string | null;
  onSessionChange?: (id: string | null) => void;
  ragRevision?: number;
  strictRagSignal?: number;
  onDocumentsChanged?: () => void;
}

export const ChatPage: React.FC<ChatPageProps> = ({
  selectedModel,
  selectedPersona = "default",
  isTemporary,
  user,
  externalSessionId,
  onSessionChange,
  ragRevision = 0,
  strictRagSignal = 0,
  onDocumentsChanged,
}) => {
  const [messages, setMessages] = useState<any[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [councilLoading, setCouncilLoading] = useState(false);
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [sessions, setSessions] = useState<any[]>([]);
  const [imageAttachment, setImageAttachment] = useState<{ base64: string; mime: string } | null>(null);
  const [docUploadStatus, setDocUploadStatus] = useState<string | null>(null);
  const [docUploadError, setDocUploadError] = useState(false);
  const [docUploading, setDocUploading] = useState(false);
  const [knowledgeDocs, setKnowledgeDocs] = useState<any[]>([]);
  const [strictRag, setStrictRag] = useState(false);
  const [copiedId, setCopiedId] = useState<number | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);

  // Voice Assistant States
  const [isListening, setIsListening] = useState(false);
  const [selectedLanguage, setSelectedLanguage] = useState("en-US");
  const [autoReadout, setAutoReadout] = useState(false);
  const [interimVoiceText, setInterimVoiceText] = useState("");
  const [geminiReady, setGeminiReady] = useState<boolean>(() => Boolean(getBrowserGeminiKey()));
  const [showConnectModal, setShowConnectModal] = useState(false);
  const [keyInput, setKeyInput] = useState(() => getBrowserGeminiKey());
  const [apiInput, setApiInput] = useState(() => localStorage.getItem("neuropilot_api_base") || "");

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const recognitionRef = useRef<any>(null);
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const baseTextRef = useRef("");
  const isStreamingRef = useRef(false);
  const sessionIdRef = useRef<string | null>(null);
  const chatFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    sessionIdRef.current = sessionId;
  }, [sessionId]);

  const checkAiConnection = async () => {
    try {
      const health = await apiFetch("/settings/health");
      setGeminiReady(Boolean(health?.gemini_configured || getBrowserGeminiKey()));
    } catch {
      setGeminiReady(Boolean(getBrowserGeminiKey()));
    }
  };

  const loadKnowledgeDocs = async () => {
    try {
      const docs = await apiFetch("/knowledge/documents", { noCache: true });
      setKnowledgeDocs(Array.isArray(docs) ? docs : []);
    } catch {
      setKnowledgeDocs([]);
    }
  };

  useEffect(() => {
    setSessionId(null);
    sessionIdRef.current = null;
    setMessages([]);
    loadSessions(false, false);
    checkAiConnection();
    loadKnowledgeDocs();
  }, [user?.id]);

  useEffect(() => {
    loadKnowledgeDocs();
  }, [ragRevision]);

  useEffect(() => {
    if (strictRagSignal > 0) {
      setStrictRag(true);
      loadKnowledgeDocs();
    }
  }, [strictRagSignal]);

  useEffect(() => {
    if (isStreamingRef.current) return;
    if (externalSessionId && externalSessionId !== sessionIdRef.current) {
      selectSession(externalSessionId);
    }
  }, [externalSessionId]);

  const loadSessions = async (forceRefresh = true, skipAutoSelect = false) => {
    try {
      const data = await apiFetch("/chat/sessions", { noCache: forceRefresh });
      setSessions(data || []);
      if (!skipAutoSelect && !isStreamingRef.current && data && data.length > 0 && !sessionIdRef.current && !externalSessionId) {
        selectSession(data[0].id);
      }
    } catch {
      // Ignored for unauthenticated/demo mode
    }
  };

  const selectSession = async (id: string) => {
    setSessionId(id);
    sessionIdRef.current = id;
    onSessionChange?.(id);
    try {
      const data = await apiFetch(`/chat/sessions/${id}`);
      setMessages(data.messages || []);
    } catch (e) {
      // Clear stale cross-user session reference silently
      setSessionId(null);
      sessionIdRef.current = null;
      onSessionChange?.(null);
    }
  };

  const createNewSession = async () => {
    try {
      const data = await apiFetch("/chat/sessions", {
        method: "POST",
        body: JSON.stringify({ title: "New Workspace Chat" }),
      });
      setSessionId(data.id);
      sessionIdRef.current = data.id;
      onSessionChange?.(data.id);
      setMessages([]);
      loadSessions(true, true);
    } catch (e) {
      console.error(e);
    }
  };

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: streaming ? "auto" : "smooth" });
  }, [messages, streaming]);

  const handleSendMessage = async (textToSend?: string) => {
    const text = (textToSend || input).trim();
    if (!text && !imageAttachment) return;

    if (!textToSend) setInput("");
    const imgData = imageAttachment;
    setImageAttachment(null);

    // Optimistic user message
    const tempUserId = Date.now();
    const tempAsstId = Date.now() + 1;
    const lastPersistedMsg = [...messages]
      .reverse()
      .find((m) => typeof m.id === "number" && m.id < 1_000_000_000 && !m.meta?.streaming);

    const tempUserMsg = {
      id: tempUserId,
      role: "user",
      content: text,
      image: imgData,
      meta: {},
    };

    const tempAsstMsg = {
      id: tempAsstId,
      role: "assistant",
      content: "",
      meta: { streaming: true },
    };

    setMessages((prev) => [...prev, tempUserMsg, tempAsstMsg]);
    isStreamingRef.current = true;
    setStreaming(true);

    abortControllerRef.current = new AbortController();

    try {
      let accumulatedAnswer = "";
      const targetUserMsgId = tempUserId;
      const targetAsstMsgId = tempAsstId;
      await streamChat(
        {
          session_id: sessionIdRef.current,
          parent_id: lastPersistedMsg ? lastPersistedMsg.id : undefined,
          message: text,
          model: selectedModel,
          persona: selectedPersona,
          language: selectedLanguage,
          enable_tools: true,
          enable_web: true,
          enable_rag: true,
          strict_rag: strictRag,
          enable_privacy_shield: true,
          enable_verifier: true,
          image_base64: imgData?.base64,
          image_mime: imgData?.mime,
          is_temporary: isTemporary,
        },
        (event) => {
          if (event.type === "init") {
            if (event.session_id && event.session_id !== sessionIdRef.current) {
              sessionIdRef.current = event.session_id;
              setSessionId(event.session_id);
              onSessionChange?.(event.session_id);
            }
            setMessages((prev) =>
              prev.map((m) => {
                if (m.id === targetUserMsgId && event.user_message_id) {
                  return { ...m, id: event.user_message_id };
                }
                if (m.id === targetAsstMsgId) {
                  return {
                    ...m,
                    meta: {
                      ...m.meta,
                      router: event.router,
                      sources: event.sources,
                      pii_hidden: event.pii_count,
                    },
                  };
                }
                return m;
              })
            );
          } else if (event.type === "chunk") {
            accumulatedAnswer += event.content;
            const snapshot = accumulatedAnswer;
            setMessages((prev) =>
              prev.map((m) => (m.id === targetAsstMsgId ? { ...m, content: snapshot } : m))
            );
          } else if (event.type === "error") {
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetAsstMsgId
                  ? { ...m, content: `⚠️ ${event.error || "Inference error"}`, meta: { streaming: false } }
                  : m
              )
            );
            isStreamingRef.current = false;
            setStreaming(false);
          } else if (event.type === "done") {
            const finalId = event.assistant_message_id || targetAsstMsgId;
            setMessages((prev) =>
              prev.map((m) =>
                m.id === targetAsstMsgId
                  ? {
                      ...m,
                      id: finalId,
                      content: event.full_answer,
                      meta: {
                        ...m.meta,
                        ...event.telemetry,
                        sources: event.sources ?? m.meta?.sources,
                        followups: event.followups,
                        verifier: event.verifier,
                        streaming: false,
                      },
                    }
                  : m
              )
            );
            clearApiCache();
            loadSessions(true, true);
            if (autoReadout && event.full_answer) {
              playTTS(event.full_answer);
            }
          }
        },
        abortControllerRef.current.signal
      );
    } catch (err: any) {
      if (err.name !== "AbortError") {
        setMessages((prev) =>
          prev.map((m) =>
            m.id === tempAsstId
              ? { ...m, content: `⚠️ Error: ${err.message}`, meta: { streaming: false } }
              : m
          )
        );
      }
    } finally {
      isStreamingRef.current = false;
      setStreaming(false);
      abortControllerRef.current = null;
    }
  };

  const handleAskCouncil = async () => {
    const text = input.trim();
    if (!text || streaming || councilLoading) return;
    setInput("");
    setCouncilLoading(true);

    const userMsg = { id: Date.now(), role: "user", content: `[Model Council Query] ${text}`, meta: {} };
    const pendingId = Date.now() + 1;
    const pendingMsg = {
      id: pendingId,
      role: "assistant",
      content: "Convening Model Council across multiple models and synthesizing consensus...",
      meta: { streaming: true },
    };
    setMessages((prev) => [...prev, userMsg, pendingMsg]);

    try {
      const res = await apiFetch("/chat/council", {
        method: "POST",
        body: JSON.stringify({ message: text }),
      });
      const individualBlock = Object.entries(res.individual_responses || {})
        .map(([model, reply]) => `#### Model: \`${model}\`\n${reply}`)
        .join("\n\n---\n\n");
      const formatted = `${res.synthesis || ""}\n\n---\n### Individual Council Responses\n\n${individualBlock}`;
      setMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId ? { ...m, content: formatted, meta: { streaming: false } } : m
        )
      );
    } catch (err: any) {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === pendingId
            ? { ...m, content: `⚠️ Model Council Error: ${err.message}`, meta: { streaming: false } }
            : m
        )
      );
    } finally {
      setCouncilLoading(false);
    }
  };

  const handleStopGeneration = () => {
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      setStreaming(false);
    }
  };

  const handleAttachmentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    e.target.value = "";
    if (!files.length) return;

    const first = files[0];
    if (files.length === 1 && first.type.startsWith("image/")) {
      const reader = new FileReader();
      reader.onload = () => {
        const res = reader.result as string;
        const base64 = res.split(",")[1];
        setImageAttachment({ base64, mime: first.type });
      };
      reader.readAsDataURL(first);
      return;
    }

    // Upload one or multiple documents directly into Hybrid RAG (PDF, DOCX, TXT, MD, CSV, JSON, Code)
    setDocUploading(true);
    setDocUploadError(false);
    setDocUploadStatus(
      files.length > 1
        ? `Processing ${files.length} files for Hybrid RAG...`
        : `Processing "${first.name}" for RAG...`
    );

    let successCount = 0;
    let totalChunks = 0;
    let lastUploaded: any = null;
    const errors: string[] = [];

    for (const file of files) {
      if (file.type.startsWith("image/")) continue;
      try {
        const formData = new FormData();
        formData.append("file", file);
        formData.append("folder", "ChatUploads");
        const uploaded = await apiFetch("/knowledge/upload", {
          method: "POST",
          body: formData,
        });
        successCount++;
        totalChunks += Number(uploaded?.chunk_count || 0);
        lastUploaded = uploaded;
      } catch (err: any) {
        errors.push(`${file.name}: ${err.message || "Could not process document"}`);
      }
    }

    if (successCount > 0) {
      setStrictRag(true);
      await loadKnowledgeDocs();
      onDocumentsChanged?.();
      const okMsg =
        successCount === 1 && lastUploaded
          ? `Indexed "${lastUploaded.filename || first.name}" (${lastUploaded.chunk_count || 1} chunk${
              (lastUploaded.chunk_count || 1) === 1 ? "" : "s"
            }) — PDF-Only Grounding active`
          : `Indexed ${successCount} documents (${totalChunks} chunks) — PDF-Only Grounding active`;
      setDocUploadError(errors.length > 0);
      setDocUploadStatus(errors.length ? `${okMsg} | Errors: ${errors.join("; ")}` : okMsg);
    } else if (errors.length) {
      setDocUploadError(true);
      setDocUploadStatus(`Upload failed: ${errors.join("; ")}`);
    }

    setDocUploading(false);
  };

  const handleRemoveKnowledgeDoc = async (docId: string, filename?: string) => {
    try {
      await apiFetch(`/knowledge/documents/${docId}`, { method: "DELETE" });
      await loadKnowledgeDocs();
      onDocumentsChanged?.();
      setDocUploadError(false);
      setDocUploadStatus(`Removed "${filename || "document"}" from workspace`);
    } catch (err: any) {
      setDocUploadError(true);
      setDocUploadStatus(err.message || "Failed to remove document");
    }
  };

  const playTTS = async (text: string, langCode?: string) => {
    try {
      if (currentAudioRef.current) {
        currentAudioRef.current.pause();
        currentAudioRef.current = null;
      }
      const langConfig = VOICE_LANGUAGES.find((l) => l.code === selectedLanguage);
      const targetLang = langCode || langConfig?.tts || "en";
      if (isLocalToken(getToken()) || typeof window !== "undefined" && "speechSynthesis" in window && getApiBase().startsWith("/")) {
        const utterance = new SpeechSynthesisUtterance(text.slice(0, 500));
        utterance.lang = langConfig?.code || targetLang;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utterance);
        return;
      }
      const url = `${getApiBase()}/chat/tts?text=${encodeURIComponent(text.slice(0, 500))}&lang=${encodeURIComponent(targetLang)}`;
      const audio = new Audio(url);
      currentAudioRef.current = audio;
      audio.play();
    } catch (e) {
      console.error(e);
    }
  };

  const toggleListening = () => {
    if (isListening) {
      if (recognitionRef.current) {
        try {
          recognitionRef.current.stop();
        } catch {}
      }
      setIsListening(false);
      setInterimVoiceText("");
      return;
    }

    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;

    if (!SpeechRecognition) {
      alert("Speech recognition is not supported in this browser. Please use Chrome, Edge, or Safari.");
      return;
    }

    baseTextRef.current = input;
    const recognition = new SpeechRecognition();
    recognition.lang = selectedLanguage;
    recognition.continuous = true;
    recognition.interimResults = true;

    recognition.onstart = () => {
      setIsListening(true);
      setInterimVoiceText(`Listening in ${VOICE_LANGUAGES.find(l => l.code === selectedLanguage)?.label}...`);
    };

    recognition.onresult = (event: any) => {
      let final = "";
      let interim = "";

      for (let i = 0; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          final += event.results[i][0].transcript + " ";
        } else {
          interim += event.results[i][0].transcript;
        }
      }

      const spoken = (final + interim).trim();
      if (spoken) {
        setInterimVoiceText(spoken);
        const base = baseTextRef.current.trim();
        setInput(base ? `${base} ${spoken}` : spoken);
      }
    };

    recognition.onerror = (event: any) => {
      console.warn("Speech recognition error:", event.error);
      setIsListening(false);
      setInterimVoiceText("");
    };

    recognition.onend = () => {
      setIsListening(false);
      setInterimVoiceText("");
    };

    recognitionRef.current = recognition;
    recognition.start();
  };

  const handleCopy = (id: number, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const exportAsMarkdown = () => {
    if (messages.length === 0) return;
    const sessionTitle = sessions.find((s) => s.id === sessionId)?.title || "NeuroPilot Conversation";
    let md = `# ${sessionTitle}\n\n`;
    md += `*Exported on: ${new Date().toLocaleString()}*\n`;
    md += `*Model: ${selectedModel} | Persona: ${selectedPersona}*\n\n---\n\n`;

    messages.forEach((m) => {
      const speaker = m.role === "user" ? "👤 **User**" : "🤖 **NeuroPilot Assistant**";
      md += `### ${speaker}\n\n${m.content}\n\n`;
      if (m.meta?.sources && m.meta.sources.length > 0) {
        md += `**Sources Grounded:**\n`;
        m.meta.sources.forEach((s: any) => {
          md += `- [${s.tag}] ${s.filename || "Doc"} (p.${s.page_number || 1}): ${s.content?.slice(0, 100)}...\n`;
        });
        md += `\n`;
      }
      md += `---\n\n`;
    });

    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neuropilot-${Date.now()}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportAsHTML = () => {
    if (messages.length === 0) return;
    const sessionTitle = sessions.find((s) => s.id === sessionId)?.title || "NeuroPilot Conversation";
    let html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${sessionTitle}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #0b0f19; color: #e2e8f0; max-width: 800px; margin: 40px auto; padding: 20px; line-height: 1.6; }
    h1 { color: #38bdf8; border-bottom: 1px solid #334155; padding-bottom: 12px; }
    .meta { color: #94a3b8; font-size: 13px; margin-bottom: 30px; }
    .msg { margin-bottom: 24px; padding: 18px; border-radius: 12px; }
    .user { background: #1e3a8a; color: white; margin-left: 80px; }
    .assistant { background: #1e293b; border: 1px solid #334155; margin-right: 80px; }
    .role { font-weight: bold; font-size: 12px; text-transform: uppercase; margin-bottom: 8px; color: #38bdf8; }
    pre { background: #0f172a; padding: 12px; border-radius: 8px; overflow-x: auto; font-size: 13px; }
    code { font-family: monospace; }
  </style>
</head>
<body>
  <h1>${sessionTitle}</h1>
  <div class="meta">Exported from NeuroPilot on ${new Date().toLocaleString()} · Model: ${selectedModel}</div>
`;

    messages.forEach((m) => {
      const isUser = m.role === "user";
      html += `  <div class="msg ${isUser ? "user" : "assistant"}">\n`;
      html += `    <div class="role">${isUser ? "User" : "NeuroPilot AI"}</div>\n`;
      html += `    <div>${m.content.replace(/\n/g, "<br/>")}</div>\n`;
      html += `  </div>\n`;
    });

    html += `</body>\n</html>`;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neuropilot-${Date.now()}.html`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderInlineTokens = (line: string) => {
    const clean = line.replace(/\$([^$\n]{1,30})\$/g, "$1");
    return clean
      .split(/(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\(https?:\/\/[^)]+\))/g)
      .map((tok, tIdx) => {
        if (tok.startsWith("**") && tok.endsWith("**")) {
          return (
            <strong key={tIdx} className="font-semibold">
              {tok.slice(2, -2)}
            </strong>
          );
        }
        if (tok.startsWith("`") && tok.endsWith("`")) {
          return (
            <code
              key={tIdx}
              className="px-1 py-0.5 rounded bg-navy-950/80 border border-slate-700/50 text-xs font-mono"
            >
              {tok.slice(1, -1)}
            </code>
          );
        }
        const linkMatch = tok.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
        if (linkMatch) {
          return (
            <a
              key={tIdx}
              href={linkMatch[2]}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-blue underline hover:opacity-80"
            >
              {linkMatch[1]}
            </a>
          );
        }
        return tok;
      });
  };

  const formatMarkdownSegment = (segment: string, keyPrefix: number) => {
    const blocks = segment.split(/(```[\s\S]*?```)/g);
    return blocks.map((block, bIdx) => {
      if (block.startsWith("```") && block.endsWith("```")) {
        const inner = block.replace(/^```[a-zA-Z0-9_-]*\n?/, "").replace(/\n?```$/, "");
        return (
          <pre
            key={`${keyPrefix}-b-${bIdx}`}
            className="my-2 p-3 rounded-lg bg-navy-950 border border-slate-700/80 text-xs font-mono overflow-x-auto"
          >
            <code>{inner}</code>
          </pre>
        );
      }

      const lines = block.split("\n");
      const elements: React.ReactNode[] = [];
      let i = 0;

      while (i < lines.length) {
        const line = lines[i];
        // Parse consecutive Markdown table lines into an HTML table
        if (
          line.trim().startsWith("|") &&
          line.trim().endsWith("|") &&
          i + 1 < lines.length &&
          /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/.test(lines[i + 1])
        ) {
          const parseCells = (row: string) =>
            row
              .trim()
              .slice(1, -1)
              .split("|")
              .map((c) => c.trim());
          const headers = parseCells(line);
          i += 2;
          const bodyRows: string[][] = [];
          while (i < lines.length && lines[i].trim().startsWith("|") && lines[i].trim().endsWith("|")) {
            bodyRows.push(parseCells(lines[i]));
            i++;
          }
          elements.push(
            <div key={`tbl-${i}`} className="my-2 overflow-x-auto rounded-lg border border-slate-700/60">
              <table className="w-full text-xs text-left border-collapse">
                <thead className="bg-navy-950/80 border-b border-slate-700/60">
                  <tr>
                    {headers.map((h, hIdx) => (
                      <th key={hIdx} className="px-3 py-2 font-semibold text-slate-200">
                        {renderInlineTokens(h)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {bodyRows.map((cells, rIdx) => (
                    <tr key={rIdx} className="border-t border-slate-700/40 bg-navy-900/40">
                      {cells.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-1.5 text-slate-300 align-top">
                          {renderInlineTokens(cell)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
          continue;
        }

        const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
        if (headingMatch) {
          elements.push(
            <div key={`h-${i}`} className="font-bold text-sm pt-1">
              {renderInlineTokens(headingMatch[2])}
            </div>
          );
        } else {
          const rendered = renderInlineTokens(line);
          elements.push(
            <div key={`l-${i}`}>{line.trim() ? rendered : "\u00A0"}</div>
          );
        }
        i++;
      }

      return (
        <div key={`${keyPrefix}-t-${bIdx}`} className="space-y-1">
          {elements}
        </div>
      );
    });
  };

  const renderMessageContent = (text: string) => {
    if (!text) return null;

    // Detect ```json:chart or ```chart
    const chartRegex = /```(?:json:chart|chart)\s*([\s\S]*?)```/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = chartRegex.exec(text)) !== null) {
      if (match.index > lastIndex) {
        parts.push({ type: "text", content: text.substring(lastIndex, match.index) });
      }
      parts.push({ type: "chart", content: match[1] });
      lastIndex = chartRegex.lastIndex;
    }

    if (lastIndex < text.length) {
      parts.push({ type: "text", content: text.substring(lastIndex) });
    }

    if (parts.length === 0) {
      return <div className="space-y-1">{formatMarkdownSegment(text, 0)}</div>;
    }

    return (
      <div className="space-y-2">
        {parts.map((p, i) =>
          p.type === "chart" ? (
            <InteractiveChart key={i} rawJson={p.content.trim()} />
          ) : (
            <div key={i} className="space-y-1">
              {formatMarkdownSegment(p.content, i)}
            </div>
          )
        )}
      </div>
    );
  };

  const handleClearChat = async () => {
    if (streaming || councilLoading) return;
    if (sessionId && !isTemporary) {
      try {
        await apiFetch(`/chat/sessions/${sessionId}/messages`, { method: "DELETE" });
        clearApiCache();
      } catch (e) {
        console.error(e);
      }
    }
    setMessages([]);
  };

  const handleRewind = async (msgId: number) => {
    try {
      await apiFetch("/chat/rewind", {
        method: "POST",
        body: JSON.stringify({ target_message_id: msgId }),
      });
      // Truncate state visually to message
      const idx = messages.findIndex((m) => m.id === msgId);
      if (idx !== -1) {
        setMessages(messages.slice(0, idx + 1));
      }
    } catch (e) {
      console.error(e);
    }
  };

  return (
    <div className="flex-1 flex overflow-hidden min-w-0">
      {/* Session List Sidebar */}
      <div className="w-56 shrink-0 bg-navy-950 border-r border-slate-800 p-3 flex-col justify-between hidden lg:flex">
        <div className="space-y-2">
          <button
            onClick={createNewSession}
            className="w-full py-2 px-3 bg-brand-blue/20 hover:bg-brand-blue/30 border border-brand-blue/40 text-brand-cyan rounded-lg text-xs font-semibold flex items-center justify-center gap-2 transition-all shadow-sm"
          >
            <Sparkles size={14} /> + New Workspace Chat
          </button>
          <div className="pt-2 text-[11px] font-semibold text-slate-400 uppercase tracking-wider px-1">
            Recent Conversations
          </div>
          <div className="space-y-1 overflow-y-auto max-h-[calc(100vh-220px)]">
            {sessions.map((s) => (
              <button
                key={s.id}
                onClick={() => selectSession(s.id)}
                className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-medium truncate transition-all ${
                  sessionId === s.id
                    ? "bg-navy-800 text-white border border-slate-700/80"
                    : "text-slate-400 hover:text-slate-200 hover:bg-slate-900"
                }`}
              >
                {s.title || "Untitled Session"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Main Chat Canvas */}
      <div className="flex-1 flex flex-col bg-navy-900 relative min-w-0">
        {/* Top Chat Action Bar */}
        <div className="min-h-10 py-1.5 px-4 border-b border-slate-800/80 bg-navy-950/40 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 shrink-0 relative">
          <div className="flex items-center gap-2 min-w-0">
            <span className="font-medium text-slate-200 truncate">
              {sessions.find((s) => s.id === sessionId)?.title || "Workspace Session"}
            </span>
            {isTemporary && (
              <span className="text-[10px] text-amber-400 bg-amber-400/10 px-2 py-0.5 rounded-full border border-amber-400/30">
                Incognito Mode
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setStrictRag((prev) => !prev)}
              className={`px-2 py-1 rounded-full border flex items-center gap-1.5 text-[11px] font-medium transition-colors duration-75 ${
                strictRag
                  ? "bg-brand-cyan/15 border-brand-cyan/50 text-brand-cyan hover:bg-brand-cyan/25"
                  : "bg-navy-800 border-slate-700/60 text-slate-300 hover:text-white"
              }`}
              title="Strict PDF Grounding: only answer from uploaded PDFs and explicitly state when information is missing"
            >
              <FileText size={11} />
              <span>{strictRag ? "PDF-Only On" : "PDF-Only Off"}</span>
            </button>

            <button
              type="button"
              onClick={createNewSession}
              disabled={streaming || councilLoading}
              className="px-2 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 hover:text-white rounded border border-slate-700/60 flex items-center gap-1 text-[11px] transition-colors duration-75 shadow-xs disabled:opacity-40"
              title="Start a Fresh Conversation Session"
            >
              <Plus size={11} /> New Chat
            </button>

            <button
              type="button"
              onClick={() => setShowConnectModal((prev) => !prev)}
              className={`px-2 py-1 rounded-full border flex items-center gap-1.5 text-[11px] font-medium transition-colors duration-75 ${
                geminiReady
                  ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/20"
                  : "bg-amber-500/10 border-amber-500/30 text-amber-300 hover:bg-amber-500/20"
              }`}
              title={`Endpoint: ${getApiBase()} · Click to configure Gemini API Key or Backend URL`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  geminiReady ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {geminiReady ? "Gemini Live" : "Connect Gemini"}
            </button>

            {messages.length > 0 && (
              <div className="flex items-center gap-1.5">
                <button
                  onClick={handleClearChat}
                  disabled={streaming || councilLoading}
                  className="px-2 py-1 bg-navy-800 hover:bg-rose-950/60 text-slate-300 hover:text-rose-300 rounded border border-slate-700/60 hover:border-rose-500/40 flex items-center gap-1 text-[11px] transition-colors duration-75 shadow-xs disabled:opacity-40"
                  title="Clear Conversation History"
                >
                  <Trash2 size={11} /> Clear Chat
                </button>
                <button
                  onClick={exportAsMarkdown}
                  className="px-2 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 hover:text-white rounded border border-slate-700/60 flex items-center gap-1 text-[11px] transition-colors duration-75 shadow-xs"
                  title="Export Chat as Markdown (.md)"
                >
                  <Download size={11} /> Export .MD
                </button>
                <button
                  onClick={exportAsHTML}
                  className="px-2 py-1 bg-navy-800 hover:bg-slate-800 text-slate-300 hover:text-white rounded border border-slate-700/60 flex items-center gap-1 text-[11px] transition-colors duration-75 shadow-xs"
                  title="Export Chat as Standalone HTML (.html)"
                >
                  <ExternalLink size={11} /> Export HTML
                </button>
              </div>
            )}
          </div>

          {showConnectModal && (
            <div className="absolute right-4 top-11 z-40 w-80 bg-navy-950 border border-slate-700 rounded-xl p-3.5 shadow-2xl space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-white flex items-center gap-1.5">
                  <Key size={13} className="text-brand-cyan" /> Connect Gemini / Backend
                </span>
                <button
                  type="button"
                  onClick={() => setShowConnectModal(false)}
                  className="text-slate-400 hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="Gemini API Key (AIza...)"
                className="w-full px-2.5 py-1.5 bg-navy-900 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:border-brand-blue outline-none"
              />
              <input
                type="text"
                value={apiInput}
                onChange={(e) => setApiInput(e.target.value)}
                placeholder="Backend URL (optional, e.g. http://localhost:8000/api)"
                className="w-full px-2.5 py-1.5 bg-navy-900 border border-slate-700 rounded-lg text-xs text-white placeholder-slate-500 focus:border-brand-blue outline-none"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    setBrowserGeminiKey(keyInput);
                    setCustomApiBase(apiInput);
                    await checkAiConnection();
                    setShowConnectModal(false);
                  }}
                  className="px-3 py-1 bg-brand-blue hover:bg-blue-600 text-white rounded-lg text-xs font-medium"
                >
                  Save & Connect
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Messages Stream */}
        <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-6 max-w-4xl w-full mx-auto">
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 space-y-4 my-auto">
              <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-brand-blue to-brand-cyan flex items-center justify-center text-white shadow-lg shadow-brand-blue/30">
                <Sparkles size={24} />
              </div>
              <h3 className="text-xl font-bold text-white">How can NeuroPilot assist your workflow?</h3>
              <p className="text-xs text-slate-400 max-w-md">
                Ask complex engineering questions, upload documents for hybrid RAG analysis, execute
                safe calculations, or request verified research.
              </p>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2 max-w-lg w-full pt-2">
                {[
                  "Calculate compound interest on ₹5,00,000 at 9.2% for 6 years",
                  "Explain the architecture of Hybrid RAG with Reciprocal Rank Fusion",
                  "Write a high-performance Python LRU Cache with threading locks",
                  "Search the web for the latest benchmarks on Gemini 3.5 models",
                ].map((prompt, i) => (
                  <button
                    key={i}
                    onClick={() => handleSendMessage(prompt)}
                    className="p-3 text-left bg-navy-800 hover:bg-slate-800 border border-slate-700/60 rounded-xl text-xs text-slate-300 hover:text-white transition-all shadow-sm"
                  >
                    {prompt} &rarr;
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((m) => {
              const isUser = m.role === "user";
              const routerMeta = m.meta?.router;
              const verifierMeta = m.meta?.verifier;
              const sources = m.meta?.sources || [];
              const followups = m.meta?.followups || [];

              return (
                <div key={m.id} className={`flex flex-col ${isUser ? "items-end" : "items-start"} space-y-2`}>
                  {/* Router Badge for Assistant */}
                  {!isUser && routerMeta && (
                    <div className="flex items-center gap-1.5 text-[11px] font-medium text-slate-400 bg-navy-800/80 border border-slate-700/60 px-2.5 py-1 rounded-full shadow-sm">
                      <span>{routerMeta.icon}</span>
                      <span className="text-slate-200">{routerMeta.label}</span>
                      <span className="text-slate-500">·</span>
                      <span className="text-brand-cyan">{routerMeta.confidence_label}</span>
                    </div>
                  )}

                  {/* Message Bubble */}
                  <div
                    className={`relative p-4 rounded-2xl max-w-2xl text-sm leading-relaxed shadow-sm ${
                      isUser
                        ? "bg-brand-blue text-white rounded-br-xs"
                        : "bg-navy-800 border border-slate-700/70 text-slate-100 rounded-bl-xs"
                    }`}
                  >
                    {m.image && (
                      <img
                        src={`data:${m.image.mime};base64,${m.image.base64}`}
                        alt="User Upload"
                        className="max-h-48 rounded-lg mb-2 border border-white/20"
                      />
                    )}

                    {!isUser && m.meta?.streaming && !m.content ? (
                      <div className="flex items-center gap-2 text-xs text-slate-300 py-0.5">
                        <span className="inline-flex gap-1">
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-cyan animate-bounce" style={{ animationDelay: "0ms" }} />
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-cyan animate-bounce" style={{ animationDelay: "150ms" }} />
                          <span className="w-1.5 h-1.5 rounded-full bg-brand-cyan animate-bounce" style={{ animationDelay: "300ms" }} />
                        </span>
                        <span className="text-slate-400">NeuroPilot is thinking...</span>
                      </div>
                    ) : (
                      renderMessageContent(m.content)
                    )}

                    {/* Sources Expander */}
                    {sources.length > 0 && (
                      <div className="mt-3 pt-3 border-t border-slate-700/60 space-y-1">
                        <div className="text-[11px] font-semibold text-brand-cyan flex items-center gap-1">
                          <Layers size={12} /> Sources Cited:
                        </div>
                        {sources.map((s: any, idx: number) => (
                          <div key={idx} className="text-[11px] text-slate-300 bg-navy-900/60 p-1.5 rounded border border-slate-800">
                            <span className="font-bold text-brand-blue">[{s.tag}]</span> {s.filename || "Document"} (p.{s.page_number || 1})
                            <p className="text-[10px] text-slate-400 italic line-clamp-2 mt-0.5">{s.content}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {/* Verifier Evidence Audit */}
                    {verifierMeta && verifierMeta.claims && (
                      <div className="mt-3 pt-2.5 border-t border-slate-700/60">
                        <div className="text-[11px] font-semibold text-slate-300 mb-1 flex items-center gap-1">
                          <CheckCircle2 size={12} className="text-emerald-400" /> Evidence Audit Summary:
                        </div>
                        <p className="text-[10px] text-slate-400 mb-2">{verifierMeta.summary_text}</p>
                        <div className="space-y-1">
                          {verifierMeta.claims.map((c: any, cIdx: number) => (
                            <div key={cIdx} className="text-[10px] flex items-center gap-1.5">
                              {c.status === "Supported" ? (
                                <CheckCircle2 size={11} className="text-emerald-400 shrink-0" />
                              ) : c.status === "Partly supported" ? (
                                <AlertTriangle size={11} className="text-amber-400 shrink-0" />
                              ) : c.status === "Unsupported" ? (
                                <XCircle size={11} className="text-rose-400 shrink-0" />
                              ) : (
                                <HelpCircle size={11} className="text-slate-400 shrink-0" />
                              )}
                              <span className="text-slate-300 font-medium truncate">{c.claim}</span>
                              <span className="text-slate-500 italic ml-auto text-[9px]">{c.status}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Action Bar for Assistant */}
                    {!isUser && !m.meta?.streaming && (
                      <div className="mt-3 pt-2 flex items-center justify-between text-[11px] text-slate-400 border-t border-slate-700/40">
                        <div className="flex items-center gap-2">
                          {m.meta?.total_tokens && (
                            <span>{m.meta.total_tokens.toLocaleString()} tokens</span>
                          )}
                          {m.meta?.latency_seconds && (
                            <>
                              <span>·</span>
                              <span>{m.meta.latency_seconds}s</span>
                            </>
                          )}
                          {m.meta?.cost_formatted && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-400 font-medium">{m.meta.cost_formatted}</span>
                            </>
                          )}
                        </div>

                        <div className="flex items-center gap-1.5">
                          <button
                            onClick={() => playTTS(m.content)}
                            className="p-1 hover:text-white rounded hover:bg-slate-700"
                            title="Read Aloud"
                          >
                            <Volume2 size={13} />
                          </button>
                          <button
                            onClick={() => handleCopy(m.id, m.content)}
                            className="p-1 hover:text-white rounded hover:bg-slate-700"
                            title="Copy Response"
                          >
                            {copiedId === m.id ? <Check size={13} className="text-emerald-400" /> : <Copy size={13} />}
                          </button>
                          <button
                            onClick={() => handleRewind(m.id)}
                            className="p-1 hover:text-amber-400 rounded hover:bg-slate-700"
                            title="Rewind to this Turn"
                          >
                            <Rewind size={13} />
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Follow-up question chips */}
                  {!isUser && followups.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 mt-1 max-w-2xl">
                      {followups.map((f: string, fIdx: number) => (
                        <button
                          key={fIdx}
                          onClick={() => handleSendMessage(f)}
                          className="px-2.5 py-1 bg-navy-800/90 hover:bg-slate-800 border border-slate-700/70 text-slate-300 hover:text-brand-cyan rounded-lg text-xs font-medium transition-all flex items-center gap-1 shadow-sm"
                        >
                          <ArrowRight size={11} className="text-brand-cyan" /> {f}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Input Dock */}
        <div className="p-4 bg-navy-950/90 border-t border-slate-800">
          <div className="max-w-4xl mx-auto space-y-2">
            {/* Top Toolbar: Persona Badge + Voice Settings */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {selectedPersona && selectedPersona !== "default" && (
                  <div className="flex items-center gap-1.5 text-xs text-brand-cyan bg-brand-cyan/10 border border-brand-cyan/30 px-2.5 py-0.5 rounded-full">
                    <Sparkles size={12} /> Active Persona: <span className="font-semibold capitalize">{selectedPersona.replace('_', ' ')}</span>
                  </div>
                )}
                {isListening && (
                  <div className="flex items-center gap-2 px-3 py-0.5 bg-rose-500/20 border border-rose-500/40 text-rose-300 rounded-full text-xs font-semibold animate-pulse">
                    <Radio size={12} className="animate-spin text-rose-400" />
                    <span>Listening in {VOICE_LANGUAGES.find(l => l.code === selectedLanguage)?.label}... speak clearly</span>
                  </div>
                )}
              </div>

              {/* Voice & Language Controls */}
              <div className="flex items-center gap-2 ml-auto">
                {/* Language Selector Dropdown */}
                <div className="flex items-center gap-1.5 bg-navy-900 border border-slate-700/70 rounded-lg px-2.5 py-1 text-xs text-slate-300 shadow-xs">
                  <Globe size={13} className="text-brand-cyan" />
                  <select
                    value={selectedLanguage}
                    onChange={(e) => setSelectedLanguage(e.target.value)}
                    className="bg-transparent text-xs text-slate-200 font-medium focus:outline-none cursor-pointer"
                    title="Change Voice Assistant & Speech Input Language"
                  >
                    {VOICE_LANGUAGES.map((lang) => (
                      <option key={lang.code} value={lang.code} className="bg-navy-900 text-white font-normal">
                        {lang.flag} {lang.label}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Auto Readout Toggle */}
                <button
                  type="button"
                  onClick={() => setAutoReadout(!autoReadout)}
                  className={`flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium border transition-all shadow-xs ${
                    autoReadout
                      ? "bg-purple-600/30 border-purple-500/60 text-purple-200 shadow-purple-500/20"
                      : "bg-navy-900 border-slate-700/70 text-slate-400 hover:text-slate-200"
                  }`}
                  title="Toggle Auto Voice Readout (reads AI answers aloud)"
                >
                  {autoReadout ? <Volume2 size={13} className="text-purple-300" /> : <VolumeX size={13} />}
                  <span>Voice: {autoReadout ? "Auto-Read" : "Muted"}</span>
                </button>
              </div>
            </div>

            {knowledgeDocs.length > 0 && (
              <div className="flex items-center gap-1.5 flex-wrap text-[11px]">
                <span className="text-slate-400 font-medium flex items-center gap-1 mr-1">
                  <FileText size={11} className="text-brand-cyan" /> Active PDFs ({knowledgeDocs.length}):
                </span>
                {knowledgeDocs.map((d) => (
                  <span
                    key={d.id}
                    className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-navy-800 border border-slate-700/80 text-slate-200 max-w-[200px]"
                    title={`${d.filename} (${d.chunk_count} chunks)`}
                  >
                    <span className="truncate">{d.filename}</span>
                    <span className="text-[10px] text-slate-400 shrink-0">({d.chunk_count})</span>
                    <button
                      type="button"
                      onClick={() => handleRemoveKnowledgeDoc(String(d.id), d.filename)}
                      className="text-slate-400 hover:text-rose-400 shrink-0"
                      title={`Remove ${d.filename}`}
                    >
                      <X size={11} />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={() => chatFileInputRef.current?.click()}
                  disabled={docUploading}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-brand-blue/15 hover:bg-brand-blue/25 border border-brand-blue/40 text-brand-cyan text-[10px] font-semibold"
                >
                  <Plus size={10} /> Upload PDF
                </button>
              </div>
            )}

            {docUploadStatus && (
              <div
                className={`p-2 rounded-lg border flex items-center justify-between w-max max-w-full gap-3 ${
                  docUploadError
                    ? "bg-red-500/10 border-red-500/40"
                    : "bg-navy-800 border-slate-700"
                }`}
              >
                <span
                  className={`text-xs font-medium truncate ${
                    docUploadError ? "text-red-400" : "text-brand-cyan"
                  }`}
                >
                  {docUploadError ? "⚠️" : "📄"} {docUploadStatus}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setDocUploadStatus(null);
                    setDocUploadError(false);
                  }}
                  className="text-slate-400 hover:text-white text-xs font-bold shrink-0"
                >
                  ✕
                </button>
              </div>
            )}

            {imageAttachment && (
              <div className="p-2 bg-navy-800 rounded-lg border border-slate-700 flex items-center justify-between w-max gap-3">
                <span className="text-xs text-brand-cyan font-medium">📷 Image Attached for Vision Analysis</span>
                <button
                  onClick={() => setImageAttachment(null)}
                  className="text-slate-400 hover:text-white text-xs font-bold"
                >
                  ✕
                </button>
              </div>
            )}

            <div className="flex items-center gap-2 bg-navy-800 border border-slate-700/80 rounded-xl px-3 py-2 shadow-inner focus-within:border-brand-blue transition-all">
              <label
                className="text-slate-400 hover:text-white cursor-pointer p-1"
                title="Upload PDF/Document for RAG or Attach Image"
              >
                <Paperclip size={18} />
                <input
                  ref={chatFileInputRef}
                  type="file"
                  multiple
                  accept=".pdf,.docx,.txt,.md,.csv,.json,.py,image/png,image/jpeg,image/webp"
                  onChange={handleAttachmentUpload}
                  disabled={docUploading}
                  className="hidden"
                />
              </label>

              {/* Microphone Voice Input Button */}
              <button
                type="button"
                onClick={toggleListening}
                className={`p-1.5 rounded-lg transition-all ${
                  isListening
                    ? "bg-rose-600 text-white animate-pulse shadow-md shadow-rose-600/40 ring-2 ring-rose-400/50"
                    : "text-slate-400 hover:text-rose-400 hover:bg-slate-700/50"
                }`}
                title={isListening ? "Stop listening" : `Click to speak (${VOICE_LANGUAGES.find(l => l.code === selectedLanguage)?.label})`}
              >
                {isListening ? <MicOff size={18} /> : <Mic size={18} />}
              </button>

              <input
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && !e.shiftKey && handleSendMessage()}
                placeholder={isListening ? "Listening... speak now" : `Message NeuroPilot (Voice in ${VOICE_LANGUAGES.find(l => l.code === selectedLanguage)?.label})...`}
                className="flex-1 bg-transparent text-sm text-white placeholder-slate-500 focus:outline-none"
              />

              {streaming ? (
                <button
                  onClick={handleStopGeneration}
                  className="p-2 bg-rose-600 hover:bg-rose-500 text-white rounded-lg transition-all"
                  title="Stop Generating"
                >
                  <StopCircle size={16} />
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={handleAskCouncil}
                    disabled={!input.trim() || councilLoading}
                    className="px-2.5 py-2 bg-purple-600/20 hover:bg-purple-600/40 disabled:opacity-40 text-purple-300 border border-purple-500/40 rounded-lg text-xs font-semibold transition-all flex items-center gap-1"
                    title="Query Model Council (Multi-Model Consensus)"
                  >
                    <Scale size={14} /> {councilLoading ? "Council..." : "Council"}
                  </button>
                  <button
                    onClick={() => handleSendMessage()}
                    disabled={(!input.trim() && !imageAttachment) || councilLoading}
                    className="p-2 bg-brand-blue hover:bg-blue-600 disabled:opacity-40 text-white rounded-lg transition-all shadow-sm"
                    title="Send Message"
                  >
                    <Send size={16} />
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
