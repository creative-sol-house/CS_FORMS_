import type { DiaryEntry, InquiryDoc } from "./types";

export const DIARY_MAX = 4000;

/** What the diary shows: new entries, plus notes saved before the diary existed. */
export interface DiaryItem {
  key: string;
  /** Set for diary entries only. Older notes have none and are read-only. */
  id?: string;
  text: string;
  /** Heading: the decision maker type the note is about */
  maker?: string;
  author: string;
  /** ISO time, or "" for an old note whose date was never recorded */
  at: string;
  editedAt?: string;
}

type DiaryLead = Pick<InquiryDoc, "notes" | "diary" | "auditLogs">;

/**
 * Notes used to be one text box that was overwritten on every save, but each
 * save also left a dated "Note" line in the activity log. Rebuild the old notes
 * from those lines. When a save only added to the note, show just the new part.
 */
function oldNotes(lead: DiaryLead): DiaryItem[] {
  const full = (lead.notes || "").trim();
  const logs = (lead.auditLogs || []).filter((l) => l.action === "Note" && !l.ref);
  const items: DiaryItem[] = [];
  let prev = "";

  logs.forEach((log, i) => {
    let text = (log.details || "").trim();
    if (!text || text === "(cleared)") { prev = ""; return; }
    // The log keeps only the first 500 characters; the latest note is stored in full
    if (i === logs.length - 1 && full.startsWith(text)) text = full;
    const added = prev && text.startsWith(prev) ? text.slice(prev.length).trim() : text;
    prev = text;
    if (added) items.push({ key: `old-${i}`, text: added, author: log.performedBy, at: log.timestamp });
  });

  if (full && !logs.length) items.push({ key: "old", text: full, author: "", at: "" });
  return items;
}

/** Every note on a lead, newest first. */
export function diaryItems(lead: DiaryLead): DiaryItem[] {
  const entries = (lead.diary || []).map((e: DiaryEntry) => ({
    key: e._id, id: e._id, text: e.text, maker: e.maker, author: e.author, at: e.at, editedAt: e.editedAt,
  }));
  const time = (i: DiaryItem) => (i.at ? new Date(i.at).getTime() : 0);
  return [...oldNotes(lead), ...entries].sort((a, b) => time(b) - time(a));
}

const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** "yyyy-mm-dd" in the viewer's own time zone, to match a date input. */
export function dayKey(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function dayLabel(iso: string): string {
  if (!iso) return "Earlier notes";
  const d = new Date(iso);
  const date = d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: "numeric" });
  const ago = Math.round((dayStart(new Date()) - dayStart(d)) / 86_400_000);
  return ago === 0 ? `Today · ${date}` : ago === 1 ? `Yesterday · ${date}` : date;
}

export function groupByDay(items: DiaryItem[]): { day: string; label: string; items: DiaryItem[] }[] {
  const groups: { day: string; label: string; items: DiaryItem[] }[] = [];
  for (const item of items) {
    const day = dayKey(item.at);
    const last = groups[groups.length - 1];
    if (last && last.day === day) last.items.push(item);
    else groups.push({ day, label: dayLabel(item.at), items: [item] });
  }
  return groups;
}
