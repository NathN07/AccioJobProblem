export type SupportedLanguage = "en" | "hi" | "hinglish" | "ta";

const HINGLISH_MARKERS = [
  "bhai",
  "ghar",
  "nahi",
  "nahin",
  "haan",
  "kal",
  "parso",
  "subah",
  "shaam",
  "dopahar",
  "theek",
  "karna",
  "chahiye",
  "milega",
  "bhej do",
  "ghar pe",
];

export function detectLanguage(
  text: string,
  preferred?: string | null,
): SupportedLanguage {
  if (/[\u0B80-\u0BFF]/u.test(text)) return "ta";
  if (/[\u0900-\u097F]/u.test(text)) return "hi";

  const normalized = text.toLowerCase();
  if (HINGLISH_MARKERS.some((marker) => normalized.includes(marker))) {
    return "hinglish";
  }

  if (
    preferred === "en" ||
    preferred === "hi" ||
    preferred === "hinglish" ||
    preferred === "ta"
  ) {
    return preferred;
  }
  return "en";
}
