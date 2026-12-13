import { ok, route } from "@/lib/api/http";
import { searchSchema } from "@/lib/domain/schemas";
import { retrieve } from "@/lib/rag/retrieval";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

/** Knowledge search uses the same lexical retrieval the local agent uses. */
export const GET = route(async (req: Request) => {
  const { q } = searchSchema.parse({ q: new URL(req.url).searchParams.get("q") ?? "" });
  const repo = await getRepository();
  const results = retrieve(await repo.listChunks(), q, { topK: 8 });
  return ok({
    query: q,
    results: results.map((r) => ({
      chunkId: r.chunk.id,
      documentId: r.chunk.documentId,
      documentTitle: r.chunk.documentTitle,
      index: r.chunk.index,
      content: r.chunk.content,
      score: Math.round(r.score * 1000) / 1000,
    })),
  });
});
