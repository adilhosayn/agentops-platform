import { ok, parseJson, route } from "@/lib/api/http";
import { createDocumentSchema } from "@/lib/domain/schemas";
import { ingestDocument } from "@/lib/knowledge/service";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => {
  const repo = await getRepository();
  return ok({ documents: await repo.listDocuments() });
});

export const POST = route(async (req: Request) => {
  const input = await parseJson(req, createDocumentSchema);
  const repo = await getRepository();
  const result = await ingestDocument(repo, { title: input.title, content: input.content, source: input.source });
  return ok(
    {
      document: result.document,
      chunks: result.chunks.map(({ embedding, ...c }) => ({ ...c, hasEmbedding: Boolean(embedding) })),
      embedded: result.embedded,
      embeddingError: result.embeddingError,
    },
    201,
  );
});
