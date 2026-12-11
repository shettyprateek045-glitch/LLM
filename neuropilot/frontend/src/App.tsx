import React, { Suspense, lazy, useState, useEffect } from "react";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { AuthModal } from "./components/AuthModal";

// Eager landing page; workspace modules lazy-loaded & idle-prefetched for sub-ms tab switches
import { OverviewPage } from "./pages/OverviewPage";

const loadDashboardPage = () => import("./pages/DashboardPage");
const loadChatPage = () => import("./pages/ChatPage");
const loadKnowledgePage = () => import("./pages/KnowledgePage");
const loadAgentsPage = () => import("./pages/AgentsPage");
const loadResearchPage = () => import("./pages/ResearchPage");
const loadCodePage = () => import("./pages/CodePage");
const loadLearningPage = () => import("./pages/LearningPage");
const loadTasksPage = () => import("./pages/TasksPage");
const loadHistoryPage = () => import("./pages/HistoryPage");
const loadMemoryPage = () => import("./pages/MemoryPage");
const loadAnalyticsPage = () => import("./pages/AnalyticsPage");
const loadSettingsPage = () => import("./pages/SettingsPage");

const DashboardPage = lazy(() => loadDashboardPage().then((m) => ({ default: m.DashboardPage })));
const ChatPage = lazy(() => loadChatPage().then((m) => ({ default: m.ChatPage })));
const KnowledgePage = lazy(() => loadKnowledgePage().then((m) => ({ default: m.KnowledgePage })));
const AgentsPage = lazy(() => loadAgentsPage().then((m) => ({ default: m.AgentsPage })));
const ResearchPage = lazy(() => loadResearchPage().then((m) => ({ default: m.ResearchPage })));
const CodePage = lazy(() => loadCodePage().then((m) => ({ default: m.CodePage })));
const LearningPage = lazy(() => loadLearningPage().then((m) => ({ default: m.LearningPage })));
const TasksPage = lazy(() => loadTasksPage().then((m) => ({ default: m.TasksPage })));
const HistoryPage = lazy(() => loadHistoryPage().then((m) => ({ default: m.HistoryPage })));
const MemoryPage = lazy(() => loadMemoryPage().then((m) => ({ default: m.MemoryPage })));
const AnalyticsPage = lazy(() => loadAnalyticsPage().then((m) => ({ default: m.AnalyticsPage })));
const SettingsPage = lazy(() => loadSettingsPage().then((m) => ({ default: m.SettingsPage })));

import { apiFetch, getToken, removeToken, setToken } from "./lib/api";

const CACHED_USER_KEY = "neuropilot_cached_user";

