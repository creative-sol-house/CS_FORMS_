"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { InquiryDoc, SessionUser, meetingState, MEETING_BADGE } from "@/lib/types";
import LeadForm from "@/components/LeadForm";
import ManageLeadModal from "@/components/ManageLeadModal";

type Tab = "calendar" | "list";
type Scope = "all" | "today" | "upcoming" | "overdue" | "records";
type Tone = "indigo" | "emerald" | "rose" | "stone";

/* ───────────────────────── helpers ───────────────────────── */

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  return x;
};
const ymd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const ts = (l: InquiryDoc) => (l.scheduledFollowUp?.date ? new Date(l.scheduledFollowUp.date).getTime() : 0);
const byTime = (a: InquiryDoc, b: InquiryDoc) =>
  (a.scheduledFollowUp!.time || "").localeCompare(b.scheduledFollowUp!.time || "");
const nameOf = (l: InquiryDoc) => l.fullName || l.email || "Lead";

function fmtTime(lead: InquiryDoc) {
  const d = new Date(lead.scheduledFollowUp!.date);
  return d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function relDay(d: Date, today: Date): string {
  const diff = Math.round((startOfDay(d).getTime() - startOfDay(today).getTime()) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Tomorrow";
  if (diff === -1) return "Yesterday";
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  if (diff < -1 && diff > -7) return `${Math.abs(diff)} days ago`;
  return d.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: d.getFullYear() !== today.getFullYear() ? "numeric" : undefined,
  });
}

const STATUSES = ["Select", "Reached Out", "Pending", "Interested", "Call Back", "Approved", "Not Interested"];
const STATUS_PILL: Record<string, string> = {
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Not Interested": "bg-rose-50 text-rose-700 border-rose-200",
  Interested: "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Reached Out": "bg-orange-50 text-orange-700 border-orange-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  "Call Back": "bg-violet-50 text-violet-700 border-violet-200",
};

const AVATARS = [
  "bg-indigo-100 text-indigo-700",
  "bg-emerald-100 text-emerald-700",
  "bg-rose-100 text-rose-700",
  "bg-amber-100 text-amber-700",
  "bg-violet-100 text-violet-700",
  "bg-sky-100 text-sky-700",
];

const TONE = {
  indigo: { grad: "bg-indigo-600", dot: "bg-indigo-500", tile: "bg-indigo-50 text-indigo-700 border-indigo-100" },
  emerald: { grad: "bg-emerald-600", dot: "bg-emerald-500", tile: "bg-emerald-50 text-emerald-700 border-emerald-100" },
  rose: { grad: "bg-rose-600", dot: "bg-rose-500", tile: "bg-rose-50 text-rose-700 border-rose-100" },
  stone: { grad: "", dot: "bg-stone-400", tile: "bg-stone-50 text-stone-700 border-stone-200" },
};

const STATE_DOT = { open: "bg-indigo-500", done: "bg-emerald-500", cancelled: "bg-rose-500", approved: "bg-emerald-500" };

const card = "bg-white border border-stone-200 rounded-xl shadow-sm";
const focus = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50";
const field = `px-3 py-2 bg-white border border-stone-300 rounded-xl text-xs sm:text-sm text-black outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20`;

/* ───────────────────────── small atoms ───────────────────────── */

function Avatar({ name, size = "w-9 h-9 text-sm" }: { name: string; size?: string }) {
  const hash = [...name].reduce((a, c) => a + c.charCodeAt(0), 0);
  return (
    <span className={`${size} ${AVATARS[hash % AVATARS.length]} shrink-0 rounded-full flex items-center justify-center font-bold`}>
      {name.trim().charAt(0).toUpperCase() || "?"}
    </span>
  );
}

