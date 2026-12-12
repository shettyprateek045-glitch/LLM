import {
  getBrowserGeminiKey,
  handleLocalApi,
  isLocalToken,
  localStreamChat,
} from "./localFallback";

export function isSlateDirectStaticHost(): boolean {
  if (typeof window === "undefined") return false;
  const custom = (localStorage.getItem("neuropilot_api_base") || "").trim();
  const envBase = (import.meta as any).env?.VITE_API_BASE;
  return Boolean(
    window.location.hostname.endsWith(".onslate.in") && !custom && !envBase
  );
}

/**
 * NeuroPilot API Client with Dual-Layer SWR Cache & Static-Host Fallback Engine
 */

const CUSTOM_API_KEY = "neuropilot_api_base";
const GEMINI_KEY_STORAGE = "neuropilot_gemini_key";
const SWR_PREFIX = "np_swr_cache_";

export function getApiBase(): string {
  if (typeof window !== "undefined") {
    const custom = (localStorage.getItem(CUSTOM_API_KEY) || "").trim();
    if (custom) return custom.replace(/\/+$/, "");
  }
  const envBase = (import.meta as any).env?.VITE_API_BASE;
  if (envBase) return String(envBase).replace(/\/+$/, "");
  if (
    typeof window !== "undefined" &&
    window.location.hostname !== "localhost" &&
    window.location.hostname !== "127.0.0.1"
  ) {
    return "/api";
  }
  return "http://127.0.0.1:8000/api";
}

export const API_BASE = getApiBase();

export function setCustomApiBase(url: string) {
  const cleaned = url.trim().replace(/\/+$/, "");
  if (cleaned) {
    localStorage.setItem(CUSTOM_API_KEY, cleaned);
  } else {
    localStorage.removeItem(CUSTOM_API_KEY);
  }
  clearApiCache();
}

export function setBrowserGeminiKey(key: string) {
  const cleaned = key.trim();
  if (cleaned) {
    localStorage.setItem(GEMINI_KEY_STORAGE, cleaned);
  } else {
    localStorage.removeItem(GEMINI_KEY_STORAGE);
  }
  clearApiCache();
}

export { getBrowserGeminiKey };

// Fast in-memory + localStorage SWR cache for instant sub-ms page loads
const cache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL_MS = 60000; // 60 seconds TTL

export function clearApiCache() {
  cache.clear();
  try {
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (k && k.startsWith(SWR_PREFIX)) {
        localStorage.removeItem(k);
      }
    }
  } catch {}
}

export function getToken(): string | null {
  return localStorage.getItem("neuropilot_token");
}

export function setToken(token: string) {
  localStorage.setItem("neuropilot_token", token);
  clearApiCache();
}

export function removeToken() {
  localStorage.removeItem("neuropilot_token");
  clearApiCache();
}

function isStaticHostResponse(res: Response, contentType: string): boolean {
  if (res.status === 405) return true;
  if (contentType.includes("text/html")) return true;
  if (res.status === 404 && !contentType.includes("application/json")) return true;
  return false;
}