function readCachedUser(): any | null {
  try {
    if (!getToken()) return null;
    const raw = localStorage.getItem(CACHED_USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function writeCachedUser(u: any | null) {
  try {
    if (u) {
      localStorage.setItem(CACHED_USER_KEY, JSON.stringify(u));
    } else {
      localStorage.removeItem(CACHED_USER_KEY);
    }
  } catch {}
}

function prefetchWorkspaceModules() {
  [
    loadDashboardPage,
    loadChatPage,
    loadSettingsPage,
    loadKnowledgePage,
    loadAgentsPage,
    loadResearchPage,
    loadCodePage,
    loadLearningPage,
    loadTasksPage,
    loadHistoryPage,
    loadMemoryPage,
    loadAnalyticsPage,
  ].forEach((load) => {
    try {
      load();
    } catch {}
  });
}

export function App() {
  const [currentTab, setCurrentTab] = useState("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState("light");
  const [user, setUser] = useState<any | null>(() => readCachedUser());
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // System & Model settings
  const [modelsCatalog, setModelsCatalog] = useState<Record<string, any>>({
    "gemini-3.5-flash": {
      label: "Gemini 3.5 Flash",
      capabilities: ["chat", "tools", "vision"],
    },
    "gemini-3.1-flash-lite": {
      label: "Gemini 3.1 Flash Lite (Fast)",
      capabilities: ["chat", "tools", "vision"],
    },
    "gemini-3.5-flash-lite": {
      label: "Gemini 3.5 Flash Lite",
      capabilities: ["chat", "tools", "vision", "embeddings"],
    },
    "llama-3.3-70b-versatile": {
      label: "Llama 3.3 70B (Groq)",
      capabilities: ["chat", "tools"],
    },
    "gpt-4o-mini": {
      label: "GPT-4o Mini",
      capabilities: ["chat", "tools", "vision"],
    },
    "llama3.2": {
      label: "Ollama Llama 3.2 (Local)",
      capabilities: ["chat", "tools"],
    },
  });
  const [selectedModel, setSelectedModel] = useState("gemini-3.5-flash");
  const [selectedPersona, setSelectedPersona] = useState("default");
  const [isTemporary, setIsTemporary] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [ragRevision, setRagRevision] = useState(0);
  const [strictRagSignal, setStrictRagSignal] = useState(0);

  // Fast persistent tab views to eliminate remount overhead and latency
  const [visitedTabs, setVisitedTabs] = useState<Set<string>>(new Set(["dashboard"]));

  useEffect(() => {
    setVisitedTabs((prev) => {
      const next = new Set(prev);
      next.add(currentTab);
      return next;
    });
  }, [currentTab]);

  useEffect(() => {
    if (getToken()) {
      loadUser();
      loadCatalog();
    }
    const ric = (window as any).requestIdleCallback;
    const handle = ric
      ? ric(() => prefetchWorkspaceModules(), { timeout: 300 })
      : window.setTimeout(prefetchWorkspaceModules, 80);
    return () => {
      if (ric && (window as any).cancelIdleCallback) {
        (window as any).cancelIdleCallback(handle);
      } else {
        clearTimeout(handle);
      }
    };
  }, []);

  const updateAuthenticatedUser = (u: any | null) => {
    if (!u || (user && u.id !== user.id)) {
      setActiveSessionId(null);
      setVisitedTabs(new Set(["dashboard"]));
    }
    writeCachedUser(u);
    setUser(u);
  };

  const loadUser = async () => {
    if (!getToken()) return;
    try {
      const u = await apiFetch("/auth/me");
      updateAuthenticatedUser(u);
    } catch {
      removeToken();
      updateAuthenticatedUser(null);
    }
  };

  const handleEnterGuest = async () => {
    try {
      const res = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "demo@neuropilot.ai", password: "Password123!" }),
      });
      setToken(res.access_token);
      updateAuthenticatedUser(res.user);
      loadCatalog();
    } catch {
      try {
        const res = await apiFetch("/auth/signup", {
          method: "POST",
          body: JSON.stringify({
            name: "AI Architect",
            email: "demo@neuropilot.ai",
            password: "Password123!",
          }),
        });
        setToken(res.access_token);
        updateAuthenticatedUser(res.user);
        loadCatalog();
      } catch (e) {
        console.error("Guest login error:", e);
      }
    }
  };

  const loadCatalog = async () => {
    try {
      const data = await apiFetch("/settings/models");
      if (data.models) setModelsCatalog(data.models);
      if (data.default_model) setSelectedModel(data.default_model);
    } catch (e) {
      console.error(e);
    }
  };

  const handleLogout = () => {
    removeToken();
    setActiveSessionId(null);
    setCurrentTab("dashboard");
    setVisitedTabs(new Set(["dashboard"]));
    updateAuthenticatedUser(null);
  };

  const toggleTheme = () => {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    if (nextTheme === "dark") {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
  };

  const renderContent = () => {
    switch (currentTab) {
      case "dashboard":
        return <DashboardPage setCurrentTab={setCurrentTab} user={user} />;
      case "chat":
        return (
          <ChatPage
            selectedModel={selectedModel}
            selectedPersona={selectedPersona}
            isTemporary={isTemporary}
            user={user}
            externalSessionId={activeSessionId}
            onSessionChange={setActiveSessionId}
          />
        );
      case "knowledge":
        return <KnowledgePage />;
      case "agents":
        return <AgentsPage />;
      case "research":
        return <ResearchPage />;
      case "code":
        return <CodePage />;
      case "learning":
        return <LearningPage />;
      case "tasks":
        return <TasksPage />;
      case "history":
        return <HistoryPage setCurrentTab={setCurrentTab} onSelectSession={setActiveSessionId} />;
      case "memory":
        return <MemoryPage />;
      case "analytics":
        return <AnalyticsPage />;
      case "settings":
        return <SettingsPage user={user} onUpdateUser={setUser} />;
      default:
        return <DashboardPage setCurrentTab={setCurrentTab} user={user} />;
    }
  };

  const pageTitles: Record<string, string> = {
    dashboard: "Workspace Dashboard",
    chat: "AI Conversation & Reasoning",
    knowledge: "Knowledge Base & Hybrid RAG",
    agents: "Multi-Agent State Graph",
    research: "Deep Research Assistant",
    code: "AI Software Engineering",
    learning: "Learning & Quiz Assistant",
    tasks: "Task Automation Queue",
    history: "Conversation History",
    memory: "Personalized Memory Cards",
    analytics: "Real Telemetry & Analytics",
    settings: "Workspace Settings",
  };

  if (!user) {
    return (
      <div className="theme-light-blue min-h-screen w-full bg-gradient-to-br from-sky-100 via-sky-200/70 to-cyan-50">
        <OverviewPage
          onOpenAuth={() => setIsAuthOpen(true)}
          onEnterGuest={handleEnterGuest}
        />
        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => setIsAuthOpen(false)}
          onSuccess={(u) => {
            updateAuthenticatedUser(u);
            loadCatalog();
          }}
        />
      </div>
    );
  }

  return (
    <div className={`${theme === "dark" ? "theme-dark" : "theme-light-blue"} flex h-screen w-screen overflow-hidden bg-navy-950 text-slate-900`}>
      <Sidebar
        currentTab={currentTab}
        setCurrentTab={setCurrentTab}
        collapsed={sidebarCollapsed}
        setCollapsed={setSidebarCollapsed}
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onLogout={handleLogout}
        theme={theme}
        toggleTheme={toggleTheme}
      />

      <div className="flex-1 flex flex-col overflow-hidden min-w-0">
        <Header
          title={pageTitles[currentTab] || "NeuroPilot Workspace"}
          selectedModel={selectedModel}
          setSelectedModel={setSelectedModel}
          modelsCatalog={modelsCatalog}
          selectedPersona={selectedPersona}
          setSelectedPersona={setSelectedPersona}
          isTemporary={isTemporary}
          setIsTemporary={setIsTemporary}
        />

        <main className="flex-1 flex overflow-hidden relative">
          <Suspense
            fallback={
              <div className="flex-1 flex items-center justify-center text-xs text-slate-400">
                Loading workspace module...
              </div>
            }
          >
            {visitedTabs.has("dashboard") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "dashboard" ? "" : "hidden"}`}>
                <DashboardPage setCurrentTab={setCurrentTab} user={user} />
              </div>
            )}
            {visitedTabs.has("chat") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "chat" ? "" : "hidden"}`}>
                <ChatPage
                  selectedModel={selectedModel}
                  selectedPersona={selectedPersona}
                  isTemporary={isTemporary}
                  user={user}
                  externalSessionId={activeSessionId}
                  onSessionChange={setActiveSessionId}
                  ragRevision={ragRevision}
                  strictRagSignal={strictRagSignal}
                  onDocumentsChanged={() => setRagRevision((r) => r + 1)}
                />
              </div>
            )}
            {visitedTabs.has("knowledge") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "knowledge" ? "" : "hidden"}`}>
                <KnowledgePage
                  ragRevision={ragRevision}
                  onDocumentsChanged={() => setRagRevision((r) => r + 1)}
                  onAskInChat={() => {
                    setStrictRagSignal((n) => n + 1);
                    setCurrentTab("chat");
                  }}
                />
              </div>
            )}
            {visitedTabs.has("agents") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "agents" ? "" : "hidden"}`}>
                <AgentsPage />
              </div>
            )}
            {visitedTabs.has("research") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "research" ? "" : "hidden"}`}>
                <ResearchPage />
              </div>
            )}
            {visitedTabs.has("code") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "code" ? "" : "hidden"}`}>
                <CodePage />
              </div>
            )}
            {visitedTabs.has("learning") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "learning" ? "" : "hidden"}`}>
                <LearningPage />
              </div>
            )}
            {visitedTabs.has("tasks") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "tasks" ? "" : "hidden"}`}>
                <TasksPage />
              </div>
            )}
            {visitedTabs.has("history") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "history" ? "" : "hidden"}`}>
                <HistoryPage setCurrentTab={setCurrentTab} onSelectSession={setActiveSessionId} />
              </div>
            )}
            {visitedTabs.has("memory") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "memory" ? "" : "hidden"}`}>
                <MemoryPage />
              </div>
            )}
            {visitedTabs.has("analytics") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "analytics" ? "" : "hidden"}`}>
                <AnalyticsPage />
              </div>
            )}
            {visitedTabs.has("settings") && (
              <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "settings" ? "" : "hidden"}`}>
                <SettingsPage user={user} onUpdateUser={updateAuthenticatedUser} />
              </div>
            )}
          </Suspense>
        </main>
      </div>

      <AuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={(u) => setUser(u)}
      />
    </div>
  );
}

export default App;
