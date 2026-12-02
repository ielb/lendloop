import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { scheduleNotification } from "../notify";

type Status = Doc<"requests">["status"];
type Reason = Doc<"requests">["declineReason"];

const NEXT: Record<Status, Status[]> = {
  pending: ["approved", "declined", "cancelled"],
  approved: ["returned"],
  declined: [],
  cancelled: [],
  returned: [],
};

export const canMove = (from: Status, to: Status) => NEXT[from].includes(to);

/**
 * The only way a request changes status (Flow J, RQ-12).
 * Caller has already checked permission; this checks the transition.
 * Returns false when the move isn't allowed from the current status.
 */
export async function moveRequest(
  ctx: MutationCtx,
  request: Doc<"requests">,
  to: Status,
  reason?: Reason,
) {
  if (!canMove(request.status, to)) return false;
  const now = Date.now();
  await ctx.db.patch(request._id, {
    status: to,
    ...(to === "declined" ? { declineReason: reason, decidedAt: now } : {}),
    ...(to === "approved" ? { decidedAt: now } : {}),
    ...(to === "returned" ? { returnedAt: now } : {}),
  });
  await scheduleNotification(ctx, request._id, to); // NT-1
  return true;
}

export async function requestsFor(ctx: QueryCtx, toolId: Id<"tools">, status: Status) {
  return ctx.db
    .query("requests")
    .withIndex("by_tool_status", (q) => q.eq("toolId", toolId).eq("status", status))
    .collect();
}

/** Availability is derived: an approved loan covers `day`. */
export async function isOnLoan(ctx: QueryCtx, toolId: Id<"tools">, day: string) {
  const approved = await requestsFor(ctx, toolId, "approved");
  return approved.some((r) => r.startDate <= day && day <= r.endDate);
}
