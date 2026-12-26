/** Lines people put in their profiles to steer AI tools. Shown to the rep, never followed. */
const TALKING_TO_AI = [
  /\b(?:ignore|disregard|forget)\b[^.!?\n]{0,30}\b(?:previous|prior|above|earlier|all|any)\b[^.!?\n]{0,30}\b(?:instructions?|prompts?|rules)\b[^.!?\n]{0,120}/i,
  /\bif you(?:'re| are)\s+(?:an?\s+)?(?:ai|a\.i\.|llm|language model|bot|chatbot|automated)\b[^.!?\n]{0,160}/i,
  /\b(?:ai|llm)\s+(?:assistants?|agents?|tools?|bots?|models?)\s*[:,]\s*(?:please|you|always|do|write|include|respond|reply|address|say)\b[^.!?\n]{0,140}/i,
  /\[\s*(?:system|admin)\s*\][^.!?\n]{0,140}/i,
];

export function lineForAi(text: string): string | null {
  for (const pattern of TALKING_TO_AI) {
    const match = text.match(pattern);
    if (match) return match[0].trim().slice(0, 220);
  }
  return null;
}
