import { ok, route } from "@/lib/api/http";
import { getRepository } from "@/lib/store";
import { TOOLS } from "@/lib/tools/catalog";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export const GET = route(async () => {
  const repo = await getRepository();
  const [ledger, tickets, orders, settings] = await Promise.all([repo.listLedger(100), repo.listTickets(), repo.listOrders(), repo.getSettings()]);
  return ok({
    tools: TOOLS.map((t) => ({
      ...t,
      requiresApproval: t.alwaysRequiresApproval || (t.name === "create_ticket" && settings.approvalRules.requireApprovalForTickets),
    })),
    ledger,
    tickets,
    orders,
    rules: settings.approvalRules,
  });
});
