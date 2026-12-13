import type { Chunk, RetrievedChunk } from "../domain/types";
import { tokenize } from "./tokenize";

/** Small domain synonym map so "money back" can find "refund". */
const SYNONYMS: Record<string, string[]> = {
  money: ["refund"],
  reimburs: ["refund"],
  return: ["refund", "return"],
  ship: ["shipping", "delivery"],
  shipping: ["delivery", "ship"],
  deliver: ["shipping", "delivery"],
  delivery: ["shipping"],
  arrive: ["delivery", "shipping"],
  cost: ["price", "fee"],
  price: ["cost", "fee"],
  broken: ["damaged", "defective"],
  damaged: ["defective"],
  password: ["login", "account"],
  login: ["password", "account"],
  email: ["account"],
  address: ["account", "shipping"],
  warranty: ["guarantee", "defective"],
  member: ["plus", "membership"],
  subscription: ["plus", "membership"],
};

export function expandQuery(query: string): string[] {
  const base = tokenize(query);
  const expanded = new Set(base);
  for (const term of base) for (const syn of SYNONYMS[term] ?? []) for (const t of tokenize(syn)) expanded.add(t);
  return [...expanded];
}

export interface Bm25Index {
  docs: { chunk: Chunk; terms: Map<string, number>; length: number }[];
  df: Map<string, number>;
  avgLength: number;
}

export function buildIndex(chunks: Chunk[]): Bm25Index {
  const df = new Map<string, number>();
  const docs = chunks.map((chunk) => {
    const tokens = tokenize(chunk.content);
    const terms = new Map<string, number>();
    for (const t of tokens) terms.set(t, (terms.get(t) ?? 0) + 1);
    for (const t of terms.keys()) df.set(t, (df.get(t) ?? 0) + 1);
    return { chunk, terms, length: tokens.length };
  });
  const avgLength = docs.length ? docs.reduce((s, d) => s + d.length, 0) / docs.length : 0;
  return { docs, df, avgLength };
}

export function idf(index: Bm25Index, term: string): number {
  const n = index.docs.length;
  const df = index.df.get(term) ?? 0;
  return Math.log(1 + (n - df + 0.5) / (df + 0.5));
}

export function bm25Score(index: Bm25Index, docIdx: number, queryTerms: string[], k1 = 1.2, b = 0.75): number {
  const doc = index.docs[docIdx];
  let score = 0;
  for (const term of queryTerms) {
    const tf = doc.terms.get(term) ?? 0;
    if (!tf) continue;
    const norm = tf + k1 * (1 - b + (b * doc.length) / (index.avgLength || 1));
    score += idf(index, term) * ((tf * (k1 + 1)) / norm);
  }
  return score;
}

/**
 * IDF weighted share of the query's terms that appear in the chunk.
 * This is an absolute 0..1 relevance signal, unlike raw BM25 which is
 * only comparable within one query. We use it for refusal thresholds.
 */
export function queryCoverage(index: Bm25Index, docIdx: number, queryTerms: string[]): number {
  if (!queryTerms.length) return 0;
  const doc = index.docs[docIdx];
  let total = 0;
  let hit = 0;
  for (const term of queryTerms) {
    const w = idf(index, term);
    total += w;
    if (doc.terms.has(term)) hit += w;
  }
  return total > 0 ? hit / total : 0;
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) throw new Error("vector dimension mismatch");
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}

/** Map raw cosine (embedding models cluster around 0.1 to 0.6) into 0..1. */
export function normalizeCosine(cos: number): number {
  return Math.min(1, Math.max(0, (cos - 0.1) / 0.5));
}

export interface RetrieveOptions {
  topK: number;
  queryEmbedding?: number[] | null;
  /** Weight of the vector signal when embeddings exist. */
  vectorWeight?: number;
}

/**
 * Hybrid retrieval. Lexical score blends IDF coverage (absolute) with BM25
 * relative to the best match. When both the query and a chunk have an
 * embedding, cosine similarity is blended in.
 */
export function retrieve(chunks: Chunk[], query: string, opts: RetrieveOptions): RetrievedChunk[] {
  const terms = expandQuery(query);
  if (!chunks.length) return [];
  const index = buildIndex(chunks);
  const raw = index.docs.map((_, i) => ({ i, bm25: bm25Score(index, i, terms), coverage: queryCoverage(index, i, tokenize(query)) }));
  const maxBm25 = Math.max(0, ...raw.map((r) => r.bm25));
  const vectorWeight = opts.vectorWeight ?? 0.5;

  const scored: RetrievedChunk[] = raw.map((r) => {
    const chunk = index.docs[r.i].chunk;
    const lexical = maxBm25 > 0 ? 0.75 * r.coverage + 0.25 * (r.bm25 / maxBm25) : 0;
    let vectorScore: number | null = null;
    if (opts.queryEmbedding && chunk.embedding && chunk.embedding.length === opts.queryEmbedding.length) {
      vectorScore = normalizeCosine(cosineSimilarity(opts.queryEmbedding, chunk.embedding));
    }
    const score = vectorScore === null ? lexical : vectorWeight * vectorScore + (1 - vectorWeight) * lexical;
    return { chunk, score, lexicalScore: lexical, vectorScore };
  });

  return scored
    .filter((s) => s.score > 0)
    .sort((a, b) => b.score - a.score || a.chunk.index - b.chunk.index)
    .slice(0, opts.topK);
}
