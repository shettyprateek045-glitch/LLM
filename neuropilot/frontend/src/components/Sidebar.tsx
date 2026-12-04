import React from "react";
import {
  LayoutDashboard,
  MessageSquare,
  FileText,
  Bot,
  Search,
  Code2,
  GraduationCap,
  CheckSquare,
  History,
  Brain,
  BarChart3,
  Settings,
  Sun,
  Moon,
  ChevronLeft,
  ChevronRight,
  LogOut,
  User as UserIcon,
} from "lucide-react";

interface SidebarProps {
  currentTab: string;
  setCurrentTab: (tab: string) => void;
  collapsed: boolean;
  setCollapsed: (collapsed: boolean) => void;
  user: any;
  onOpenAuth: () => void;
  onLogout: () => void;
  theme: string;
  toggleTheme: () => void;
}

export const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "chat", label: "AI Chat", icon: MessageSquare },
  { id: "knowledge", label: "Knowledge Base", icon: FileText },
  { id: "agents", label: "Multi-Agent System", icon: Bot },
  { id: "research", label: "Research Assistant", icon: Search },
  { id: "code", label: "AI Code Assistant", icon: Code2 },
  { id: "learning", label: "Learning Assistant", icon: GraduationCap },
  { id: "tasks", label: "Task Automation", icon: CheckSquare },
  { id: "history", label: "Conversation History", icon: History },
  { id: "memory", label: "Personalized Memory", icon: Brain },
  { id: "analytics", label: "Analytics & Telemetry", icon: BarChart3 },
  { id: "settings", label: "Settings", icon: Settings },
];

export const Sidebar: React.FC<SidebarProps> = ({
  currentTab,
  setCurrentTab,
  collapsed,
  setCollapsed,
  user,
  onOpenAuth,
  onLogout,
  theme,
  toggleTheme,
}) => {
  return (
    <aside
      className={`relative flex flex-col bg-navy-900 border-r border-slate-800 transition-all duration-300 z-30 select-none ${
        collapsed ? "w-16" : "w-64"
      }`}
    >
      {/* Brand Header */}
      <div className="flex items-center justify-between p-4 border-b border-slate-800 h-16">
        {!collapsed && (
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-gradient-to-tr from-brand-blue to-brand-cyan flex items-center justify-center font-bold text-white shadow-md shadow-brand-blue/20">
              N
            </div>
            <div>
              <span className="font-bold text-slate-100 text-base tracking-wide">NeuroPilot</span>
              <span className="block text-[10px] text-brand-cyan uppercase font-semibold tracking-wider">
                AI Workspace
              </span>
            </div>
          </div>
        )}
        {collapsed && (
          <div className="w-8 h-8 mx-auto rounded-lg bg-gradient-to-tr from-brand-blue to-brand-cyan flex items-center justify-center font-bold text-white shadow-md">
            N
          </div>
        )}
        <button
          onClick={() => setCollapsed(!collapsed)}
          className="text-slate-400 hover:text-white p-1 rounded-md hover:bg-slate-800 transition-colors"
          title={collapsed ? "Expand Sidebar" : "Collapse Sidebar"}
        >
          {collapsed ? <ChevronRight size={16} /> : <ChevronLeft size={16} />}
        </button>
      </div>

      {/* Navigation Links */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = currentTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setCurrentTab(item.id)}
              className={`w-full flex items-center gap-3 px-3 py-2 rounded-lg text-sm font-medium transition-colors duration-75 ${
                isActive
                  ? "bg-brand-blue text-white shadow-sm shadow-brand-blue/30"
                  : "text-slate-400 hover:text-slate-200 hover:bg-slate-800/60"
              } ${collapsed ? "justify-center px-0" : ""}`}
              title={collapsed ? item.label : undefined}
            >
              <Icon size={18} className="shrink-0" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Footer / User Controls */}
      <div className="p-3 border-t border-slate-800 space-y-2">
        <div className="flex items-center justify-between">
          <button
            onClick={toggleTheme}
            className="flex items-center gap-2 p-1.5 text-slate-400 hover:text-white rounded-md hover:bg-slate-800 text-xs w-full justify-center transition-colors"
            title="Toggle Theme"
          >
            {theme === "dark" ? <Sun size={15} /> : <Moon size={15} />}
            {!collapsed && <span>{theme === "dark" ? "Light Mode" : "Dark Mode"}</span>}
          </button>
        </div>

        {user ? (
          <div className={`flex items-center gap-2.5 p-2 rounded-lg bg-slate-800/40 border border-slate-700/50 ${collapsed ? "justify-center" : ""}`}>
            <div className="w-7 h-7 rounded-full bg-brand-violet/30 border border-brand-violet/40 text-brand-violet flex items-center justify-center font-bold text-xs shrink-0">
              {user.name.charAt(0).toUpperCase()}
            </div>
            {!collapsed && (
              <div className="flex-1 truncate">
                <p className="text-xs font-medium text-slate-200 truncate">{user.name}</p>
                <p className="text-[10px] text-slate-400 truncate">{user.email}</p>
              </div>
            )}
            {!collapsed && (
              <button
                onClick={onLogout}
                className="text-slate-400 hover:text-red-400 p-1 rounded hover:bg-slate-800"
                title="Sign Out"
              >
                <LogOut size={14} />
              </button>
            )}
          </div>
        ) : (
          <button
            onClick={onOpenAuth}
            className={`w-full flex items-center gap-2 py-2 px-3 rounded-lg bg-brand-blue/20 border border-brand-blue/30 text-brand-cyan hover:bg-brand-blue/30 text-xs font-medium transition-all ${
              collapsed ? "justify-center px-0" : ""
            }`}
          >
            <UserIcon size={15} />
            {!collapsed && <span>Sign In / Register</span>}
          </button>
        )}
      </div>
    </aside>
  );
};