function StatusPill({ status }: { status: string }) {
  return (
    <span
      className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${
        STATUS_PILL[status] || "bg-stone-100 text-stone-700 border-stone-200"
      }`}
    >
      {status}
    </span>
  );
}

function MeetingPill({ lead }: { lead: InquiryDoc }) {
  const b = MEETING_BADGE[meetingState(lead)];
  return <span className={`shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider border ${b.cls}`}>{b.label}</span>;
}

function ClockIcon({ className = "w-3 h-3" }: { className?: string }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24" aria-hidden>
      <path strokeLinecap="round" strokeLinejoin="round" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
    </svg>
  );
}

function StatCard({
  label,
  value,
  tone,
  active,
  onClick,
}: {
  label: string;
  value: number;
  tone: Tone;
  active?: boolean;
  onClick: () => void;
}) {
  const grad = tone !== "stone";
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group relative overflow-hidden text-left p-3.5 sm:p-4 rounded-xl shadow-sm transition-colors ${focus} ${
        grad ? `${TONE[tone].grad} text-white` : "bg-white border border-stone-200 text-stone-800"
      } ${active ? "ring-2 ring-indigo-500 ring-offset-2" : ""}`}
    >
      <p className={`text-[10px] sm:text-[11px] font-bold uppercase tracking-wider ${grad ? "text-white/80" : "text-stone-400"}`}>
        {label}
      </p>
      <p className="text-3xl sm:text-4xl font-extrabold tabular-nums leading-tight mt-0.5">{value}</p>
      <p className={`text-[10px] mt-0.5 font-medium ${grad ? "text-white/70" : "text-stone-400"}`}>
        {active ? "Showing · tap to clear" : "Tap to filter"}
      </p>
    </button>
  );
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="py-8 px-4 text-center text-xs sm:text-sm text-stone-500">{children}</p>;
}

function MeetingRow({
  lead,
  tone,
  onPick,
  showDay,
}: {
  lead: InquiryDoc;
  tone: Tone;
  onPick: (l: InquiryDoc) => void;
  showDay?: boolean;
}) {
  const s = lead.scheduledFollowUp!;
  return (
    <li>
      <button
        onClick={() => onPick(lead)}
        className={`w-full text-left px-3 sm:px-4 py-3 flex items-center gap-3 hover:bg-stone-50 active:bg-stone-100 transition-colors ${focus}`}
      >
        <div className={`w-16 shrink-0 text-center rounded-2xl border py-1.5 ${TONE[tone].tile}`}>
          <p className="text-[11px] font-bold leading-tight">{fmtTime(lead)}</p>
          {showDay && <p className="text-[9px] opacity-70 leading-tight">{relDay(new Date(s.date), new Date())}</p>}
        </div>
        <Avatar name={nameOf(lead)} />
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-stone-800 truncate">{nameOf(lead)}</p>
          <p className="text-[11px] text-stone-500 truncate">
            {lead.assignedTo && <span className="text-indigo-700 font-medium">{lead.assignedTo} · </span>}
            {s.note ? `“${s.note}”` : lead.serviceCategory || "—"}
          </p>
        </div>
        {meetingState(lead) !== "open" && <MeetingPill lead={lead} />}
        <span className="hidden sm:inline-flex"><StatusPill status={lead.status} /></span>
      </button>
    </li>
  );
}

/* ───────────────────────── main ───────────────────────── */