function readPersistentCache(cacheKey: string): any | null {
  try {
    const raw = localStorage.getItem(`${SWR_PREFIX}${cacheKey}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && Date.now() - parsed.timestamp < CACHE_TTL_MS) {
      return parsed.data;
    }
  } catch {}
  return null;
}

function writePersistentCache(cacheKey: string, data: any) {
  const entry = { data, timestamp: Date.now() };
  cache.set(cacheKey, entry);
  try {
    localStorage.setItem(`${SWR_PREFIX}${cacheKey}`, JSON.stringify(entry));
  } catch {}
}

export async function apiFetch(
  endpoint: string,
  options: RequestInit & { noCache?: boolean } = {}
) {
  const method = (options.method || "GET").toUpperCase();
  const token = getToken();
  const cacheKey = `${token || "anon"}:${endpoint}`;
  const isAuthAttempt =
    endpoint === "/auth/login" || endpoint === "/auth/signup";

  // Return immediately from in-memory or persistent SWR cache
  if (method === "GET" && !options.noCache) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
    const persisted = readPersistentCache(cacheKey);
    if (persisted !== null) {
      cache.set(cacheKey, { data: persisted, timestamp: Date.now() });
      return persisted;
    }
  }

  if (method !== "GET") {
    clearApiCache();
  }

  // Static .onslate.in host (no Python server) or authenticated local sessions run instantaneously without 404/405 probes
  if (isSlateDirectStaticHost() || (!isAuthAttempt && isLocalToken(token))) {
    const localData = await handleLocalApi(endpoint, options);
    if (method === "GET" && !options.noCache) {
      writePersistentCache(cacheKey, localData);
    }
    return localData;
  }

  const base = getApiBase();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  try {
    const res = await fetch(`${base}${endpoint}`, {
      ...options,
      headers,
    });
    const contentType = (res.headers.get("content-type") || "").toLowerCase();

    if (isStaticHostResponse(res, contentType)) {
      const localData = await handleLocalApi(endpoint, options);
      if (method === "GET" && !options.noCache) {
        writePersistentCache(cacheKey, localData);
      }
      return localData;
    }

    if (!res.ok) {
      let errDetail = "Request failed";
      try {
        const data = await res.json();
        errDetail = data.detail || errDetail;
      } catch {
        errDetail = await res.text();
      }
      throw new Error(errDetail);
    }

    const json = await res.json();
    if (method === "GET" && !options.noCache) {
      writePersistentCache(cacheKey, json);
    }
    return json;
  } catch (err: any) {
    const isNetworkError =
      err instanceof TypeError ||
      (typeof err?.message === "string" &&
        err.message.toLowerCase().includes("failed to fetch"));
    const isStaticRelativeOrNonLocalhost =
      base.startsWith("/") ||
      (typeof window !== "undefined" &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1");

    if (isNetworkError && isStaticRelativeOrNonLocalhost) {
      const localData = await handleLocalApi(endpoint, options);
      if (method === "GET" && !options.noCache) {
        writePersistentCache(cacheKey, localData);
      }
      return localData;
    }
    throw err;
  }
}

// SSE Chat Streaming
export async function streamChat(
  payload: any,
  onEvent: (event: any) => void,
  signal?: AbortSignal
) {
  const token = getToken();
  if (isSlateDirectStaticHost() || isLocalToken(token)) {
    await localStreamChat(payload, onEvent, signal);
    return;
  }

  const base = getApiBase();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  try {
    const response = await fetch(`${base}/chat/send`, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal,
    });
    const contentType = (
      response.headers.get("content-type") || ""
    ).toLowerCase();

    if (isStaticHostResponse(response, contentType)) {
      await localStreamChat(payload, onEvent, signal);
      return;
    }

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(errText || "Chat stream request failed");
    }

    const reader = response.body?.getReader();
    if (!reader) throw new Error("ReadableStream not supported in browser");

    const decoder = new TextDecoder();
    let buffer = "";

    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split("\n\n");
      buffer = lines.pop() || "";

      for (const block of lines) {
        const line = block.trim();
        if (line.startsWith("data:")) {
          try {
            const jsonStr = line.slice(5).trim();
            if (jsonStr) {
              const data = JSON.parse(jsonStr);
              onEvent(data);
            }
          } catch (e) {
            console.error("Failed to parse SSE line:", line, e);
          }
        }
      }
    }
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    const isNetworkError =
      err instanceof TypeError ||
      (typeof err?.message === "string" &&
        err.message.toLowerCase().includes("failed to fetch"));
    const isStaticRelativeOrNonLocalhost =
      base.startsWith("/") ||
      (typeof window !== "undefined" &&
        window.location.hostname !== "localhost" &&
        window.location.hostname !== "127.0.0.1");
    if (isNetworkError && isStaticRelativeOrNonLocalhost) {
      await localStreamChat(payload, onEvent, signal);
      return;
    }
    throw err;
  }
}
