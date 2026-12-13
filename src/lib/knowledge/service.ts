import type { Chunk, DocumentSource, KnowledgeDocument } from "../domain/types";
import { env } from "../env";
import { newId } from "../ids";
import { embedTexts, embeddingsAvailable } from "../llm/embeddings";
import { chunkText } from "../rag/chunking";
import type { Repository } from "../store/types";

export interface IngestInput {
  title: string;
  content: string;
  source: DocumentSource;
  isDemo?: boolean;
  createdAt?: Date;
  /** Seeding skips embeddings so demo setup never spends money. */
  skipEmbeddings?: boolean;
}

export interface IngestResult {
  document: KnowledgeDocument;
  chunks: Chunk[];
  embedded: boolean;
  embeddingError?: string;
}

export async function ingestDocument(repo: Repository, input: IngestInput): Promise<IngestResult> {
  const id = newId("doc");
  const pieces = chunkText(input.content);
  if (!pieces.length) throw new Error("Document has no text content");
  let embeddings: number[][] | null = null;
  let embeddingModel: string | null = null;
  let embeddingError: string | undefined;

  if (!input.skipEmbeddings && embeddingsAvailable()) {
    try {
      const e = await embedTexts(pieces.map((p) => p.content));
      embeddings = e.vectors;
      embeddingModel = e.model;
    } catch (err) {
      embeddingError = (err as Error).message;
    }
  }

  const chunks: Chunk[] = pieces.map((p, i) => ({
    id: newId("chk"),
    documentId: id,
    documentTitle: input.title,
    index: p.index,
    content: p.content,
    tokenCount: p.tokenCount,
    embedding: embeddings ? embeddings[i] : null,
    embeddingModel,
  }));

  const document: KnowledgeDocument = {
    id,
    workspaceId: env.workspaceId,
    title: input.title,
    source: input.source,
    content: input.content,
    chunkCount: chunks.length,
    charCount: input.content.length,
    createdAt: (input.createdAt ?? new Date()).toISOString(),
    isDemo: input.isDemo ?? false,
  };
  await repo.insertDocument(document, chunks);
  return { document, chunks, embedded: Boolean(embeddings), embeddingError };
}