export default function SchedulePage({ me }: { me: SessionUser }) {
  const [user, setUser] = useState<SessionUser | null>(me);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [leads, setLeads] = useState<InquiryDoc[]>([]);

  const [tab, setTab] = useState<Tab>("calendar");
  const [scope, setScope] = useState<Scope>("all");
  const [cursor, setCursor] = useState<Date>(startOfDay(new Date()));
  const [pickedDay, setPickedDay] = useState<string>(ymd(new Date()));
  const [search, setSearch] = useState("");
  const [assigneeFilter, setAssigneeFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [selected, setSelected] = useState<InquiryDoc | null>(null);
  const [editingLead, setEditingLead] = useState<InquiryDoc | null>(null);

  const isAdmin = user?.role === "admin";

  const loadSchedule = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/inquiries/schedule", { cache: "no-store" });
      if (res.status === 401) {
        setUser(null);
        return;
      }
      const json = await res.json();
      if (json.success) setLeads(json.inquiries || []);
      else setError(json.error || "Failed to load schedule");
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Network error");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    (async () => {
      try {
        await loadSchedule();
      } catch {}
      finally {
        setChecking(false);
      }
    })();
  }, []);

  const updateLead = async (id: string, updates: Partial<InquiryDoc>) => {
    let json;
    try {
      const res = await fetch("/api/admin/inquiries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, updates }),
      });
      json = await res.json();
    } catch {
      return setError("Couldn't save. Check your connection and try again.");
    }
    if (!json.success) return setError(json.error || "Couldn't save the change.");
    const updated = json.inquiry as InquiryDoc;
    setLeads((p) => p.map((l) => (l._id === id ? updated : l)));
    setSelected((p) => (p?._id === id ? updated : p));
  };

  const assigneeOptions = useMemo(
    () => Array.from(new Set(leads.map((l) => l.assignedTo?.trim()).filter(Boolean) as string[])).sort(),
    [leads]
  );

  const baseFiltered = useMemo(() => {
    const q = search.toLowerCase();
    return leads.filter((l) => {
      if (!l.scheduledFollowUp?.date) return false;
      if (assigneeFilter && (l.assignedTo || "") !== assigneeFilter) return false;
      if (statusFilter && l.status !== statusFilter) return false;
      if (!q) return true;
      return [l.fullName, l.email, (l as InquiryDoc & { companyName?: string }).companyName, l.scheduledFollowUp?.note, l.assignedTo].some(
        (v) => v?.toLowerCase?.().includes(q)
      );
    });
  }, [leads, assigneeFilter, statusFilter, search]);

  const now = new Date();
  const todayKey = ymd(now);
  const todayStart = startOfDay(now).getTime();
  const todayEnd = todayStart + 86400000 - 1;

  // Today / Upcoming / Overdue list open meetings only; finished ones go to Records
  const open = useMemo(() => baseFiltered.filter((l) => meetingState(l) === "open"), [baseFiltered]);
  const records = useMemo(
    () => baseFiltered.filter((l) => meetingState(l) !== "open").sort((a, b) => ts(b) - ts(a)),
    [baseFiltered]
  );

  const today = useMemo(
    () => open.filter((l) => ts(l) >= todayStart && ts(l) <= todayEnd).sort(byTime),
    [open, todayStart, todayEnd]
  );
  const upcoming = useMemo(
    () => open.filter((l) => ts(l) > todayEnd).sort((a, b) => ts(a) - ts(b)),
    [open, todayEnd]
  );
  const overdue = useMemo(
    () => open.filter((l) => ts(l) < todayStart).sort((a, b) => ts(b) - ts(a)),
    [open, todayStart]
  );
  const scoped =
    scope === "today" ? today : scope === "upcoming" ? upcoming : scope === "overdue" ? overdue : scope === "records" ? records : baseFiltered;

  const byDay = useMemo(() => {
    const map = new Map<string, InquiryDoc[]>();
    scoped.forEach((l) => {
      const k = ymd(new Date(l.scheduledFollowUp!.date));
      map.set(k, [...(map.get(k) || []), l]);
    });
    map.forEach((arr) => arr.sort(byTime));
    return map;
  }, [scoped]);

  const monthStart = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const monthEnd = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const days: Date[] = [];
  for (
    let d = startOfDay(addDays(monthStart, -monthStart.getDay()));
    d <= addDays(monthEnd, 6 - monthEnd.getDay());
    d = addDays(d, 1)
  ) {
    days.push(d);
  }

  const pickScope = (s: Scope) => {
    setScope((p) => (p === s ? "all" : s));
    if (s !== "all") setTab("list");
  };
  const clearAll = !!(search || assigneeFilter || statusFilter);

  if (checking)
    return <div className="min-h-[50vh] flex items-center justify-center text-black/70 text-sm animate-pulse">Loading your schedule…</div>;
  if (!user)
    return <div className="min-h-[50vh] flex items-center justify-center text-black/60 text-sm">Please sign in from the dashboard first.</div>;

  const showGroup = (g: Scope) => scope === "all" || scope === g;

  return (
    <div className="space-y-4 sm:space-y-5">
      {showGroup("today") && (
        <TodaySpotlight
          items={today}
          onPick={setSelected}
          onViewAll={() => {
            setScope("today");
            setTab("list");
          }}
        />
      )}

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5 sm:gap-4">
        <StatCard label="Today" value={today.length} tone="indigo" active={scope === "today"} onClick={() => pickScope("today")} />
        <StatCard label="Upcoming" value={upcoming.length} tone="emerald" active={scope === "upcoming"} onClick={() => pickScope("upcoming")} />
        <StatCard label="Overdue" value={overdue.length} tone="rose" active={scope === "overdue"} onClick={() => pickScope("overdue")} />
        <StatCard label="Records" value={records.length} tone="stone" active={scope === "records"} onClick={() => pickScope("records")} />
        <StatCard label="All Meetings" value={baseFiltered.length} tone="stone" active={scope === "all"} onClick={() => setScope("all")} />
      </div>

      {/* toolbar */}
      <div className={`${card} p-3 flex flex-col lg:flex-row lg:items-center gap-2.5`}>
        <div className="flex p-1 rounded-2xl bg-stone-100 border border-stone-200 self-start" role="tablist">
          {(["calendar", "list"] as Tab[]).map((t) => (
            <button
              key={t}
              role="tab"
              aria-selected={tab === t}
              onClick={() => setTab(t)}
              className={`px-4 py-1.5 text-xs font-bold rounded-xl capitalize transition-all ${focus} ${
                tab === t ? "bg-white text-indigo-700 shadow-sm" : "text-stone-500 hover:text-stone-800"
              }`}
            >
                            {t}
            </button>
          ))}
        </div>
        <input
          className={`${field} flex-1 min-w-40`}
          placeholder="Search client, note, assignee…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <div className="grid grid-cols-2 sm:flex gap-2">
          <select value={assigneeFilter} onChange={(e) => setAssigneeFilter(e.target.value)} className={field}>
            <option value="">All assignees</option>
            {assigneeOptions.map((a) => (
              <option key={a}>{a}</option>
            ))}
          </select>
          <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className={field}>
            <option value="">Any status</option>
            {STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          {clearAll && (
            <button
              onClick={() => {
                setSearch("");
                setAssigneeFilter("");
                setStatusFilter("");
              }}
              className={`${field} font-semibold text-stone-600 hover:bg-stone-50`}
            >
              Clear
            </button>
          )}
          <button
            onClick={loadSchedule}
            disabled={loading}
            className={`${field} font-semibold hover:bg-stone-50 disabled:opacity-50 ${clearAll ? "" : "col-span-2 sm:col-span-1"}`}
          >
            <span className={`inline-block ${loading ? "motion-safe:animate-spin" : ""}`}>↻</span> {loading ? "Loading" : "Refresh"}
          </button>
        </div>
      </div>

      {error && <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-2xl px-4 py-2.5">{error}</div>}

      {scope !== "all" && (
        <div className="flex items-center gap-2 text-xs">
          <span className="text-stone-500">Showing only</span>
          <span className="inline-flex items-center gap-1 pl-3 pr-1.5 py-1 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 font-bold uppercase tracking-wider text-[10px]">
            {scope}
            <button
              onClick={() => setScope("all")}
              title="Clear"
              aria-label="Clear filter"
              className="w-4 h-4 rounded-full hover:bg-indigo-100 text-indigo-600"
            >
              ✕
            </button>
          </span>
        </div>
      )}

      {tab === "calendar" ? (
        <CalendarView
          cursor={cursor}
          days={days}
          byDay={byDay}
          todayKey={todayKey}
          pickedDay={pickedDay}
          monthLabel={cursor.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
          onPrev={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1))}
          onNext={() => setCursor(new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1))}
          onToday={() => {
            setCursor(startOfDay(new Date()));
            setPickedDay(todayKey);
          }}
          onPickDay={(d) => {
            setPickedDay(ymd(d));
            if (d.getMonth() !== cursor.getMonth()) setCursor(new Date(d.getFullYear(), d.getMonth(), 1));
          }}
          onPick={setSelected}
        />
      ) : (
        <div className="space-y-4">
          {showGroup("today") && <Group title="Today" tone="indigo" items={today} onPick={setSelected} empty="No meetings today." />}
          {showGroup("upcoming") && (
            <Group title="Upcoming" tone="emerald" items={upcoming} onPick={setSelected} empty="No upcoming meetings." />
          )}
          {showGroup("overdue") && <Group title="Overdue" tone="rose" items={overdue} onPick={setSelected} empty="Nothing overdue." />}
          {showGroup("records") && <Group title="Records" tone="stone" items={records} onPick={setSelected} empty="No finished or cancelled meetings yet." />}
        </div>
      )}

      {selected && (
        <ManageLeadModal
          lead={selected}
          onClose={() => setSelected(null)}
          onUpdate={(updates) => updateLead(selected._id, updates)}
          onPatch={(patch) => {
            const id = selected._id;
            setLeads((p) => p.map((l) => (l._id === id ? { ...l, ...patch } : l)));
            setSelected((p) => (p?._id === id ? { ...p, ...patch } : p));
          }}
          onDelete={() => {}}
          developers={[]}
          isAdmin={isAdmin}
          currentUser={user.name}
          canEdit={true}
          canDelete={false}
          onEdit={() => {
            setEditingLead(selected);
            setSelected(null);
          }}
        />
      )}

      {editingLead && (
        <LeadForm
          consultantName={user.name}
          consultantId={user.userId}
          leadId={editingLead._id}
          lockedService={editingLead.serviceCategory}
          initialData={editingLead}
          onClose={() => setEditingLead(null)}
          onSaved={(updated) => {
            setLeads((prev) => prev.map((i) => (i._id === updated._id ? updated : i)));
            setEditingLead(null);
          }}
        />
      )}
    </div>
  );
}

