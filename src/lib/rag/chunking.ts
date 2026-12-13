import { estimateTokens } from "./tokenize";

export interface ChunkOptions {
  /** Target maximum characters per chunk. */
  maxChars: number;
  /** Characters of trailing context carried into the next chunk. */
  overlapChars: number;
}

export const DEFAULT_CHUNK_OPTIONS: ChunkOptions = { maxChars: 700, overlapChars: 120 };

export interface TextChunk {
  index: number;
  content: string;
  tokenCount: number;
  heading: string | null;
}

function splitSentences(text: string): string[] {
  const parts = text.match(/[^.!?\n]+(?:[.!?]+|\n|$)/g) ?? [text];
  return parts.map((s) => s.trim()).filter(Boolean);
}

/**
 * Structure aware chunker.
 * 1. Split on markdown headings and blank lines into blocks.
 * 2. Pack blocks into chunks up to maxChars.
 * 3. Split oversized blocks by sentence; hard split very long sentences.
 * 4. Prefix each chunk with its nearest heading so it stands alone.
 * 5. Carry a sentence aligned overlap from the previous chunk in the same section.
 */
export function chunkText(input: string, opts: Partial<ChunkOptions> = {}): TextChunk[] {
  const { maxChars, overlapChars } = { ...DEFAULT_CHUNK_OPTIONS, ...opts };
  if (maxChars < 50) throw new Error("maxChars must be at least 50");
  if (overlapChars < 0 || overlapChars >= maxChars) throw new Error("overlapChars must be in [0, maxChars)");

  const text = input.replace(/\r\n/g, "\n").trim();
  if (!text) return [];

  type Block = { heading: string | null; text: string };
  const blocks: Block[] = [];
  let heading: string | null = null;
  for (const raw of text.split(/\n\s*\n/)) {
    const lines = raw.split("\n");
    let buffer: string[] = [];
    for (const line of lines) {
      const m = line.match(/^#{1,6}\s+(.*)$/);
      if (m) {
        if (buffer.join(" ").trim()) blocks.push({ heading, text: buffer.join("\n").trim() });
        buffer = [];
        heading = m[1].trim();
      } else {
        buffer.push(line);
      }
    }
    if (buffer.join(" ").trim()) blocks.push({ heading, text: buffer.join("\n").trim() });
  }

  // Break blocks into units no larger than maxChars.
  const units: Block[] = [];
  for (const block of blocks) {
    if (block.text.length <= maxChars) {
      units.push(block);
      continue;
    }
    for (const sentence of splitSentences(block.text)) {
      if (sentence.length <= maxChars) units.push({ heading: block.heading, text: sentence });
      else for (let i = 0; i < sentence.length; i += maxChars) units.push({ heading: block.heading, text: sentence.slice(i, i + maxChars) });
    }
  }

  const chunks: TextChunk[] = [];
  let current = "";
  let currentHeading: string | null = null;

  const flush = () => {
    const body = current.trim();
    if (!body) return;
    const content = currentHeading ? `${currentHeading}\n${body}` : body;
    chunks.push({ index: chunks.length, content, tokenCount: estimateTokens(content), heading: currentHeading });
  };

  const overlapFrom = (body: string): string => {
    if (overlapChars === 0) return "";
    const sentences = splitSentences(body);
    let tail = "";
    for (let i = sentences.length - 1; i >= 0; i--) {
      const candidate = `${sentences[i]} ${tail}`.trim();
      if (candidate.length > overlapChars) break;
      tail = candidate;
    }
    return tail;
  };

  for (const unit of units) {
    const sameSection = unit.heading === currentHeading;
    const joined = current ? `${current}\n${unit.text}` : unit.text;
    if (sameSection && joined.length <= maxChars) {
      current = joined;
      continue;
    }
    flush();
    const carry = sameSection ? overlapFrom(current) : "";
    currentHeading = unit.heading;
    current = carry && carry.length + unit.text.length + 1 <= maxChars ? `${carry}\n${unit.text}` : unit.text;
  }
  flush();
  return chunks;
}
