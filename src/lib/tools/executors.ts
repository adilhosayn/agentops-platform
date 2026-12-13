import type { DemoOrder, SupportTicket, ToolName } from "../domain/types";
import { newId } from "../ids";
import type { Repository } from "../store/types";

export class ToolExecutionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ToolExecutionError";
  }
}

function publicOrder(o: DemoOrder) {
  return {
    order_id: o.id,
    status: o.status,
    items: o.items.map((i) => `${i.qty} x ${i.name}`),
    total: o.total,
    carrier: o.carrier ?? null,
    tracking_number: o.trackingNumber ?? null,
    placed_at: o.placedAt,
    refunded_amount: o.refundedAmount,
  };
}

/**
 * Executors act on the demo commerce backend. In production these would call
 * your order management system, help desk and billing provider.
 * They must only be invoked through executeIdempotent.
 */
export async function runTool(repo: Repository, tool: ToolName, args: Record<string, unknown>, context: { runId?: string }): Promise<unknown> {
  switch (tool) {
    case "order_lookup": {
      const order = await repo.getOrder(String(args.order_id));
      if (!order) return { found: false, order_id: args.order_id };
      return { found: true, ...publicOrder(order) };
    }
    case "create_ticket": {
      const ticket: SupportTicket = {
        id: newId("tkt"),
        subject: String(args.subject),
        description: String(args.description),
        priority: (args.priority as SupportTicket["priority"]) ?? "normal",
        customerEmail: args.customer_email ? String(args.customer_email) : undefined,
        createdAt: new Date().toISOString(),
        runId: context.runId,
      };
      await repo.insertTicket(ticket);
      return { ticket_id: ticket.id, priority: ticket.priority };
    }
    case "issue_refund": {
      const order = await repo.getOrder(String(args.order_id));
      if (!order) throw new ToolExecutionError(`Order ${args.order_id} not found`);
      const amount = Number(args.amount);
      const refundable = Math.round((order.total - order.refundedAmount) * 100) / 100;
      if (amount > refundable) throw new ToolExecutionError(`Refund $${amount.toFixed(2)} exceeds refundable balance $${refundable.toFixed(2)}`);
      const updated = { ...order, refundedAmount: Math.round((order.refundedAmount + amount) * 100) / 100 };
      await repo.updateOrder(updated);
      return { refund_id: newId("rfd"), order_id: order.id, amount, refunded_total: updated.refundedAmount };
    }
    case "account_change": {
      const customer = await repo.getCustomer(String(args.customer_email));
      if (!customer) throw new ToolExecutionError(`Customer ${args.customer_email} not found`);
      const field = String(args.field);
      const value = String(args.new_value);
      const before = field === "email" ? customer.email : field === "name" ? customer.name : customer.shippingAddress;
      const updated = { ...customer };
      if (field === "email") updated.email = value;
      else if (field === "name") updated.name = value;
      else updated.shippingAddress = value;
      await repo.updateCustomer(customer.email, updated);
      return { customer: customer.email, field, before, after: value };
    }
  }
}
