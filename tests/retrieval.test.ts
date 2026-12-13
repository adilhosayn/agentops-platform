import { describe, expect, it } from "vitest";
import type { Chunk } from "@/lib/domain/types";
import { bm25Score, buildIndex, cosineSimilarity, expandQuery, normalizeCosine, queryCoverage, retrieve } from "@/lib/rag/retrieval";
import { extractAnswer } from "@/lib/rag/extractive";
import { tokenize } from "@/lib/rag/tokenize";

const mk = (id: string, title: string, content: string, embedding?: number[]): Chunk => ({
  id,
  documentId: title,
  documentTitle: title,
  index: 0,
  content,
  tokenCount: 10,
  embedding: embedding ?? null,
});

const corpus = [
  mk("a", "Shipping", "Standard shipping takes 3 to 5 business days. Overnight shipping arrives the next day."),
  mk("b", "Returns", "Items can be returned within 30 days for a full refund."),
  mk("c", "Account", "Reset your password with the forgot password link."),
];

describe("bm25 and coverage", () => {
  it("scores documents containing query terms higher", () => {
    const index = buildIndex(corpus);
    const terms = tokenize("refund window");
    expect(bm25Score(index, 1, terms)).toBeGreaterThan(bm25Score(index, 0, terms));
    expect(bm25Score(index, 2, terms)).toBe(0);
  });

  it("coverage is an absolute share between 0 and 1", () => {
    const index = buildIndex(corpus);
    expect(queryCoverage(index, 2, tokenize("reset password"))).toBe(1);
    expect(queryCoverage(index, 0, tokenize("reset password"))).toBe(0);
    const partial = queryCoverage(index, 1, tokenize("refund password"));
    expect(partial).toBeGreaterThan(0);
    expect(partial).toBeLessThan(1);
  });

  it("expands synonyms", () => {
    expect(expandQuery("money back")).toContain("refund");
  });
});

describe("retrieve", () => {
  it("ranks the relevant chunk first and respects topK", () => {
    const results = retrieve(corpus, "how do I get a refund", { topK: 2 });
    expect(results[0].chunk.id).toBe("b");
    expect(results.length).toBeLessThanOrEqual(2);
  });

  it("returns nothing for unrelated queries", () => {
    expect(retrieve(corpus, "stock market tips", { topK: 3 })).toEqual([]);
  });

  it("blends vector similarity when embeddings exist", () => {
    const withVectors = [mk("x", "A", "alpha topic", [1, 0]), mk("y", "B", "alpha topic", [0, 1])];
    const results = retrieve(withVectors, "alpha", { topK: 2, queryEmbedding: [0, 1] });
    expect(results[0].chunk.id).toBe("y");
    expect(results[0].vectorScore).toBe(1);
    expect(results[1].vectorScore).toBe(0);
  });
});

describe("vector math", () => {
  it("computes cosine similarity", () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBe(1);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
    expect(() => cosineSimilarity([1], [1, 2])).toThrow();
  });

  it("normalizes cosine into 0..1", () => {
    expect(normalizeCosine(0.05)).toBe(0);
    expect(normalizeCosine(0.6)).toBe(1);
    expect(normalizeCosine(0.35)).toBeCloseTo(0.5);
  });
});

describe("extractAnswer", () => {
  it("cites the chunk each sentence came from", () => {
    const retrieved = retrieve(corpus, "overnight shipping", { topK: 3 });
    const answer = extractAnswer("overnight shipping", retrieved);
    expect(answer.text).toContain("Overnight shipping arrives the next day. [1]");
    expect(answer.usedMarkers).toEqual([1]);
  });

  it("returns empty text when nothing matches", () => {
    expect(extractAnswer("unrelated", []).text).toBe("");
  });
});
