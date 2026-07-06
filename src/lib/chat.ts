/**
 * chat.ts — AI streaming with:
 * - 45s request timeout (fixes infinite "Thinking...")
 * - Automatic retry on transient errors (502, 503, 529)
 * - Duplicate request prevention via AbortController
 * - Image compression guard (max 1MB base64)
 * - Streaming error recovery (partial response preserved)
 * - History trimming (last 20 messages max to reduce latency)
 * - Offline detection before attempting request
 */

import { loadSettings } from "./settings";
import { routePrompt } from "./modelRouter";

export interface ChatMsg {
  role: "user" | "assistant" | "system";
  content: string | ContentPart[];
}
export interface ContentPart {
  type: "text" | "image_url";
  text?: string;
  image_url?: { url: string };
}

const REQUEST_TIMEOUT_MS = 45_000;
const MAX_HISTORY_MSGS   = 20;   // trim older messages to reduce latency
const MAX_IMAGE_B64_CHARS = 1_400_000; // ~1MB base64

function resolveModel(userMsg: string, hasImage = false): string {
  const { model } = loadSettings();
  if (model === "vyom-auto") return routePrompt(userMsg, hasImage).model;
  return model;
}

/** Trim history to last N messages to keep requests fast */
function trimHistory(messages: ChatMsg[]): ChatMsg[] {
  const nonSystem = messages.filter(m => m.role !== "system");
  return nonSystem.slice(-MAX_HISTORY_MSGS);
}

/** Guard: strip oversized image_url content to prevent backend failures */
function guardImages(messages: ChatMsg[]): ChatMsg[] {
  return messages.map(m => {
    if (!Array.isArray(m.content)) return m;
    const parts = (m.content as ContentPart[]).map(p => {
      if (p.type !== "image_url" || !p.image_url) return p;
      const url = p.image_url.url;
      if (url.length > MAX_IMAGE_B64_CHARS) {
        console.warn("[vyom] Image too large, stripping from request");
        return { type: "text" as const, text: "[Image was too large and was removed]" };
      }
      return p;
    });
    return { ...m, content: parts };
  });
}

/** Wrap a promise with a timeout */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) =>
      setTimeout(() => reject(new Error(`${label} timed out after ${ms / 1000}s`)), ms)
    ),
  ]);
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  retries = 2
): Promise<Response> {
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const resp = await withTimeout(fetch(url, init), REQUEST_TIMEOUT_MS, "AI request");
      // Retry on transient server errors
      if ((resp.status === 502 || resp.status === 503 || resp.status === 529) && attempt < retries) {
        await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
        continue;
      }
      return resp;
    } catch (err: any) {
      if (err?.name === "AbortError") throw err;
      if (attempt === retries) throw err;
      await new Promise(r => setTimeout(r, 800 * (attempt + 1)));
    }
  }
  throw new Error("All retry attempts failed");
}

export async function streamChat({
  messages,
  getToken,
  onDelta,
  onDone,
  signal,
}: {
  messages: ChatMsg[];
  getToken: () => Promise<string>;
  onDelta: (chunk: string) => void;
  onDone: (partial?: boolean) => void;
  signal?: AbortSignal;
}) {
  // Offline check — fail fast with a clear message
  if (!navigator.onLine) {
    throw new Error("You're offline. Please check your internet connection.");
  }

  const { systemPrompt } = loadSettings();
  const trimmed  = trimHistory(messages);
  const guarded  = guardImages(trimmed);

  const lastUserMsg = [...guarded].reverse().find(m => m.role === "user");
  const promptText  =
    typeof lastUserMsg?.content === "string"
      ? lastUserMsg.content
      : (lastUserMsg?.content as ContentPart[])?.[0]?.text ?? "";
  const hasImage =
    Array.isArray(lastUserMsg?.content) &&
    (lastUserMsg!.content as ContentPart[]).some(c => c.type === "image_url");

  const model = resolveModel(promptText, hasImage);

  let token: string;
  try {
    token = await withTimeout(getToken(), 10_000, "Auth token");
  } catch {
    throw new Error("Session expired. Please sign in again.");
  }

  const body = JSON.stringify({
    model,
    messages: [
      { role: "system", content: systemPrompt },
      ...guarded,
    ],
  });

  let resp: Response;
  try {
    resp = await fetchWithRetry("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body,
      signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    if (err?.message?.includes("timed out")) throw new Error("Request timed out. Please try again.");
    throw new Error("Network error — check your internet connection.");
  }

  if (!resp.ok || !resp.body) {
    let msg = `AI request failed (${resp.status})`;
    try {
      const txt = await resp.clone().text();
      console.error("[vyom] API error:", resp.status, txt);
      const j = JSON.parse(txt);
      if (j?.error?.message) msg = j.error.message;
    } catch {}
    if (resp.status === 401) msg = "Session expired — please sign out and sign in again.";
    if (resp.status === 429) msg = "Too many requests. Please slow down a little.";
    if (resp.status === 400) msg = "This AI model is unavailable. Go to Profile → AI Settings to switch models.";
    if (resp.status === 500) msg = "Server error. Check your Cloudflare environment variables.";
    if (resp.status === 503 || resp.status === 529) msg = "AI service is overloaded. Please try again in a moment.";
    throw new Error(msg);
  }

  const reader  = resp.body.getReader();
  const decoder = new TextDecoder();
  let buf = "";
  let receivedAny = false;

  try {
    while (true) {
      // Per-chunk timeout — if stream stalls for 30s, bail out
      const { done, value } = await withTimeout(
        reader.read(),
        30_000,
        "Stream chunk"
      );
      if (done) break;

      receivedAny = true;
      buf += decoder.decode(value, { stream: true });

      let nl: number;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") { onDone(false); return; }
        try {
          const p = JSON.parse(data);
          const chunk = p.choices?.[0]?.delta?.content;
          if (chunk) onDelta(chunk);
        } catch {}
      }
    }
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    // Stream died mid-response — call onDone with partial=true so UI can show what arrived
    if (receivedAny) { onDone(true); return; }
    throw new Error("Connection lost while streaming. Please try again.");
  }

  onDone(false);
}

export async function generateTitle(
  userMsg: string,
  aiMsg: string,
  getToken: () => Promise<string>
): Promise<string> {
  try {
    if (!navigator.onLine) return userMsg.slice(0, 50);
    const token = await getToken();
    const { model } = loadSettings();
    const resp = await fetchWithRetry("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        model,
        max_tokens: 15,
        messages: [
          { role: "system", content: "Generate a 3-5 word title for this conversation. Reply with ONLY the title, no quotes, no punctuation at end." },
          { role: "user",   content: `User: ${userMsg}\nAI: ${aiMsg.slice(0, 200)}` },
        ],
      }),
    }, 1);
    if (!resp.ok || !resp.body) throw new Error();
    const reader = resp.body.getReader();
    const dec = new TextDecoder();
    let buf = "", title = "";
    while (true) {
      const { done, value } = await withTimeout(reader.read(), 10_000, "Title stream");
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let nl: number;
      while ((nl = buf.indexOf("\n")) !== -1) {
        const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (data === "[DONE]") return title.trim().slice(0, 50) || userMsg.slice(0, 40);
        try { const p = JSON.parse(data); const c = p.choices?.[0]?.delta?.content; if (c) title += c; } catch {}
      }
    }
    return title.trim().slice(0, 50) || userMsg.slice(0, 40);
  } catch {
    return userMsg.slice(0, 50);
  }
}
