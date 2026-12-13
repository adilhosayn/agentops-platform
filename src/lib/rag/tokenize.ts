const STOPWORDS = new Set(
  (
    "a an and are as at be but by can could did do does for from had has have how i if in into is it its " +
    "me my of on or our so than that the their them then there these they this to was we were what when " +
    "where which who why will with would you your yours am been being get got just about any also not no " +
    "please hi hello thanks thank take long need want know tell like much many way make"
  ).split(" "),
);

/** Very small suffix stemmer: enough to match refund/refunds/refunded. */
export function stem(word: string): string {
  if (word.length <= 3 || /\d/.test(word)) return word;
  let w = word;
  for (const suffix of ["ing", "ed", "es", "s"]) {
    if (w.endsWith(suffix) && w.length - suffix.length >= 3 && !w.endsWith("ss")) {
      const base = w.slice(0, -suffix.length);
      w = suffix === "es" && !/(ch|sh|x|ss|z)$/.test(base) ? w.slice(0, -1) : base;
      // shipped -> shipp -> ship, cancelled -> cancell -> cancel
      if ((suffix === "ed" || suffix === "ing") && /([bdglmnprt])\1$/.test(w)) w = w.slice(0, -1);
      break;
    }
  }
  // place / placed -> plac, damage / damaged -> damag
  if (w.length > 4 && w.endsWith("e")) w = w.slice(0, -1);
  return w;
}

/** Protect decimals such as $5.95 so sentence splitting does not cut them. */
export function splitSentences(text: string): string[] {
  const protectedText = text.replace(/(\d)\.(\d)/g, "$1\u0000$2");
  const parts = protectedText.match(/[^.!?\n]+(?:[.!?]+|\n|$)/g) ?? [protectedText];
  return parts.map((s) => s.replace(/\u0000/g, ".").trim()).filter(Boolean);
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9$.\s]/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter((t) => t.length > 1 && !STOPWORDS.has(t))
    .map(stem);
}

/** Rough token estimate (about four characters per token for English). */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}
