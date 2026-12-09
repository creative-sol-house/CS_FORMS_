/** Shared helpers for the User Analysis and Lead Analysis panels. Client-safe (no server imports). */

export const STATUS_ORDER = [
  "Select", "Reached Out", "Pending", "Interested", "Call Back", "Approved", "Not Interested",
] as const;

/** "Select" is shown to people as "Fresh". */
export const statusLabel = (s: string) => (s === "Select" ? "Fresh" : s);

export const STATUS_COLOR: Record<string, string> = {
  Select: "#78716c",
  "Reached Out": "#f97316",
  Pending: "#f59e0b",
  Interested: "#4f46e5",
  "Call Back": "#8b5cf6",
  Approved: "#10b981",
  "Not Interested": "#ef4444",
};

export const STATUS_PILL: Record<string, string> = {
  Select: "bg-stone-100 text-stone-700 border-stone-200",
  "Reached Out": "bg-orange-50 text-orange-700 border-orange-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  Interested: "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Call Back": "bg-violet-50 text-violet-700 border-violet-200",
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Not Interested": "bg-rose-50 text-rose-700 border-rose-200",
};

/** Statuses that still need work. */
export const OPEN_STATUSES = new Set(["Select", "Reached Out", "Pending", "Interested", "Call Back"]);
export const isOpen = (status?: string) => OPEN_STATUSES.has(status || "Select");

export const DAY = 86_400_000;

