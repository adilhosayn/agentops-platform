import type { RetrievedChunk } from "../domain/types";
import { expandQuery } from "./retrieval";
import { tokenize } from "./tokenize";

export interface ExtractiveSentence {
  text: string;
  marker: number;
  score: number;
}

export interface ExtractiveAnswer {
  sentences: ExtractiveSentence[];
  text: string;
  usedMarkers: number[];
}

function sentencesOf(content: string): string[] {
  const lines = content.split("\n");
  // First line is the heading prefix added by the chunker when present.
  const body = lines.length > 1 && !/[.!?]$/.test(lines[0].trim()) ? lines.slice(1).join(" ") : lines.join(" ");
  return (body.match(/[^.!?]+[.!?]+/g) ?? [body]).map((s) => s.replace(/^[\s\-*\d.]+/, "").trim()).filter((s) => s.length > 20);
}

/**
 * Local extractive answering: no model call. Picks the sentences from the
 * retrieved chunks that best cover the question's terms and attaches a
 * citation marker to each. markers[i] is the citation number for chunks[i].
 */
export function extractAnswer(question: string, chunks: RetrievedChunk[], maxSentences = 3): ExtractiveAnswer {
  const terms = new Set(expandQuery(question));
  const direct = new Set(tokenize(question));
  const candidates: ExtractiveSentence[] = [];

  chunks.forEach((rc, i) => {
    for (const s of sentencesOf(rc.chunk.content)) {
      const st = tokenize(s);
      if (!st.length) continue;
      const unique = new Set(st);
      let hits = 0;
      for (const t of unique) if (terms.has(t)) hits += direct.has(t) ? 1 : 0.5;
      if (hits === 0) continue;
      // Favor sentences from higher ranked chunks and with dense matches.
      const score = hits / Math.sqrt(unique.size) + rc.score;
      candidates.push({ text: s, marker: i + 1, score });
    }
  });

  const seen = new Set<string>();
  const picked = candidates
    .sort((a, b) => b.score - a.score)
    .filter((c) => {
      const key = c.text.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .slice(0, maxSentences)
    .sort((a, b) => a.marker - b.marker || b.score - a.score);

  const text = picked.map((p) => `${p.text} [${p.marker}]`).join(" ");
  return { sentences: picked, text, usedMarkers: [...new Set(picked.map((p) => p.marker))] };
}
