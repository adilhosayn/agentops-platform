import type { RetrievedChunk } from "../domain/types";
import { expandQuery } from "./retrieval";
import { splitSentences, tokenize } from "./tokenize";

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
  return splitSentences(body)
    .map((s) => s.replace(/^[\s\-*]+/, "").trim())
    .filter((s) => s.length > 20 && /[.!?]$/.test(s));
}

/**
 * Local extractive answering: no model call. Picks the sentences from the
 * retrieved chunks that best cover the question's terms and attaches a
 * citation marker to each. markers[i] is the citation number for chunks[i].
 */
export function extractAnswer(question: string, chunks: RetrievedChunk[], maxSentences = 3, minChunkScore = 0): ExtractiveAnswer {
  const terms = new Set(expandQuery(question));
  const direct = new Set(tokenize(question));
  const candidates: ExtractiveSentence[] = [];

  const pool = chunks.flatMap((rc, i) =>
    rc.score < minChunkScore ? [] : sentencesOf(rc.chunk.content).map((text) => ({ text, marker: i + 1, rc, terms: new Set(tokenize(text)) })),
  );
  // Rare terms (e.g. "overnight") matter more than common ones (e.g. "shipping").
  const df = new Map<string, number>();
  for (const p of pool) for (const t of p.terms) df.set(t, (df.get(t) ?? 0) + 1);
  const weight = (t: string) => Math.log(1 + pool.length / (df.get(t) ?? 1));

  for (const p of pool) {
    if (!p.terms.size) continue;
    let hits = 0;
    for (const t of p.terms) if (terms.has(t)) hits += (direct.has(t) ? 1 : 0.5) * weight(t);
    if (hits === 0) continue;
    // Favor dense matches and sentences from higher ranked chunks.
    const score = hits / (1 + Math.log(p.terms.size)) + p.rc.score;
    candidates.push({ text: p.text, marker: p.marker, score });
  }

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
