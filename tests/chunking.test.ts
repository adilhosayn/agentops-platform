import { describe, expect, it } from "vitest";
import { chunkText } from "@/lib/rag/chunking";
import { splitSentences, stem, tokenize } from "@/lib/rag/tokenize";

describe("chunkText", () => {
  it("returns no chunks for empty input", () => {
    expect(chunkText("   \n\n ")).toEqual([]);
  });

  it("keeps a short document as one chunk", () => {
    const chunks = chunkText("Refunds take five days.");
    expect(chunks).toHaveLength(1);
    expect(chunks[0].content).toBe("Refunds take five days.");
    expect(chunks[0].index).toBe(0);
  });

  it("splits on markdown headings and prefixes the heading", () => {
    const chunks = chunkText("# Shipping\nShips in 3 days.\n\n# Returns\nReturns within 30 days.");
    expect(chunks.map((c) => c.heading)).toEqual(["Shipping", "Returns"]);
    expect(chunks[1].content).toBe("Returns\nReturns within 30 days.");
  });

  it("never exceeds maxChars of body text and indexes sequentially", () => {
    const sentence = "This sentence talks about shipping policy details. ";
    const chunks = chunkText(sentence.repeat(60), { maxChars: 200, overlapChars: 40 });
    expect(chunks.length).toBeGreaterThan(5);
    chunks.forEach((c, i) => {
      expect(c.index).toBe(i);
      expect(c.content.length).toBeLessThanOrEqual(200);
    });
  });

  it("carries sentence aligned overlap between chunks of the same section", () => {
    const text = ["Alpha one is here.", "Bravo two is here.", "Charlie three is here.", "Delta four is here."].join(" ");
    const chunks = chunkText(text, { maxChars: 60, overlapChars: 25 });
    expect(chunks.length).toBeGreaterThan(1);
    const lastSentenceOfFirst = chunks[0].content.split(/(?<=\.)\s+/).pop()!;
    expect(chunks[1].content.startsWith(lastSentenceOfFirst)).toBe(true);
  });

  it("hard splits a single very long sentence", () => {
    const chunks = chunkText("x".repeat(500), { maxChars: 100, overlapChars: 0 });
    expect(chunks).toHaveLength(5);
  });

  it("rejects invalid options", () => {
    expect(() => chunkText("abc", { maxChars: 10 })).toThrow();
    expect(() => chunkText("abc", { maxChars: 100, overlapChars: 100 })).toThrow();
  });

  it("estimates tokens for every chunk", () => {
    const [c] = chunkText("a".repeat(400));
    expect(c.tokenCount).toBe(100);
  });
});

describe("tokenize and stem", () => {
  it("drops stopwords and normalizes inflections", () => {
    expect(tokenize("Where is my refunded order?")).toEqual(["refund", "order"]);
    expect(stem("shipped")).toBe("ship");
    expect(stem("cancelled")).toBe(stem("cancel"));
    expect(stem("placed")).toBe(stem("place"));
  });

  it("does not split sentences inside decimals", () => {
    expect(splitSentences("A label costs $5.95. Then done.")).toEqual(["A label costs $5.95.", "Then done."]);
  });
});
