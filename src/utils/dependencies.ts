import type { HacknPlanWorkItem } from '../types/hacknplan.js';

/** A work item that must be completed before another one. */
export interface PredecessorLink {
  predecessorId: number;
  isResolved: boolean;
  workItem?: HacknPlanWorkItem;
}

/**
 * Reads the response of GET /workitems/{id}/dependencies, which only lists the predecessors.
 *
 * The API returns an array of { workItem, isResolved }. The { predecessorId } shape and the
 * paginated { items } wrapper are accepted too.
 */
export function parsePredecessors(response: unknown): PredecessorLink[] {
  const entries: any[] = Array.isArray(response) ? response : ((response as any)?.items ?? []);
  const links: PredecessorLink[] = [];
  for (const entry of entries) {
    const predecessorId: number | undefined = entry.workItem?.workItemId ?? entry.predecessorId;
    if (predecessorId !== undefined) {
      links.push({ predecessorId, isResolved: entry.isResolved === true, workItem: entry.workItem });
    }
  }
  return links;
}
