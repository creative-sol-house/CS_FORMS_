"use client";
import { useEffect, useMemo, useState } from "react";
import { InquiryDoc } from "@/lib/types";
import {
  AreaChart, Area, BarChart, Bar, Cell, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import {
  STATUS_ORDER, STATUS_COLOR, STATUS_PILL, PRESETS, Preset, presetRange, bounds, previousRange, buckets,
  pct, relTime, fmtDays, leadTitle, tally, approvedAt, isOpen, statusLabel, DAY,
} from "@/lib/analytics";

type Member = { _id: string; name: string; email: string; phone: string; role: string; profilePicture: string; createdAt: string };
type Lead = any;
type SortKey = "name" | "handled" | "approved" | "conversion" | "fresh" | "open" | "stale" | "overdue" | "actions" | "lastActive";

const INK = "#78716c";
const GRID = "#e7e5e4";
const tipStyle = { borderRadius: 8, border: "1px solid #e7e5e4", fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,.06)" };
const STALE_DAYS = 7;

/* ── Per-person numbers ─────────────────────────────────────────── */
function statsFor(m: Member, leads: Lead[], has: (d?: string | Date | null) => boolean, service: string) {
  const isCreator = (l: Lead) => l.createdById === m._id || (!!l.createdBy && l.createdBy === m.name);
  const isAssignee = (l: Lead) => !!l.assignedTo && l.assignedTo === m.name;

  const mineAll = leads.filter((l) => (isCreator(l) || isAssignee(l)) && (!service || l.serviceCategory === service));
  const inRange = mineAll.filter((l) => has(l.createdAt));

  const created = inRange.filter(isCreator).length;
  const assigned = inRange.filter(isAssignee).length;
  const both = inRange.filter((l) => isCreator(l) && isAssignee(l)).length;

  const counts: Record<string, number> = {};
  STATUS_ORDER.forEach((s) => (counts[s] = 0));
  inRange.forEach((l) => { counts[l.status || "Select"] = (counts[l.status || "Select"] || 0) + 1; });

  const approved = counts["Approved"] || 0;
  const lost = counts["Not Interested"] || 0;
  const handled = inRange.length;

  // Current workload: everything open that sits with this person right now (not range-bound)
  const owns = (l: Lead) => (l.assignedTo ? isAssignee(l) : isCreator(l));
  const openNow = mineAll.filter((l) => owns(l) && isOpen(l.status));
  const fresh = openNow.filter((l) => (l.status || "Select") === "Select").length;
  const now = Date.now();
  const stale = openNow.filter((l) => now - new Date(l.updatedAt || l.createdAt).getTime() > STALE_DAYS * DAY);
  const meetings = mineAll.filter((l) => l.scheduledFollowUp?.date && owns(l));
  const upcoming = meetings.filter((l) => !["completed", "cancelled"].includes(l.scheduledFollowUp.status) && new Date(l.scheduledFollowUp.date).getTime() >= now);
  const overdue = meetings.filter((l) => !["completed", "cancelled"].includes(l.scheduledFollowUp.status) && new Date(l.scheduledFollowUp.date).getTime() < now && l.status !== "Approved");
  const meetingsDone = meetings.filter((l) => l.scheduledFollowUp.status === "completed" && has(l.scheduledFollowUp.date)).length;

  // Activity this person did in the range, across every lead
  let actions = 0, notes = 0, updates = 0, statusChanges = 0, messages = 0, followUps = 0;
  let lastActive = 0;
  const byWeekday = [0, 0, 0, 0, 0, 0, 0];
  leads.forEach((l) => {
    (l.auditLogs || []).forEach((a: any) => {
      if (a.performedBy !== m.name) return;
      const t = new Date(a.timestamp).getTime();
      if (t > lastActive) lastActive = t;
      if (!has(a.timestamp)) return;
      actions++;
      byWeekday[(new Date(a.timestamp).getDay() + 6) % 7]++;
      if (a.action === "Note") notes++;
      if (a.action === "Update") {
        updates++;
        if (/Status:/.test(a.details || "")) statusChanges++;
      }
    });
    (l.messages || []).forEach((msg: any) => {
      if (msg.sender !== m.name) return;
      const t = new Date(msg.timestamp).getTime();
      if (t > lastActive) lastActive = t;
      if (has(msg.timestamp)) messages++;
    });
    (l.followUps || []).forEach((f: any) => { if (f.loggedBy === m.name && has(f.date)) followUps++; });
  });

  // Speed: days from lead created to approved, for leads approved by this person's pipeline
  const closeTimes = inRange
    .map((l) => { const a = approvedAt(l); return a ? (a.getTime() - new Date(l.createdAt).getTime()) / DAY : null; })
    .filter((v): v is number => v !== null && v >= 0);
  const avgClose = closeTimes.length ? closeTimes.reduce((a, b) => a + b, 0) / closeTimes.length : null;

  return {
    member: m, leads: inRange, mineAll, created, assigned, both, handled, counts, approved, lost,
    conversion: pct(approved, handled), winRate: pct(approved, approved + lost),
    openNow, fresh, stale, upcoming, overdue, meetingsDone,
    actions, notes, updates, statusChanges, messages, followUps, byWeekday,
    lastActive: lastActive ? new Date(lastActive) : null, avgClose,
  };
}
type Stats = ReturnType<typeof statsFor>;

export default function UserAnalysisPanel({ onSelectLead }: { onSelectLead: (lead: InquiryDoc) => void }) {
  const [members, setMembers] = useState<Member[]>([]);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loadedAt, setLoadedAt] = useState<Date | null>(null);

  const [preset, setPreset] = useState<Preset>("30d");
  const [from, setFrom] = useState(presetRange("30d").from);
  const [to, setTo] = useState(presetRange("30d").to);
  const [service, setService] = useState("");
  const [role, setRole] = useState<"" | "admin" | "business_developer">("");
  const [sort, setSort] = useState<{ key: SortKey; dir: 1 | -1 }>({ key: "handled", dir: -1 });
  const [userId, setUserId] = useState("");
  const [opening, setOpening] = useState("");

  const load = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/user-analysis", { cache: "no-store", signal: AbortSignal.timeout(30_000) });
      const json = await res.json();
      if (!json.success) throw new Error(json.error || "Could not load the report");
      setMembers(json.users || []);
      setLeads(json.leads || []);
      setLoadedAt(new Date());
    } catch (e: any) {
      setError(e?.name === "TimeoutError" ? "The report took too long. Try again." : e.message || "Network error");
    } finally {
      setLoading(false);
    }
  };
  useEffect(() => { load(); }, []);

  const pickPreset = (p: Preset) => {
    setPreset(p);
    const r = presetRange(p);
    setFrom(r.from);
    setTo(r.to);
  };

  const { has } = useMemo(() => bounds(from, to), [from, to]);
  const prev = useMemo(() => previousRange(from, to), [from, to]);
  const prevHas = useMemo(() => (prev ? bounds(prev.from, prev.to).has : null), [prev]);

  const services = useMemo(
    () => Array.from(new Set(leads.map((l) => l.serviceCategory).filter(Boolean))).sort() as string[],
    [leads]
  );

  const team: Stats[] = useMemo(
    () => members.filter((m) => !role || m.role === role).map((m) => statsFor(m, leads, has, service)),
    [members, leads, has, service, role]
  );

  const sorted = useMemo(() => {
    const val = (s: Stats): number | string => {
      switch (sort.key) {
        case "name": return s.member.name.toLowerCase();
        case "handled": return s.handled;
        case "approved": return s.approved;
        case "conversion": return s.handled ? s.conversion : -1;
        case "fresh": return s.fresh;
        case "open": return s.openNow.length;
        case "stale": return s.stale.length;
        case "overdue": return s.overdue.length;
        case "actions": return s.actions;
        case "lastActive": return s.lastActive?.getTime() || 0;
      }
    };
    return [...team].sort((a, b) => {
      const x = val(a), y = val(b);
      return (x < y ? -1 : x > y ? 1 : 0) * sort.dir;
    });
  }, [team, sort]);

  useEffect(() => {
    if (userId && !members.some((m) => m._id === userId)) setUserId("");
  }, [members, userId]);

  // Team totals (a lead created by one person and assigned to another counts once)
  const totals = useMemo(() => {
    const scoped = leads.filter((l) => has(l.createdAt) && (!service || l.serviceCategory === service));
    const approved = scoped.filter((l) => l.status === "Approved").length;
    const lost = scoped.filter((l) => l.status === "Not Interested").length;
    const prevScoped = prevHas ? leads.filter((l) => prevHas(l.createdAt) && (!service || l.serviceCategory === service)) : null;
    const active = team.filter((s) => s.actions > 0 || s.messages > 0).length;
    return {
      leads: scoped.length,
      prevLeads: prevScoped?.length ?? null,
      approved,
      prevApproved: prevScoped ? prevScoped.filter((l) => l.status === "Approved").length : null,
      conversion: pct(approved, scoped.length),
      winRate: pct(approved, approved + lost),
      unassignedFresh: leads.filter((l) => (l.status || "Select") === "Select" && !l.assignedTo).length,
      overdue: team.reduce((n, s) => n + s.overdue.length, 0),
      stale: team.reduce((n, s) => n + s.stale.length, 0),
      active,
    };
  }, [leads, has, prevHas, service, team]);

  const compare = useMemo(
    () => [...team]
      .filter((s) => s.handled > 0)
      .sort((a, b) => b.handled - a.handled)
      .slice(0, 12)
      .map((s) => ({
        name: s.member.name.split(" ")[0],
        full: s.member.name,
        Approved: s.approved,
        "In progress": s.handled - s.approved - s.lost,
        "Not interested": s.lost,
      })),
    [team]
  );

  const selected = useMemo(() => team.find((s) => s.member._id === userId) || null, [team, userId]);

  const openLead = async (id: string) => {
    setOpening(id);
    try {
      const json = await (await fetch(`/api/admin/inquiries?focus=${encodeURIComponent(id)}`, { cache: "no-store", signal: AbortSignal.timeout(15_000) })).json();
      if (json.success && json.inquiries?.[0]) onSelectLead(json.inquiries[0]);
    } catch {} finally { setOpening(""); }
  };

  const toggleSort = (key: SortKey) =>
    setSort((s) => (s.key === key ? { key, dir: (s.dir * -1) as 1 | -1 } : { key, dir: key === "name" ? 1 : -1 }));

  if (loading && !leads.length) return <PanelSkeleton />;
  if (error && !leads.length)
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm font-semibold text-rose-800">{error}</p>
        <button onClick={load} className="mt-3 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">Try again</button>
      </div>
    );

  return (
    <div className="space-y-4 sm:space-y-5 text-black">
      {/* ── FILTERS ── */}
      <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4">
        <div className="flex flex-wrap items-center gap-1.5">
          {PRESETS.map(([k, label]) => (
            <button
              key={k}
              onClick={() => pickPreset(k)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                preset === k ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200"
              }`}
            >
              {label}
            </button>
          ))}
          <div className="ml-auto flex items-center gap-2 text-[11px] text-stone-500">
            {loadedAt && <span>Updated {relTime(loadedAt)}</span>}
            <button
              onClick={load}
              disabled={loading}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Field label="From">
            <input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }} className={inputCls} />
          </Field>
          <Field label="To">
            <input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPreset("custom"); }} className={inputCls} />
          </Field>
          <Field label="Service">
            <select value={service} onChange={(e) => setService(e.target.value)} className={inputCls}>
              <option value="">All services</option>
              {services.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Role">
            <select value={role} onChange={(e) => setRole(e.target.value as any)} className={inputCls}>
              <option value="">Everyone</option>
              <option value="business_developer">Business developers</option>
              <option value="admin">Admins</option>
            </select>
          </Field>
        </div>
      </div>

      {/* ── TEAM KPIs ── */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-6">
        <Kpi label="Leads in range" value={totals.leads} delta={delta(totals.leads, totals.prevLeads)} hint={prev ? "vs previous period" : "all time"} />
        <Kpi label="Approved" value={totals.approved} delta={delta(totals.approved, totals.prevApproved)} hint={`${totals.conversion}% of leads`} tone="emerald" />
        <Kpi label="Win rate" value={`${totals.winRate}%`} hint="Approved ÷ closed" tone="indigo" />
        <Kpi label="Active people" value={`${totals.active}/${team.length}`} hint="Did anything in range" />
        <Kpi label="Fresh, unassigned" value={totals.unassignedFresh} hint="Waiting for an owner" tone={totals.unassignedFresh ? "amber" : undefined} />
        <Kpi label="Overdue meetings" value={totals.overdue} hint={`${totals.stale} leads idle ${STALE_DAYS}d+`} tone={totals.overdue ? "rose" : undefined} />
      </div>

      {/* ── LEADERBOARD ── */}
      <Card
        title="Team leaderboard"
        sub="Leads each person created or was assigned in the range. Workload columns show what sits with them right now. Click a person for the full picture."
      >
        <div className="-mx-4 overflow-x-auto sm:-mx-5">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-y border-stone-200 bg-stone-50 text-left text-[10.5px] font-bold uppercase tracking-wider text-stone-500">
                <Th k="name" sort={sort} on={toggleSort} className="pl-4 sm:pl-5">Person</Th>
                <Th k="handled" sort={sort} on={toggleSort} right>Leads</Th>
                <Th k="approved" sort={sort} on={toggleSort} right>Approved</Th>
                <Th k="conversion" sort={sort} on={toggleSort}>Conversion</Th>
                <Th k="fresh" sort={sort} on={toggleSort} right>Fresh</Th>
                <Th k="open" sort={sort} on={toggleSort} right>Open now</Th>
                <Th k="stale" sort={sort} on={toggleSort} right>Idle {STALE_DAYS}d+</Th>
                <Th k="overdue" sort={sort} on={toggleSort} right>Overdue mtgs</Th>
                <Th k="actions" sort={sort} on={toggleSort} right>Actions</Th>
                <Th k="lastActive" sort={sort} on={toggleSort} className="pr-4 sm:pr-5">Last active</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {sorted.map((s, idx) => (
                <tr
                  key={s.member._id}
                  onClick={() => setUserId(s.member._id === userId ? "" : s.member._id)}
                  className={`cursor-pointer transition-colors ${s.member._id === userId ? "bg-indigo-50/70" : "hover:bg-stone-50"}`}
                >
                  <td className="py-2.5 pl-4 pr-3 sm:pl-5">
                    <div className="flex items-center gap-2.5">
                      <span className="w-4 text-right text-[11px] tabular-nums text-stone-400">{sort.key !== "name" ? idx + 1 : ""}</span>
                      <Avatar m={s.member} />
                      <div className="min-w-0">
                        <p className="truncate font-semibold text-stone-900">{s.member.name}</p>
                        <p className="text-[10.5px] text-stone-500">
                          {s.member.role === "admin" ? "Admin" : "Business developer"} · {s.created} created · {s.assigned} assigned
                        </p>
                      </div>
                    </div>
                  </td>
                  <Num v={s.handled} />
                  <Num v={s.approved} cls="text-emerald-700 font-semibold" />
                  <td className="px-3 py-2.5">
                    <Meter value={s.handled ? s.conversion : null} />
                  </td>
                  <Num v={s.fresh} cls={s.fresh ? "text-amber-700 font-semibold" : ""} />
                  <Num v={s.openNow.length} />
                  <Num v={s.stale.length} cls={s.stale.length ? "text-orange-700 font-semibold" : ""} />
                  <Num v={s.overdue.length} cls={s.overdue.length ? "text-rose-700 font-semibold" : ""} />
                  <Num v={s.actions} />
                  <td className="py-2.5 pl-3 pr-4 text-xs text-stone-600 sm:pr-5">
                    <span className="inline-flex items-center gap-1.5">
                      <span className={`h-2 w-2 rounded-full ${activeDot(s.lastActive)}`} />
                      {relTime(s.lastActive)}
                    </span>
                  </td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr><td colSpan={10} className="py-10 text-center text-sm text-stone-500">No team members match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </Card>

      {/* ── COMPARISON ── */}
      {compare.length > 0 && (
        <Card title="Outcomes by person" sub="Leads in range, split by where they ended up">
          <div className="h-64 sm:h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={compare} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                <XAxis dataKey="name" tick={{ fill: INK, fontSize: 11 }} axisLine={false} tickLine={false} interval={0} />
                <YAxis tick={{ fill: INK, fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip contentStyle={tipStyle} cursor={{ fill: "#f5f5f4" }} labelFormatter={(_, p: any) => p?.[0]?.payload?.full || ""} />
                <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="Approved" stackId="a" fill={STATUS_COLOR.Approved} stroke="#fff" strokeWidth={1} />
                <Bar dataKey="In progress" stackId="a" fill={STATUS_COLOR.Interested} stroke="#fff" strokeWidth={1} />
                <Bar dataKey="Not interested" stackId="a" fill={STATUS_COLOR["Not Interested"]} stroke="#fff" strokeWidth={1} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </Card>
      )}

      {/* ── PERSON DETAIL ── */}
      {selected ? (
        <PersonDetail
          s={selected}
          from={from}
          to={to}
          onClose={() => setUserId("")}
          onOpen={openLead}
          opening={opening}
        />
      ) : (
        <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 px-4 py-8 text-center">
          <p className="text-sm font-semibold text-stone-700">Pick someone in the leaderboard</p>
          <p className="mt-1 text-xs text-stone-500">You&apos;ll see their pipeline, activity, meetings and every lead they own.</p>
        </div>
      )}
    </div>
  );
}

/* ═══════════════════════ PERSON DETAIL ═══════════════════════ */
function PersonDetail({ s, from, to, onClose, onOpen, opening }: {
  s: Stats; from: string; to: string; onClose: () => void; onOpen: (id: string) => void; opening: string;
}) {
  const m = s.member;
  const [tab, setTab] = useState<"attention" | "leads">("attention");
  const [status, setStatus] = useState("");
  const [rel, setRel] = useState<"" | "Created" | "Assigned" | "Both">("");
  const [q, setQ] = useState("");

  useEffect(() => { setStatus(""); setRel(""); setQ(""); }, [m._id]);

  const relOf = (l: Lead): "Created" | "Assigned" | "Both" => {
    const c = l.createdById === m._id || l.createdBy === m.name;
    const a = l.assignedTo === m.name;
    return c && a ? "Both" : c ? "Created" : "Assigned";
  };

  const trend = useMemo(() => {
    const b = buckets(from, to, s.leads.map((l) => l.createdAt));
    const map = new Map(b.keys.map((k) => [k, { leads: 0, approved: 0 }]));
    s.leads.forEach((l) => {
      const row = map.get(b.keyOf(new Date(l.createdAt)));
      if (!row) return;
      row.leads++;
      if (l.status === "Approved") row.approved++;
    });
    return { grain: b.grain, data: b.keys.map((k) => ({ label: b.label(k), Leads: map.get(k)!.leads, Approved: map.get(k)!.approved })) };
  }, [s.leads, from, to]);

  const statusData = STATUS_ORDER.map((st) => ({ name: statusLabel(st), key: st, value: s.counts[st] || 0 })).filter((d) => d.value > 0);
  const serviceData = tally(s.leads, (l) => l.serviceCategory, 7);
  const sourceData = tally(s.leads, (l) => l.sourceName, 6);
  const weekday = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d, i) => ({ name: d, Actions: s.byWeekday[i] }));

  const attention = useMemo(() => {
    const rows: { lead: Lead; why: string; tone: string; when?: string }[] = [];
    s.overdue.forEach((l) => rows.push({ lead: l, why: "Meeting overdue", tone: "rose", when: l.scheduledFollowUp.date }));
    s.openNow.filter((l) => (l.status || "Select") === "Select").forEach((l) =>
      rows.push({ lead: l, why: l.assignedTo === m.name ? "Assigned, not worked yet" : "Fresh, not worked yet", tone: "amber", when: l.createdAt }));
    s.stale.filter((l) => (l.status || "Select") !== "Select").forEach((l) =>
      rows.push({ lead: l, why: `No update in ${Math.floor((Date.now() - new Date(l.updatedAt).getTime()) / DAY)} days`, tone: "orange", when: l.updatedAt }));
    s.upcoming.forEach((l) => rows.push({ lead: l, why: "Meeting coming up", tone: "indigo", when: l.scheduledFollowUp.date }));
    const seen = new Set<string>();
    return rows.filter((r) => (seen.has(r.lead._id + r.why) ? false : (seen.add(r.lead._id + r.why), true)));
  }, [s, m.name]);

  const rows = useMemo(() => {
    const qq = q.trim().toLowerCase();
    return s.leads.filter((l) =>
      (!status || (l.status || "Select") === status) &&
      (!rel || relOf(l) === rel) &&
      (!qq || [l.fullName, l.companyName, l.email, l.phone, l.industry, l.serviceCategory].some((v) => v?.toLowerCase?.().includes(qq))));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.leads, status, rel, q]);

  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3 border-b border-stone-200 bg-gradient-to-r from-stone-900 to-stone-800 px-4 py-4 text-white sm:px-5">
        <Avatar m={m} size="lg" dark />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-lg font-bold">{m.name}</h2>
          <p className="truncate text-xs text-stone-300">
            {m.role === "admin" ? "Admin" : "Business developer"} · {m.email}{m.phone ? ` · ${m.phone}` : ""}
          </p>
          <p className="mt-0.5 text-[11px] text-stone-400">
            Last active {relTime(s.lastActive)} · member since {new Date(m.createdAt).toLocaleDateString()}
          </p>
        </div>
        <button onClick={onClose} className="rounded-lg bg-white/10 px-3 py-1.5 text-xs font-semibold hover:bg-white/20">Close</button>
      </div>

      {/* KPIs */}
      <div className="grid grid-cols-2 divide-x divide-y divide-stone-100 border-b border-stone-200 sm:grid-cols-4 lg:grid-cols-8 lg:divide-y-0">
        <Mini label="Leads handled" value={s.handled} hint={`${s.created} created · ${s.assigned} assigned`} />
        <Mini label="Approved" value={s.approved} hint={`${s.conversion}% conversion`} tone="text-emerald-700" />
        <Mini label="Win rate" value={`${s.winRate}%`} hint={`${s.approved} won · ${s.lost} lost`} />
        <Mini label="Avg time to win" value={fmtDays(s.avgClose)} hint="Created → approved" />
        <Mini label="Open now" value={s.openNow.length} hint={`${s.fresh} still fresh`} tone={s.fresh ? "text-amber-700" : undefined} />
        <Mini label="Meetings" value={s.upcoming.length} hint={`${s.overdue.length} overdue · ${s.meetingsDone} done`} tone={s.overdue.length ? "text-rose-700" : undefined} />
        <Mini label="Actions" value={s.actions} hint={`${s.statusChanges} status · ${s.notes} notes`} />
        <Mini label="Messages sent" value={s.messages} hint={`${s.followUps} follow-ups logged`} />
      </div>

      {/* Status strip */}
      {s.handled > 0 && (
        <div className="border-b border-stone-200 px-4 py-3 sm:px-5">
          <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full">
            {STATUS_ORDER.filter((st) => s.counts[st]).map((st) => (
              <div key={st} title={`${statusLabel(st)}: ${s.counts[st]}`} style={{ width: `${(s.counts[st] / s.handled) * 100}%`, background: STATUS_COLOR[st] }} />
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1">
            {STATUS_ORDER.filter((st) => s.counts[st]).map((st) => (
              <button key={st} onClick={() => { setStatus(st); setTab("leads"); }} className="inline-flex items-center gap-1.5 text-[11px] text-stone-600 hover:text-stone-900">
                <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[st] }} />
                {statusLabel(st)} <span className="font-semibold tabular-nums text-stone-900">{s.counts[st]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Charts */}
      <div className="grid grid-cols-1 divide-y divide-stone-200 border-b border-stone-200 lg:grid-cols-2 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <ChartTitle sub={`Per ${trend.grain}`}>Leads and approvals</ChartTitle>
          <div className="h-56">
            {s.leads.length ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend.data} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
                  <defs>
                    <linearGradient id="uaLeads" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} /><stop offset="95%" stopColor="#4f46e5" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                  <XAxis dataKey="label" tick={{ fill: INK, fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={16} />
                  <YAxis tick={{ fill: INK, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tipStyle} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="Leads" stroke="#4f46e5" strokeWidth={2} fill="url(#uaLeads)" />
                  <Area type="monotone" dataKey="Approved" stroke={STATUS_COLOR.Approved} strokeWidth={2} fill="transparent" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <Empty />}
          </div>
        </div>
        <div className="p-4 sm:p-5">
          <ChartTitle sub="Actions logged, by weekday">When they work</ChartTitle>
          <div className="h-56">
            {s.actions ? (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={weekday} margin={{ top: 6, right: 6, left: -22, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                  <XAxis dataKey="name" tick={{ fill: INK, fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis tick={{ fill: INK, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tipStyle} cursor={{ fill: "#f5f5f4" }} />
                  <Bar dataKey="Actions" fill="#6366f1" radius={[4, 4, 0, 0]} maxBarSize={36} />
                </BarChart>
              </ResponsiveContainer>
            ) : <Empty text="No activity in this range" />}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 divide-y divide-stone-200 border-b border-stone-200 lg:grid-cols-3 lg:divide-x lg:divide-y-0">
        <div className="p-4 sm:p-5">
          <ChartTitle>Status</ChartTitle>
          <HBar rows={statusData.map((d) => ({ name: d.name, count: d.value, color: STATUS_COLOR[d.key] }))} total={s.handled} />
        </div>
        <div className="p-4 sm:p-5">
          <ChartTitle>Services</ChartTitle>
          <HBar rows={serviceData} total={s.handled} />
        </div>
        <div className="p-4 sm:p-5">
          <ChartTitle>Lead sources</ChartTitle>
          <HBar rows={sourceData} total={s.handled} />
        </div>
      </div>

      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-stone-200 px-4 pt-3 sm:px-5">
        {([["attention", `Needs attention (${attention.length})`], ["leads", `All leads (${s.leads.length})`]] as const).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`-mb-px border-b-2 px-3 py-2 text-xs font-semibold transition-colors ${tab === k ? "border-indigo-600 text-indigo-700" : "border-transparent text-stone-500 hover:text-stone-800"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === "attention" ? (
        attention.length === 0 ? (
          <p className="px-5 py-10 text-center text-sm text-stone-500">Nothing waiting. Every lead with {m.name.split(" ")[0]} is moving.</p>
        ) : (
          <ul className="max-h-[28rem] divide-y divide-stone-100 overflow-y-auto">
            {attention.map((r, i) => (
              <li key={i} className="flex items-center gap-3 px-4 py-2.5 sm:px-5">
                <span className={`h-2 w-2 shrink-0 rounded-full ${TONE_DOT[r.tone]}`} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-stone-900">{leadTitle(r.lead)}</p>
                  <p className="text-[11px] text-stone-500">
                    {r.why}{r.when ? ` · ${new Date(r.when).toLocaleDateString()}` : ""} · {r.lead.serviceCategory || "General"}
                  </p>
                </div>
                <StatusPill s={r.lead.status} />
                <OpenBtn busy={opening === r.lead._id} onClick={() => onOpen(r.lead._id)} />
              </li>
            ))}
          </ul>
        )
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 border-b border-stone-200 bg-stone-50/60 px-4 py-2.5 sm:px-5">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className={smallInput}>
              <option value="">All statuses</option>
              {STATUS_ORDER.map((st) => <option key={st} value={st}>{statusLabel(st)}</option>)}
            </select>
            <select value={rel} onChange={(e) => setRel(e.target.value as any)} className={smallInput}>
              <option value="">Created or assigned</option>
              <option value="Created">Created only</option>
              <option value="Assigned">Assigned only</option>
              <option value="Both">Created and assigned</option>
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, company, phone…" className={`${smallInput} min-w-0 flex-1 sm:max-w-xs`} />
            <span className="ml-auto text-[11px] text-stone-500">{rows.length} shown</span>
          </div>
          <div className="max-h-[28rem] overflow-auto">
            <table className="w-full min-w-[720px] text-sm">
              <thead className="sticky top-0 z-10 bg-stone-50">
                <tr className="border-b border-stone-200 text-left text-[10.5px] font-bold uppercase tracking-wider text-stone-500">
                  <th className="px-4 py-2 sm:px-5">Client</th>
                  <th className="px-3 py-2">Role</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Service</th>
                  <th className="px-3 py-2">Source</th>
                  <th className="px-3 py-2">Created</th>
                  <th className="px-3 py-2">Last update</th>
                  <th className="px-4 py-2 sm:px-5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-100">
                {rows.map((l) => {
                  const r = relOf(l);
                  return (
                    <tr key={l._id} className="hover:bg-stone-50/70">
                      <td className="px-4 py-2.5 sm:px-5">
                        <p className="max-w-[16rem] truncate font-semibold text-stone-900">{leadTitle(l)}</p>
                        <p className="max-w-[16rem] truncate text-[11px] text-stone-500">{l.email || l.phone}</p>
                      </td>
                      <td className="px-3 py-2.5">
                        <span className={`rounded border px-1.5 py-0.5 text-[9.5px] font-bold uppercase tracking-wider ${REL_CLS[r]}`}>{r}</span>
                        {r === "Created" && l.assignedTo && <p className="mt-0.5 text-[10px] text-stone-500">now with {l.assignedTo}</p>}
                      </td>
                      <td className="px-3 py-2.5"><StatusPill s={l.status} /></td>
                      <td className="px-3 py-2.5 text-xs text-stone-700">{l.serviceCategory || "—"}</td>
                      <td className="px-3 py-2.5 text-xs text-stone-700">{l.sourceName || "—"}</td>
                      <td className="px-3 py-2.5 text-xs text-stone-500">{new Date(l.createdAt).toLocaleDateString()}</td>
                      <td className="px-3 py-2.5 text-xs text-stone-500">{relTime(l.updatedAt)}</td>
                      <td className="px-4 py-2.5 text-right sm:px-5"><OpenBtn busy={opening === l._id} onClick={() => onOpen(l._id)} /></td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr><td colSpan={8} className="py-10 text-center text-sm text-stone-500">No leads match.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
  );
}

/* ═══════════════════════ SMALL PIECES ═══════════════════════ */
const inputCls = "w-full rounded-lg border border-stone-300 bg-white px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";
const smallInput = "rounded-lg border border-stone-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-indigo-500";
const TONE_DOT: Record<string, string> = { rose: "bg-rose-500", amber: "bg-amber-500", orange: "bg-orange-500", indigo: "bg-indigo-500" };
const REL_CLS = {
  Created: "bg-indigo-50 text-indigo-700 border-indigo-200",
  Assigned: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Both: "bg-amber-50 text-amber-700 border-amber-200",
};

function delta(now: number, before: number | null) {
  if (before === null) return null;
  if (before === 0) return now > 0 ? { up: true, text: "new" } : null;
  const d = Math.round(((now - before) / before) * 100);
  return d === 0 ? { up: true, text: "±0%" } : { up: d > 0, text: `${d > 0 ? "+" : ""}${d}%` };
}

function activeDot(d: Date | null) {
  if (!d) return "bg-stone-300";
  const h = (Date.now() - d.getTime()) / 36e5;
  return h < 24 ? "bg-emerald-500" : h < 24 * 7 ? "bg-amber-400" : "bg-stone-300";
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">{label}</span>
      {children}
    </label>
  );
}

const KPI_TONE: Record<string, string> = {
  emerald: "text-emerald-700", indigo: "text-indigo-700", amber: "text-amber-700", rose: "text-rose-700",
};
function Kpi({ label, value, hint, tone, delta: d }: { label: string; value: number | string; hint?: string; tone?: string; delta?: { up: boolean; text: string } | null }) {
  return (
    <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4">
      <p className="text-[10.5px] font-bold uppercase tracking-wider text-stone-500">{label}</p>
      <div className="mt-1 flex items-baseline gap-2">
        <p className={`text-2xl font-bold tabular-nums ${tone ? KPI_TONE[tone] : "text-stone-900"}`}>{value}</p>
        {d && (
          <span className={`rounded-full px-1.5 py-0.5 text-[10px] font-bold ${d.up ? "bg-emerald-50 text-emerald-700" : "bg-rose-50 text-rose-700"}`}>
            {d.up ? "▲" : "▼"} {d.text}
          </span>
        )}
      </div>
      {hint && <p className="mt-0.5 text-[11px] text-stone-500">{hint}</p>}
    </div>
  );
}

function Mini({ label, value, hint, tone }: { label: string; value: number | string; hint?: string; tone?: string }) {
  return (
    <div className="px-4 py-3">
      <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500">{label}</p>
      <p className={`mt-0.5 text-xl font-bold tabular-nums ${tone || "text-stone-900"}`}>{value}</p>
      {hint && <p className="mt-0.5 text-[10.5px] text-stone-500">{hint}</p>}
    </div>
  );
}

function Card({ title, sub, children }: { title: string; sub?: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5">
      <h3 className="text-sm font-bold text-stone-900">{title}</h3>
      {sub && <p className="mb-3 mt-0.5 text-[11.5px] text-stone-500">{sub}</p>}
      {children}
    </section>
  );
}

function ChartTitle({ children, sub }: { children: React.ReactNode; sub?: string }) {
  return (
    <div className="mb-2 flex items-baseline justify-between gap-2">
      <h4 className="text-[11px] font-bold uppercase tracking-wider text-stone-700">{children}</h4>
      {sub && <span className="text-[10.5px] text-stone-400">{sub}</span>}
    </div>
  );
}

function Th({ k, sort, on, children, right, className = "" }: {
  k: SortKey; sort: { key: SortKey; dir: 1 | -1 }; on: (k: SortKey) => void; children: React.ReactNode; right?: boolean; className?: string;
}) {
  const active = sort.key === k;
  return (
    <th className={`px-3 py-2.5 ${right ? "text-right" : ""} ${className}`} aria-sort={active ? (sort.dir === 1 ? "ascending" : "descending") : "none"}>
      <button onClick={() => on(k)} className={`inline-flex items-center gap-1 uppercase tracking-wider hover:text-stone-900 ${active ? "text-stone-900" : ""}`}>
        {children}
        <span className="text-[9px]">{active ? (sort.dir === 1 ? "▲" : "▼") : ""}</span>
      </button>
    </th>
  );
}

function Num({ v, cls = "" }: { v: number; cls?: string }) {
  return <td className={`px-3 py-2.5 text-right tabular-nums ${v ? cls || "text-stone-800" : "text-stone-300"}`}>{v}</td>;
}

function Meter({ value }: { value: number | null }) {
  if (value === null) return <span className="text-xs text-stone-300">—</span>;
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 w-20 overflow-hidden rounded-full bg-stone-100">
        <div className="h-full rounded-full bg-emerald-500" style={{ width: `${value}%` }} />
      </div>
      <span className="w-9 text-xs font-semibold tabular-nums text-stone-700">{value}%</span>
    </div>
  );
}

function HBar({ rows, total }: { rows: { name: string; count: number; color?: string }[]; total: number }) {
  if (!rows.length) return <Empty />;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${r.count} (${pct(r.count, total)}%)`}>
          <div className="flex items-center justify-between gap-2 text-[11.5px]">
            <span className="truncate text-stone-700">{r.name}</span>
            <span className="shrink-0 tabular-nums text-stone-900">
              <b>{r.count}</b> <span className="text-stone-400">{pct(r.count, total)}%</span>
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
            <div className="h-full rounded-full" style={{ width: `${(r.count / max) * 100}%`, background: r.color || "#6366f1" }} />
          </div>
        </li>
      ))}
    </ul>
  );
}

function StatusPill({ s }: { s?: string }) {
  const st = s || "Select";
  return (
    <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${STATUS_PILL[st] || "border-stone-200 bg-stone-100 text-stone-700"}`}>
      {statusLabel(st)}
    </span>
  );
}

function OpenBtn({ onClick, busy }: { onClick: () => void; busy?: boolean }) {
  return (
    <button onClick={onClick} disabled={busy} className="rounded-lg border border-stone-200 bg-white px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:border-indigo-200 hover:bg-indigo-50 disabled:opacity-60">
      {busy ? "Opening…" : "Open"}
    </button>
  );
}

function Avatar({ m, size = "sm", dark }: { m: Member; size?: "sm" | "lg"; dark?: boolean }) {
  const cls = size === "lg" ? "h-12 w-12 text-base" : "h-8 w-8 text-xs";
  if (m.profilePicture)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={m.profilePicture} alt="" className={`${cls} shrink-0 rounded-full object-cover`} />;
  const initials = m.name.split(" ").map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={`${cls} grid shrink-0 place-items-center rounded-full font-bold ${dark ? "bg-white/15 text-white" : "bg-indigo-100 text-indigo-700"}`}>
      {initials}
    </span>
  );
}

function Empty({ text = "No data in this range" }: { text?: string }) {
  return <div className="flex h-full min-h-24 items-center justify-center text-xs text-stone-400">{text}</div>;
}

function PanelSkeleton() {
  return (
    <div className="space-y-4">
      <div className="h-28 animate-pulse rounded-2xl bg-stone-100" />
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        {Array.from({ length: 6 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-stone-100" />)}
      </div>
      <div className="h-80 animate-pulse rounded-2xl bg-stone-100" />
    </div>
  );
}
