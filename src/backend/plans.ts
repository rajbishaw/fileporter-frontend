import type { Plan } from "@bindings/Plan";
import { api } from "./api";
import { collectPages } from "./paging";

export async function loadPlanActions(plan: Plan): Promise<Plan> {
  const actions = await collectPages(
    { items: plan.actions, nextCursor: plan.nextActionsCursor },
    (cursor) => api.planActions({ planId: plan.planId, cursor, limit: 500 }),
  );
  if (actions.length !== plan.actionCount) {
    throw new Error("The backend returned an incomplete preview. Please try again.");
  }
  return { ...plan, actions };
}
