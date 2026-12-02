import React, { useState, useEffect } from "react";
import { Sidebar } from "./components/Sidebar";
import { Header } from "./components/Header";
import { AuthModal } from "./components/AuthModal";

// Pages
import { OverviewPage } from "./pages/OverviewPage";
import { DashboardPage } from "./pages/DashboardPage";
import { ChatPage } from "./pages/ChatPage";
import { KnowledgePage } from "./pages/KnowledgePage";
import { AgentsPage } from "./pages/AgentsPage";
import { ResearchPage } from "./pages/ResearchPage";
import { CodePage } from "./pages/CodePage";
import { LearningPage } from "./pages/LearningPage";
import { TasksPage } from "./pages/TasksPage";
import { HistoryPage } from "./pages/HistoryPage";
import { MemoryPage } from "./pages/MemoryPage";
import { AnalyticsPage } from "./pages/AnalyticsPage";
import { SettingsPage } from "./pages/SettingsPage";

import { apiFetch, removeToken, setToken } from "./lib/api";

export function App() {
  const [currentTab, setCurrentTab] = useState("dashboard");
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [theme, setTheme] = useState("dark");
  const [user, setUser] = useState<any | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);

  // System & Model settings
  const [modelsCatalog, setModelsCatalog] = useState<Record<string, any>>({
    "gemini-3.5-flash-lite": {
      label: "Gemini 3.5 Flash Lite",
      capabilities: ["chat", "tools", "vision", "embeddings"],
    },
    "gemini-3.5-flash": {
      label: "Gemini 3.5 Flash",
      capabilities: ["chat", "tools", "vision"],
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
  const [selectedModel, setSelectedModel] = useState("gemini-3.5-flash-lite");
  const [selectedPersona, setSelectedPersona] = useState("default");
  const [isTemporary, setIsTemporary] = useState(false);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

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
    loadUser();
    loadCatalog();
  }, []);

  const loadUser = async () => {
    try {
      const u = await apiFetch("/auth/me");
      setUser(u);
    } catch {
      removeToken();
      setUser(null);
    }
  };

  const handleEnterGuest = async () => {
    try {
      const res = await apiFetch("/auth/login", {
        method: "POST",
        body: JSON.stringify({ email: "demo@neuropilot.ai", password: "Password123!" }),
      });
      setToken(res.access_token);
      setUser(res.user);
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
        setUser(res.user);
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
    setUser(null);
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
      <div className="min-h-screen w-full bg-gradient-to-br from-purple-50 via-purple-100/50 to-indigo-50">
        <OverviewPage
          onOpenAuth={() => setIsAuthOpen(true)}
          onEnterGuest={handleEnterGuest}
        />
        <AuthModal
          isOpen={isAuthOpen}
          onClose={() => setIsAuthOpen(false)}
          onSuccess={(u) => setUser(u)}
        />
      </div>
    );
  }

  return (
    <div className="flex h-screen w-screen overflow-hidden bg-navy-950 text-slate-100">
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

      <div className="flex-1 flex flex-col overflow-hidden">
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
              />
            </div>
          )}
          {visitedTabs.has("knowledge") && (
            <div className={`flex-1 flex overflow-hidden w-full h-full ${currentTab === "knowledge" ? "" : "hidden"}`}>
              <KnowledgePage />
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
              <SettingsPage user={user} onUpdateUser={setUser} />
            </div>
          )}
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
