/**
 * modelRouter.ts — Routes prompts to best available free model.
 */

export const FREE_MODELS = {
  GPT_120B:   "openai/gpt-oss-120b",
  GPT_20B:    "openai/gpt-oss-20b",
  GEMMA_31B:  "google/gemma-4-31b-it:free",
  GEMMA_26B:  "google/gemma-4-26b-a4b-it:free",
};

export const FALLBACK_CHAIN = [
  FREE_MODELS.GPT_120B,
  FREE_MODELS.GEMMA_31B,
  FREE_MODELS.GPT_20B,
  FREE_MODELS.GEMMA_26B,
];

export interface RouteResult { model: string; reason: string }

export function routePrompt(prompt: string, hasImage = false): RouteResult {
  // Vision: GPT OSS 120B handles multimodal
  if (hasImage) return { model: FREE_MODELS.GPT_120B, reason: "vision" };
  // Short/fast queries
  if (prompt.length < 80) return { model: FREE_MODELS.GPT_20B, reason: "fast" };
  // Default: most capable
  return { model: FREE_MODELS.GPT_120B, reason: "default" };
}
