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
  model: "openai/gpt-oss-120b",
  systemPrompt:
    "You are Vyom AI, a helpful, friendly and intelligent AI assistant. Format responses with markdown when helpful — use **bold**, bullet lists, and code blocks. Be concise and clear.",
  fontSize: "md",
  autoClearDays: 0,
  sendOnEnter: true,
  soundEnabled: false,
  compactMode: false,
};

export const MODELS = [
  { id: "openai/gpt-oss-120b",            label: "GPT OSS 120B",    desc: "OpenAI · Most capable · Free" },
  { id: "openai/gpt-oss-20b",             label: "GPT OSS 20B",     desc: "OpenAI · Fast · Free" },
  { id: "google/gemma-4-31b-it:free",     label: "Gemma 4 31B",     desc: "Google · Latest · Free" },
  { id: "google/gemma-4-26b-a4b-it:free", label: "Gemma 4 26B A4B", desc: "Google · Efficient · Free" },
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
