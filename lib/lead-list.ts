import type { QueryFilter } from "mongoose";
import Inquiry, { IInquiry } from "@/lib/Inquiry";

// Re-send anything saved shortly before the last answer, in case it was still being written then
const OVERLAP_MS = 30_000;

/**
 * Leads for a list, newest first.
 *
 * With ?since=<serverTime of the last answer> it returns only the leads saved
 * since then, plus the ids of everything still on the list, so the 45-second
 * refresh doesn't download every lead again. The browser puts the two together
 * with mergeLeads (lib/lead-sync.ts).
 */
export async function listLeads(query: QueryFilter<IInquiry>, sinceParam: string | null) {
  const serverTime = new Date().toISOString();
  const since = sinceParam ? new Date(sinceParam) : null;

  if (!since || isNaN(since.getTime())) {
    return { inquiries: await Inquiry.find(query).sort({ createdAt: -1 }).lean(), serverTime };
  }

  const changedAfter = new Date(since.getTime() - OVERLAP_MS);
  const [inquiries, all] = await Promise.all([
    Inquiry.find({ $and: [query, { updatedAt: { $gt: changedAfter } }] }).lean(),
    Inquiry.find(query).sort({ createdAt: -1 }).select("_id").lean(),
  ]);
  return { inquiries, ids: all.map((l) => String(l._id)), serverTime };
}
