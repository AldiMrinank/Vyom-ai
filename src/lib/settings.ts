const KEY = "vyom_settings";

export interface VyomSettings {
  model: string;
  systemPrompt: string;
  fontSize: "sm" | "md" | "lg" | "xl";
  autoClearDays: number; // 0 = never
  sendOnEnter: boolean;
  soundEnabled: boolean;
  compactMode: boolean;
}

const DEFAULTS: VyomSettings = {
  model: "google/gemini-2.5-flash-preview-05-20",
  systemPrompt:
    "You are Vyom AI, a helpful, friendly and intelligent AI assistant. Format responses with markdown when helpful — use **bold**, bullet lists, and code blocks. Be concise and clear.",
  fontSize: "md",
  autoClearDays: 0,
  sendOnEnter: true,
  soundEnabled: false,
  compactMode: false,
};

export const MODELS = [
  { id: "google/gemini-2.5-flash-preview-05-20",     label: "Gemini 2.5 Flash",   desc: "Best overall · Vision + text · Recommended ✓" },
  { id: "meta-llama/llama-3.3-70b-instruct:free",    label: "Llama 3.3 70B",      desc: "Meta · Strong reasoning & coding · Free" },
  { id: "meta-llama/llama-3.1-8b-instruct:free",     label: "Llama 3.1 8B",       desc: "Meta · Fast & lightweight · Free" },
  { id: "deepseek/deepseek-chat-v3-0324:free",       label: "DeepSeek V3",        desc: "Latest DeepSeek · Fast & capable · Free" },
  { id: "deepseek/deepseek-r1:free",                 label: "DeepSeek R1",        desc: "Deep reasoning · Complex problems · Free" },
  { id: "qwen/qwen-2.5-72b-instruct:free",           label: "Qwen 2.5 72B",       desc: "Multilingual · Hindi/Telugu support · Free" },
  { id: "google/gemma-3-12b-it:free",                label: "Gemma 3",            desc: "Google · Efficient · Free" },
  { id: "mistralai/mistral-7b-instruct:free",        label: "Mistral 7B",         desc: "Fast & efficient · Free" },
  { id: "openrouter/auto",                            label: "Auto (OpenRouter)",  desc: "OpenRouter picks best available model" },
];

export const FONT_SIZES = [
  { id: "sm" as const, label: "Small",   cls: "text-xs"   },
  { id: "md" as const, label: "Normal",  cls: "text-sm"   },
  { id: "lg" as const, label: "Large",   cls: "text-base" },
  { id: "xl" as const, label: "X-Large", cls: "text-lg"   },
];

export function loadSettings(): VyomSettings {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") }; }
  catch { return DEFAULTS; }
}

export function saveSettings(s: Partial<VyomSettings>) {
  localStorage.setItem(KEY, JSON.stringify({ ...loadSettings(), ...s }));
}

export function applyFontSize(size: VyomSettings["fontSize"]) {
  const map = { sm: "13px", md: "15px", lg: "17px", xl: "19px" };
  document.documentElement.style.setProperty("--base-font-size", map[size]);
}
