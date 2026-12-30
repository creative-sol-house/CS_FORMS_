import type { InquiryDoc } from "@/lib/types";

// Download the whole list now and then, in case a lead was edited outside the app
const FULL_EVERY_MS = 10 * 60_000;

/**
 * Applies a "changes only" answer to the list we already have.
 * Returns the same array when nothing changed (so React has nothing to redraw),
 * or null when a lead is missing and the whole list has to be loaded.
 */
export function mergeLeads(current: InquiryDoc[], changed: InquiryDoc[], ids: string[]): InquiryDoc[] | null {
  const have = new Map(current.map((l) => [l._id, l]));
  const incoming = new Map(changed.map((l) => [l._id, l]));
  const next: InquiryDoc[] = [];
  for (const id of ids) {
    const mine = have.get(id);
    const theirs = incoming.get(id);
    if (!mine && !theirs) return null;
    const newer = !mine || (!!theirs && !(theirs.updatedAt < mine.updatedAt) && JSON.stringify(theirs) !== JSON.stringify(mine));
    next.push(newer ? theirs! : mine);
  }
  return next.length === current.length && next.every((l, i) => l === current[i]) ? current : next;
}

/** Loads a lead list, then keeps it up to date by asking only for changes. */
export function createLeadSync(url: string) {
  let since = "";
  let fullAt = 0;

  const get = async (u: string) => {
    const res = await fetch(u, { cache: "no-store" });
    return { status: res.status, json: res.status === 401 ? null : await res.json() };
  };

  const full = async () => {
    const r = await get(url);
    if (r.json?.success) {
      since = r.json.serverTime || "";
      fullAt = Date.now();
    }
    return { status: r.status, error: r.json?.error as string | undefined, leads: r.json?.success ? ((r.json.inquiries || []) as InquiryDoc[]) : null };
  };

  /** `current` is read after the answer arrives, so edits made meanwhile are kept. */
  const changes = async (current: () => InquiryDoc[]) => {
    if (!since || Date.now() - fullAt > FULL_EVERY_MS) return full();
    const r = await get(`${url}?since=${encodeURIComponent(since)}`);
    if (!r.json?.success) return { status: r.status, error: r.json?.error as string | undefined, leads: null };
    const leads = r.json.ids ? mergeLeads(current(), r.json.inquiries, r.json.ids) : (r.json.inquiries as InquiryDoc[]);
    if (!leads) return full();
    since = r.json.serverTime || "";
    return { status: r.status, error: undefined, leads };
  };

  return { full, changes };
}