/* ───────────────────────── today spotlight ───────────────────────── */

function TodaySpotlight({
  items,
  onPick,
  onViewAll,
}: {
  items: InquiryDoc[];
  onPick: (l: InquiryDoc) => void;
  onViewAll: () => void;
}) {
  return (
    <section className="relative overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
      <div className="relative p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 mb-3">
          <div className="flex items-center gap-3 min-w-0">
            <span className="w-10 h-10 rounded-2xl bg-indigo-600 text-white flex items-center justify-center text-lg font-extrabold shadow-sm shrink-0">
              {items.length}
            </span>
            <div className="min-w-0">
              <h3 className="text-sm sm:text-base font-bold text-indigo-900 leading-tight">Today’s Meetings</h3>
              <p className="text-[11px] text-indigo-700/70 truncate">
                {new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}
              </p>
            </div>
          </div>
          {items.length > 0 && (
            <button
              onClick={onViewAll}
              className={`shrink-0 text-[11px] font-bold text-indigo-700 hover:text-indigo-900 bg-white border border-indigo-200 rounded-full px-3 py-1.5 hover:bg-indigo-50 transition ${focus}`}
            >
              View all →
            </button>
          )}
        </div>

        {items.length === 0 ? (
          <p className="text-xs sm:text-sm text-indigo-800/80 bg-white/70 border border-indigo-100 rounded-2xl px-4 py-3">
            Nothing scheduled for today.
          </p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5">
            {items.slice(0, 6).map((l) => {
              const s = l.scheduledFollowUp!;
              return (
                <li key={l._id}>
                  <button
                    onClick={() => onPick(l)}
                    className={`w-full text-left rounded-2xl bg-white border border-indigo-100 hover:border-indigo-300 transition-colors p-3 ${focus}`}
                  >
                    <div className="flex items-center justify-between mb-2">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold">
                        <ClockIcon />
                        {fmtTime(l)}
                      </span>
                      <StatusPill status={l.status} />
                    </div>
                    <div className="flex items-center gap-2.5">
                      <Avatar name={nameOf(l)} size="w-8 h-8 text-xs" />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-stone-800 truncate">{nameOf(l)}</p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {l.assignedTo ? l.assignedTo : "Unassigned"}
                          {s.note ? ` · ${s.note}` : ""}
                        </p>
                      </div>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {items.length > 6 && <p className="text-[11px] text-indigo-700/70 mt-3">+{items.length - 6} more today — tap “View all”</p>}
      </div>
    </section>
  );
}

/* ───────────────────────── calendar ───────────────────────── */

function CalendarView({
  cursor,
  monthLabel,
  days,
  byDay,
  todayKey,
  pickedDay,
  onPrev,
  onNext,
  onToday,
  onPickDay,
  onPick,
}: {
  cursor: Date;
  monthLabel: string;
  days: Date[];
  byDay: Map<string, InquiryDoc[]>;
  todayKey: string;
  pickedDay: string;
  onPrev: () => void;
  onNext: () => void;
  onToday: () => void;
  onPickDay: (d: Date) => void;
  onPick: (l: InquiryDoc) => void;
}) {
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const nav = `w-8 h-8 rounded-full bg-white border border-stone-300 hover:bg-stone-50 hover:border-indigo-300 inline-flex items-center justify-center text-lg leading-none transition active:scale-95 ${focus}`;
  const dayItems = byDay.get(pickedDay) || [];
  const pickedDate = new Date(pickedDay + "T00:00:00");

  return (
    <div className="space-y-4">
      <div className={`${card} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-200 flex items-center justify-between bg-stone-50/60">
          <h3 className="text-base sm:text-lg font-bold text-stone-800">{monthLabel}</h3>
          <div className="flex items-center gap-1.5">
            <button
              onClick={onToday}
              className={`px-3 h-8 text-[11px] font-bold rounded-full bg-white border border-stone-300 hover:bg-stone-50 hover:border-indigo-300 transition ${focus}`}
            >
              Today
            </button>
            <button onClick={onPrev} aria-label="Previous month" className={nav}>
              ‹
            </button>
            <button onClick={onNext} aria-label="Next month" className={nav}>
              ›
            </button>
          </div>
        </div>

        <div className="grid grid-cols-7 border-b border-stone-200 bg-stone-50/30">
          {dow.map((d) => (
            <div key={d} className="py-2 text-[10px] font-bold uppercase tracking-wider text-stone-500 text-center">
              <span className="sm:hidden">{d[0]}</span>
              <span className="hidden sm:inline">{d}</span>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-7">
          {days.map((d) => {
            const key = ymd(d);
            const inMonth = d.getMonth() === cursor.getMonth();
            const isToday = key === todayKey;
            const picked = key === pickedDay;
            const items = byDay.get(key) || [];
            return (
              <div
                key={key}
                role="button"
                tabIndex={0}
                aria-label={d.toDateString()}
                onClick={() => onPickDay(d)}
                onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && onPickDay(d)}
                className={`min-h-14 sm:min-h-28 border-b border-r border-stone-100 p-1 sm:p-1.5 flex flex-col gap-1 cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-400 ${
                  inMonth ? "bg-white hover:bg-indigo-50/40" : "bg-stone-50/50 hover:bg-stone-50"
                } ${picked ? "bg-indigo-50/70! ring-2 ring-inset ring-indigo-300" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`text-[11px] font-bold w-6 h-6 flex items-center justify-center rounded-full ${
                      isToday ? "bg-indigo-600 text-white shadow-sm" : inMonth ? "text-stone-700" : "text-stone-400"
                    }`}
                  >
                    {d.getDate()}
                  </span>
                  {items.length > 0 && (
                    <span className="hidden sm:inline text-[10px] font-bold text-indigo-600 bg-indigo-50 rounded-full px-1.5">
                      {items.length}
                    </span>
                  )}
                </div>

                {/* mobile: dots */}
                {items.length > 0 && (
                  <div className="sm:hidden flex justify-center gap-0.5 flex-wrap">
                    {items.slice(0, 3).map((l) => (
                      <span key={l._id} className={`w-1.5 h-1.5 rounded-full ${STATE_DOT[meetingState(l)]}`} />
                    ))}
                  </div>
                )}

                {/* sm+: chips */}
                <div className="hidden sm:flex flex-col gap-0.5 overflow-hidden">
                  {items.slice(0, 3).map((l) => (
                    <button
                      key={l._id}
                      onClick={(e) => {
                        e.stopPropagation();
                        onPick(l);
                      }}
                      title={`${fmtTime(l)} · ${nameOf(l)} · ${MEETING_BADGE[meetingState(l)].label}`}
                      className={`text-left truncate text-[10px] px-1.5 py-0.5 rounded-md border ${MEETING_BADGE[meetingState(l)].cls} ${meetingState(l) === "cancelled" ? "line-through" : ""}`}
                    >
                      <span className="font-bold">{fmtTime(l)}</span> {nameOf(l)}
                    </button>
                  ))}
                  {items.length > 3 && <span className="text-[10px] text-stone-500 pl-1">+{items.length - 3} more</span>}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* day agenda */}
      <div className={`${card} overflow-hidden`}>
        <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/60 flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-indigo-500" />
          <h3 className="text-sm font-bold text-stone-800">
            {pickedDay === todayKey ? "Today" : pickedDate.toLocaleDateString(undefined, { weekday: "long", month: "short", day: "numeric" })}
          </h3>
          <span className="text-[10px] text-stone-500 bg-white border border-stone-200 rounded-full px-2">{dayItems.length}</span>
        </div>
        {dayItems.length === 0 ? (
          <Empty>Nothing planned for this day. Tap another date to peek.</Empty>
        ) : (
          <ul className="divide-y divide-stone-100">
            {dayItems.map((l) => (
              <MeetingRow key={l._id} lead={l} tone="indigo" onPick={onPick} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

/* ───────────────────────── list groups ───────────────────────── */

function Group({
  title,
  tone,
  items,
  onPick,
  empty,
}: {
  title: string;
  tone: Tone;
  items: InquiryDoc[];
  onPick: (l: InquiryDoc) => void;
  empty: string;
}) {
  return (
    <section className={`${card} overflow-hidden`}>
      <div className="px-4 py-3 border-b border-stone-200 bg-stone-50/60 flex items-center gap-2">
        <span className={`w-2.5 h-2.5 rounded-full ${TONE[tone].dot}`} />
        <h3 className="text-sm font-bold text-stone-800">{title}</h3>
        <span className="text-[10px] text-stone-500 bg-white border border-stone-200 rounded-full px-2">{items.length}</span>
      </div>
      {items.length === 0 ? (
        <Empty>{empty}</Empty>
      ) : (
        <ul className="divide-y divide-stone-100">
          {items.map((l) => (
            <MeetingRow key={l._id} lead={l} tone={tone} onPick={onPick} showDay />
          ))}
        </ul>
      )}
    </section>
  );
}