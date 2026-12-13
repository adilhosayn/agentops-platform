import { HttpError, ok, route } from "@/lib/api/http";
import { getRepository } from "@/lib/store";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

type Ctx = { params: Promise<{ id: string }> };

export const GET = route(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const repo = await getRepository();
  const document = await repo.getDocument(id);
  if (!document) throw new HttpError(404, "Document not found");
  const chunks = (await repo.listChunks(id)).map(({ embedding, ...c }) => ({ ...c, hasEmbedding: Boolean(embedding && embedding.length) }));
  return ok({ document, chunks });
});

export const DELETE = route(async (_req: Request, ctx: Ctx) => {
  const { id } = await ctx.params;
  const repo = await getRepository();
  if (!(await repo.deleteDocument(id))) throw new HttpError(404, "Document not found");
  return ok({ deleted: id });
});
