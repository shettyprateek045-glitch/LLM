/**
 * NeuroPilot API Client with In-Memory Client Cache for 0ms Page Load Speed
 */

const defaultApiBase =
  typeof window !== "undefined" &&
  window.location.hostname !== "localhost" &&
  window.location.hostname !== "127.0.0.1"
    ? "/api"
    : "http://localhost:8000/api";

export const API_BASE =
  (import.meta as any).env?.VITE_API_BASE || defaultApiBase;

// Fast in-memory cache for GET requests
const cache = new Map<string, { data: any; timestamp: number }>();
const CACHE_TTL_MS = 60000; // 60 seconds TTL

export function clearApiCache() {
  cache.clear();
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

export async function apiFetch(
  endpoint: string,
  options: RequestInit & { noCache?: boolean } = {}
) {
  const method = (options.method || "GET").toUpperCase();
  const token = getToken();
  const cacheKey = `${token || "anon"}:${endpoint}`;

  // If GET and cached within TTL and not explicitly bypassing cache, return immediately (0.001ms!)
  if (method === "GET" && !options.noCache) {
    const cached = cache.get(cacheKey);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      return cached.data;
    }
  }

  // Mutating operations automatically clear the cache to guarantee fresh state
  if (method !== "GET") {
    clearApiCache();
  }

  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };

  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  if (!(options.body instanceof FormData) && !headers["Content-Type"]) {
    headers["Content-Type"] = "application/json";
  }

  const res = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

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
  if (method === "GET") {
    cache.set(cacheKey, { data: json, timestamp: Date.now() });
  }
  return json;
}

// SSE Chat Streaming
export async function streamChat(
  payload: any,
  onEvent: (event: any) => void,
  signal?: AbortSignal
) {
  const token = getToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}/chat/send`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
    signal,
  });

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
}
