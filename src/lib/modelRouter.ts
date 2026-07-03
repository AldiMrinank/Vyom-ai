/**
 * modelRouter.ts
 * Auto-selects the best available free model for a given prompt.
 * Only free OpenRouter models. Falls back automatically.
 */

// Current working free models on OpenRouter (July 2026)
export const FREE_MODELS = {
  GEMINI_FLASH: "google/gemini-2.5-flash-preview-05-20",    // vision + text, fast
  LLAMA_70B:    "meta-llama/llama-3.3-70b-instruct:free", // strong reasoning
  LLAMA_8B:     "meta-llama/llama-3.1-8b-instruct:free",  // fast, lightweight
  DEEPSEEK_V3:  "deepseek/deepseek-chat-v3-0324:free",    // capable
  DEEPSEEK_R1:  "deepseek/deepseek-r1:free",              // deep reasoning
  QWEN_72B:     "qwen/qwen-2.5-72b-instruct:free",        // multilingual
  GEMMA_3N:     "google/gemma-3-12b-it:free",            // lightweight
  MISTRAL_7B:   "mistralai/mistral-7b-instruct:free",     // fast
};

// Fallback chain — if primary fails, try next
export const FALLBACK_CHAIN = [
  FREE_MODELS.GEMINI_FLASH,
  FREE_MODELS.LLAMA_70B,
  FREE_MODELS.DEEPSEEK_V3,
  FREE_MODELS.QWEN_72B,
  FREE_MODELS.MISTRAL_7B,
];

export interface RouteResult { model: string; reason: string }

export function routePrompt(prompt: string, hasImage = false): RouteResult {
  const p = prompt.toLowerCase();

  // Vision: must use Gemini Flash
  if (hasImage) {
    return { model: FREE_MODELS.GEMINI_FLASH, reason: "vision" };
  }

  // Deep reasoning / math / complex problems
  if (/why|reason|explain|analyze|proof|theorem|derive|philosophy|complex|step.by.step|think through/.test(p)) {
    return { model: FREE_MODELS.DEEPSEEK_R1, reason: "reasoning" };
  }

  // Code
  if (/code|function|bug|debug|program|script|api|sql|algorithm|implement|react|python|javascript/.test(p)) {
    return { model: FREE_MODELS.LLAMA_70B, reason: "code" };
  }

  // Multilingual (Telugu, Hindi, etc.)
  if (/[\u0C00-\u0C7F\u0900-\u097F]/.test(prompt)) {
    return { model: FREE_MODELS.QWEN_72B, reason: "multilingual" };
  }

  // Short/simple prompts → fast model
  if (prompt.length < 80) {
    return { model: FREE_MODELS.GEMMA_3N, reason: "fast" };
  }

  // Default: Gemini Flash (best overall free model)
  return { model: FREE_MODELS.GEMINI_FLASH, reason: "default" };
}