/** Local YYYY-MM-DD for a date input. */
export function isoDay(d: Date) {
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${d.getFullYear()}-${m}-${day}`;
}

export type Preset = "7d" | "30d" | "90d" | "month" | "lastMonth" | "year" | "all" | "custom";

export const PRESETS: [Preset, string][] = [
  ["7d", "7 days"],
  ["30d", "30 days"],
  ["90d", "90 days"],
  ["month", "This month"],
  ["lastMonth", "Last month"],
  ["year", "This year"],
  ["all", "All time"],
];

export function presetRange(p: Preset): { from: string; to: string } {
  const now = new Date();
  const ago = (n: number) => { const d = new Date(now); d.setDate(d.getDate() - n + 1); return isoDay(d); };
  switch (p) {
    case "7d": return { from: ago(7), to: isoDay(now) };
    case "30d": return { from: ago(30), to: isoDay(now) };
    case "90d": return { from: ago(90), to: isoDay(now) };
    case "month": return { from: isoDay(new Date(now.getFullYear(), now.getMonth(), 1)), to: isoDay(now) };
    case "lastMonth": return {
      from: isoDay(new Date(now.getFullYear(), now.getMonth() - 1, 1)),
      to: isoDay(new Date(now.getFullYear(), now.getMonth(), 0)),
    };
    case "year": return { from: isoDay(new Date(now.getFullYear(), 0, 1)), to: isoDay(now) };
    default: return { from: "", to: "" };
  }
}

/** Millisecond bounds (local time) for a from/to pair of YYYY-MM-DD strings. */
export function bounds(from: string, to: string) {
  const f = from ? new Date(`${from}T00:00:00`).getTime() : -Infinity;
  const t = to ? new Date(`${to}T23:59:59.999`).getTime() : Infinity;
  return { f, t, has: (d?: string | Date | null) => {
    if (!d) return false;
    const x = new Date(d).getTime();
    return x >= f && x <= t;
  } };
}

/** The window just before [from, to] with the same length, for "vs previous period". */
export function previousRange(from: string, to: string): { from: string; to: string } | null {
  if (!from || !to) return null;
  const f = new Date(`${from}T00:00:00`);
  const t = new Date(`${to}T00:00:00`);
  const days = Math.round((t.getTime() - f.getTime()) / DAY) + 1;
  const pt = new Date(f); pt.setDate(pt.getDate() - 1);
  const pf = new Date(pt); pf.setDate(pf.getDate() - days + 1);
  return { from: isoDay(pf), to: isoDay(pt) };
}

type Grain = "day" | "week" | "month";

/** Time buckets for a trend chart, sized to the range so a chart never has hundreds of points. */
export function buckets(from: string, to: string, dates: (string | Date)[]) {
  let start = from ? new Date(`${from}T00:00:00`) : null;
  const end = to ? new Date(`${to}T00:00:00`) : new Date();
  if (!start) {
    const min = dates.reduce((m, d) => Math.min(m, new Date(d).getTime()), Date.now());
    start = new Date(min);
  }
  start.setHours(0, 0, 0, 0);
  const span = (end.getTime() - start.getTime()) / DAY;
  const grain: Grain = span <= 45 ? "day" : span <= 210 ? "week" : "month";

  const keyOf = (d: Date): string => {
    const x = new Date(d); x.setHours(0, 0, 0, 0);
    if (grain === "week") { const dow = (x.getDay() + 6) % 7; x.setDate(x.getDate() - dow); }
    if (grain === "month") x.setDate(1);
    return isoDay(x);
  };
  const label = (k: string) => {
    const d = new Date(`${k}T00:00:00`);
    return grain === "month"
      ? d.toLocaleDateString(undefined, { month: "short", year: "2-digit" })
      : d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  };

  const keys: string[] = [];
  const cur = new Date(`${keyOf(start)}T00:00:00`);
  for (let guard = 0; cur.getTime() <= end.getTime() && guard < 400; guard++) {
    keys.push(isoDay(cur));
    if (grain === "day") cur.setDate(cur.getDate() + 1);
    else if (grain === "week") cur.setDate(cur.getDate() + 7);
    else cur.setMonth(cur.getMonth() + 1);
  }
  return { grain, keys, keyOf, label };
}

export const pct = (n: number, d: number) => (d > 0 ? Math.round((n / d) * 100) : 0);

export function relTime(d?: string | Date | null) {
  if (!d) return "Never";
  const ms = Date.now() - new Date(d).getTime();
  const m = Math.round(ms / 60000);
  if (m < 1) return "Just now";
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.round(h / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(d).toLocaleDateString();
}

export function fmtDays(days: number | null) {
  if (days === null || !isFinite(days)) return "—";
  if (days < 1) return `${Math.max(1, Math.round(days * 24))}h`;
  return `${days < 10 ? days.toFixed(1) : Math.round(days)}d`;
}

export const leadTitle = (l: any): string =>
  (l.clientType === "Business" && l.companyName?.trim?.()) || l.fullName || l.companyName || "Unnamed lead";

/** Count values into a sorted [{ name, count }] list, folding the tail into "Other". */
export function tally<T>(rows: T[], key: (r: T) => string | undefined, max = 8) {
  const map = new Map<string, number>();
  rows.forEach((r) => {
    const k = (key(r) || "").trim() || "Not set";
    map.set(k, (map.get(k) || 0) + 1);
  });
  const sorted = [...map.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count);
  if (sorted.length <= max) return sorted;
  const head = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1).reduce((n, r) => n + r.count, 0);
  return [...head, { name: "Other", count: rest }];
}

/** When a lead first got "Approved", from its audit log (falls back to updatedAt). */
export function approvedAt(l: any): Date | null {
  if (l.status !== "Approved") return null;
  const hit = (l.auditLogs || []).find(
    (a: any) => /Status:[^·]*→\s*"?Approved/.test(a.details || "")
  );
  return new Date(hit?.timestamp || l.updatedAt || l.createdAt);
}

/** When someone first moved a lead out of Fresh, from the audit log (null if not yet). */
export function firstTouchAt(l: any): Date | null {
  const logs = (l.auditLogs || [])
    .filter((a: any) => a.action !== "Created")
    .map((a: any) => new Date(a.timestamp).getTime())
    .filter((t: number) => !isNaN(t))
    .sort((a: number, b: number) => a - b);
  return logs.length ? new Date(logs[0]) : null;
}
