"use client";
import { diaryItems, groupByDay } from "@/lib/diary";
import { useEffect, useMemo, useState } from "react";
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from "recharts";
import {
  STATUS_ORDER, STATUS_COLOR, STATUS_PILL, PRESETS, Preset, presetRange, bounds, buckets,
  pct, relTime, fmtDays, tally, isOpen, statusLabel, DAY,
} from "@/lib/analytics";

const STATUS_STYLES = STATUS_PILL;
const INK = "#78716c";
const GRID = "#e7e5e4";
const tipStyle = { borderRadius: 8, border: "1px solid #e7e5e4", fontSize: 12, boxShadow: "0 4px 12px rgba(0,0,0,.06)" };

const ACTION_META: Record<string, { color: string; icon: string; ring: string }> = {
  Created:     { color: "text-emerald-700", icon: "✨", ring: "ring-emerald-200 bg-emerald-50" },
  Update:      { color: "text-indigo-700",  icon: "⚙️", ring: "ring-indigo-200 bg-indigo-50" },
  Note:        { color: "text-amber-700",   icon: "📝", ring: "ring-amber-200 bg-amber-50" },
  Attachments: { color: "text-purple-700",  icon: "📎", ring: "ring-purple-200 bg-purple-50" },
  Schedule:    { color: "text-sky-700",     icon: "📅", ring: "ring-sky-200 bg-sky-50" },
  Industry:    { color: "text-teal-700",    icon: "🏷️", ring: "ring-teal-200 bg-teal-50" },
  Call:        { color: "text-blue-700",    icon: "📞", ring: "ring-blue-200 bg-blue-50" },
  Meeting:     { color: "text-fuchsia-700", icon: "🤝", ring: "ring-fuchsia-200 bg-fuchsia-50" },
  Delete:      { color: "text-rose-700",    icon: "🗑️", ring: "ring-rose-200 bg-rose-50" },
};
function actionMeta(a: string) {
  return ACTION_META[a] || { color: "text-stone-700", icon: "•", ring: "ring-stone-200 bg-stone-50" };
}

function getLeadDisplayTitle(lead: any): string {
  const company = lead.companyName?.trim?.();
  if (lead.clientType === "Business" && company) return company;
  return lead.fullName || "Unnamed Lead";
}

/** Funnel stages, by how far a lead's current status has got. */
const STAGES = [
  { key: "all", label: "All leads", hint: "Created in range" },
  { key: "touched", label: "Worked", hint: "Moved past Fresh" },
  { key: "engaged", label: "Engaged", hint: "Interested, Pending or Call Back" },
  { key: "won", label: "Approved", hint: "Won" },
] as const;
const stageOf = (s?: string) =>
  s === "Approved" ? 3 : ["Interested", "Pending", "Call Back"].includes(s || "") ? 2 : s && s !== "Select" ? 1 : 0;

const AGE_BUCKETS = [
  { label: "Under 2 days", max: 2 },
  { label: "2–7 days", max: 7 },
  { label: "1–4 weeks", max: 30 },
  { label: "Over a month", max: Infinity },
];

type Filters = { service: string; source: string; assignee: string; status: string };
const NO_FILTERS: Filters = { service: "", source: "", assignee: "", status: "" };

export default function LeadAnalysisPanel({
  onUpdateLead,
}: {
  onUpdateLead?: (lead: any) => void;
}) {
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [fetchingLead, setFetchingLead] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const [preset, setPreset] = useState<Preset>("30d");
  const [from, setFrom] = useState(presetRange("30d").from);
  const [to, setTo] = useState(presetRange("30d").to);
  const [industryFilter, setIndustryFilter] = useState("");
  const [f, setF] = useState<Filters>(NO_FILTERS);
  const [query, setQuery] = useState("");
  const [listScope, setListScope] = useState<"new" | "active">("new");
  const [selectedLead, setSelectedLead] = useState<any>(null);

  // Dates and industry are filtered on the server; everything else in the browser
  useEffect(() => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 30_000);
    setLoading(true);
    setError("");
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (industryFilter) params.set("industry", industryFilter);
    fetch(`/api/admin/lead-analysis?${params.toString()}`, { cache: "no-store", signal: ctrl.signal })
      .then((r) => r.json())
      .then((json) => {
        if (json.success) setData(json.data);
        else setError(json.error || "Could not load the report");
      })
      .catch((e) => { if (e?.name !== "AbortError" || !ctrl.signal.reason) setError("Could not load the report. Check your connection."); })
      .finally(() => { clearTimeout(timer); setLoading(false); });
    return () => { clearTimeout(timer); ctrl.abort(); };
  }, [from, to, industryFilter, reloadKey]);

  const pickPreset = (p: Preset) => {
    setPreset(p);
    const r = presetRange(p);
    setFrom(r.from);
    setTo(r.to);
  };

  const { has } = useMemo(() => bounds(from, to), [from, to]);

  const options = useMemo(() => {
    const leads: any[] = data?.leads || [];
    const uniq = (fn: (l: any) => string | undefined) =>
      Array.from(new Set(leads.map(fn).filter((v): v is string => !!v && !!v.trim()))).sort();
    return {
      industries: [...((data?.industries as string[]) || uniq((l) => l.industry))].sort((a, b) => a.localeCompare(b)),
      services: uniq((l) => l.serviceCategory),
      sources: uniq((l) => l.sourceName),
      assignees: uniq((l) => l.assignedTo),
    };
  }, [data]);

  // Leads after the browser-side filters
  const scoped = useMemo(() => {
    const leads: any[] = data?.leads || [];
    return leads.filter((l) =>
      (!f.service || l.serviceCategory === f.service) &&
      (!f.source || l.sourceName === f.source) &&
      (!f.assignee || (f.assignee === "__none__" ? !l.assignedTo : l.assignedTo === f.assignee)) &&
      (!f.status || (l.status || "Select") === f.status));
  }, [data, f]);

  // Leads created in the range drive the counts; the rest only had activity in it
  const fresh = useMemo(() => scoped.filter((l) => has(l.createdAt)), [scoped, has]);

  const m = useMemo(() => {
    const now = Date.now();
    const count = (s: string) => fresh.filter((l) => (l.status || "Select") === s).length;
    const approved = count("Approved");
    const lost = count("Not Interested");
    const touchTimes = fresh
      .map((l) => (l.firstTouchAt ? (new Date(l.firstTouchAt).getTime() - new Date(l.createdAt).getTime()) / DAY : null))
      .filter((v): v is number => v !== null && v >= 0);
    const winTimes = fresh
      .map((l) => (l.approvedAt ? (new Date(l.approvedAt).getTime() - new Date(l.createdAt).getTime()) / DAY : null))
      .filter((v): v is number => v !== null && v >= 0);
    const avg = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
    const median = (a: number[]) => {
      if (!a.length) return null;
      const s = [...a].sort((x, y) => x - y);
      return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
    };

    const openMeet = scoped.filter((l) => l.scheduledFollowUp?.date && !["completed", "cancelled"].includes(l.scheduledFollowUp.status) && l.status !== "Approved");
    const upcoming = openMeet.filter((l) => new Date(l.scheduledFollowUp.date).getTime() >= now);
    const overdue = openMeet.filter((l) => new Date(l.scheduledFollowUp.date).getTime() < now);

    const openLeads = scoped.filter((l) => isOpen(l.status));
    const ages = AGE_BUCKETS.map((b) => ({ ...b, count: 0 }));
    openLeads.forEach((l) => {
      const d = (now - new Date(l.createdAt).getTime()) / DAY;
      const i = AGE_BUCKETS.findIndex((b) => d < b.max);
      ages[i].count++;
    });

    const funnel = STAGES.map((st, i) => ({ ...st, count: fresh.filter((l) => stageOf(l.status) >= i).length }));

    let actions = 0;
    const actionMix: Record<string, number> = {};
    const feed: any[] = [];
    scoped.forEach((l) => (l.auditLogs || []).forEach((a: any) => {
      if (!has(a.timestamp)) return;
      actions++;
      actionMix[a.action || "Other"] = (actionMix[a.action || "Other"] || 0) + 1;
      feed.push({ ...a, lead: l });
    }));
    feed.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const perf = (key: (l: any) => string | undefined) => {
      const map = new Map<string, { name: string; leads: number; approved: number; lost: number; open: number }>();
      fresh.forEach((l) => {
        const k = (key(l) || "").trim() || "Not set";
        const r = map.get(k) || { name: k, leads: 0, approved: 0, lost: 0, open: 0 };
        r.leads++;
        if (l.status === "Approved") r.approved++;
        else if (l.status === "Not Interested") r.lost++;
        else r.open++;
        map.set(k, r);
      });
      return [...map.values()].sort((a, b) => b.leads - a.leads);
    };

    return {
      total: fresh.length,
      approved, lost,
      conversion: pct(approved, fresh.length),
      winRate: pct(approved, approved + lost),
      freshWaiting: scoped.filter((l) => (l.status || "Select") === "Select").length,
      unassigned: openLeads.filter((l) => !l.assignedTo).length,
      firstTouch: median(touchTimes),
      notTouched: fresh.filter((l) => !l.firstTouchAt).length,
      timeToWin: avg(winTimes),
      upcoming: upcoming.length,
      overdue: overdue.length,
      overdueLeads: overdue,
      openCount: openLeads.length,
      ages,
      funnel,
      actions,
      actionMix: Object.entries(actionMix).map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
      feed: feed.slice(0, 40),
      statuses: STATUS_ORDER.map((s) => ({ key: s, name: statusLabel(s), count: count(s) })).filter((r) => r.count > 0),
      byService: perf((l) => l.serviceCategory),
      bySource: perf((l) => l.sourceName),
      byOwner: perf((l) => l.assignedTo || "Unassigned"),
      industries: tally(fresh, (l) => l.industry, 8),
      region: tally(fresh, (l) => l.clientRegion || (l.isInternationalClient ? "International" : "Local"), 3),
      clientType: tally(fresh, (l) => l.clientType, 3),
      countries: tally(fresh, (l) => l.country, 6),
    };
  }, [fresh, scoped, has]);

  const trend = useMemo(() => {
    const b = buckets(from, to, fresh.map((l) => l.createdAt));
    const map = new Map(b.keys.map((k) => [k, { Leads: 0, Approved: 0, Lost: 0 }]));
    fresh.forEach((l) => {
      const row = map.get(b.keyOf(new Date(l.createdAt)));
      if (!row) return;
      row.Leads++;
      if (l.status === "Approved") row.Approved++;
      if (l.status === "Not Interested") row.Lost++;
    });
    return { grain: b.grain, data: b.keys.map((k) => ({ label: b.label(k), ...map.get(k)! })) };
  }, [fresh, from, to]);

  const listLeads = listScope === "new" ? fresh : scoped;
  const filteredLeads = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return listLeads;
    return listLeads.filter((l: any) => {
      const hay = [l.fullName, l.email, l.phone, l.companyName, l.serviceCategory, l.industry, l.status, l.consultantName, l.assignedTo, l.sourceName]
        .filter(Boolean).join(" ").toLowerCase();
      return hay.includes(q);
    });
  }, [listLeads, query]);

  const handleEditLead = async (lead: any) => {
    if (!onUpdateLead) return;
    setFetchingLead(true);
    try {
      const res = await fetch(`/api/admin/inquiries?focus=${lead._id}`, { signal: AbortSignal.timeout(15_000) });
      const json = await res.json();
      if (json.success && json.inquiries?.length > 0) {
        onUpdateLead(json.inquiries[0]);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setFetchingLead(false);
    }
  };

  const activeFilters = Object.values(f).filter(Boolean).length + (industryFilter ? 1 : 0);
  const setFilter = (k: keyof Filters, v: string) => setF((p) => ({ ...p, [k]: v }));

  if (loading && !data)
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl bg-stone-100" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-stone-100" />)}</div>
        <div className="h-72 animate-pulse rounded-2xl bg-stone-100" />
      </div>
    );
  if (!data)
    return (
      <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
        <p className="text-sm font-semibold text-rose-800">{error || "Failed to load report."}</p>
        <button onClick={() => setReloadKey((k) => k + 1)} className="mt-3 rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700">Try again</button>
      </div>
    );

  const funnelMax = Math.max(m.funnel[0].count, 1);

  return (
    <div className={`space-y-4 sm:space-y-5 text-black transition-opacity ${loading ? "opacity-60" : ""}`}>
      {/* ─── FILTERS ─── */}
      <div className="rounded-2xl border border-stone-200 bg-white p-3 shadow-sm sm:p-4 space-y-3">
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
          <div className="ml-auto flex items-center gap-2">
            {activeFilters > 0 && (
              <button onClick={() => { setF(NO_FILTERS); setIndustryFilter(""); }} className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">
                Clear filters ({activeFilters})
              </button>
            )}
            <button
              onClick={() => setReloadKey((k) => k + 1)}
              disabled={loading}
              className="rounded-lg border border-stone-200 bg-white px-3 py-1.5 text-xs font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
            >
              {loading ? "Refreshing…" : "Refresh"}
            </button>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-7">
          <FieldBox label="From">
            <input type="date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPreset("custom"); }} className={inputCls} />
          </FieldBox>
          <FieldBox label="To">
            <input type="date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPreset("custom"); }} className={inputCls} />
          </FieldBox>
          <FieldBox label="Industry">
            <select value={industryFilter} onChange={(e) => setIndustryFilter(e.target.value)} className={inputCls}>
              <option value="">All industries</option>
              {options.industries.map((v) => <option key={v}>{v}</option>)}
            </select>
          </FieldBox>
          <FieldBox label="Service">
            <select value={f.service} onChange={(e) => setFilter("service", e.target.value)} className={inputCls}>
              <option value="">All services</option>
              {options.services.map((v) => <option key={v}>{v}</option>)}
            </select>
          </FieldBox>
          <FieldBox label="Source">
            <select value={f.source} onChange={(e) => setFilter("source", e.target.value)} className={inputCls}>
              <option value="">All sources</option>
              {options.sources.map((v) => <option key={v}>{v}</option>)}
            </select>
          </FieldBox>
          <FieldBox label="Assigned to">
            <select value={f.assignee} onChange={(e) => setFilter("assignee", e.target.value)} className={inputCls}>
              <option value="">Anyone</option>
              <option value="__none__">Unassigned</option>
              {options.assignees.map((v) => <option key={v}>{v}</option>)}
            </select>
          </FieldBox>
          <FieldBox label="Status">
            <select value={f.status} onChange={(e) => setFilter("status", e.target.value)} className={inputCls}>
              <option value="">All statuses</option>
              {STATUS_ORDER.map((s) => <option key={s} value={s}>{statusLabel(s)}</option>)}
            </select>
          </FieldBox>
        </div>
      </div>

      {/* ─── KPI CARDS ─── */}
      <div className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <KpiCard label="New leads" value={m.total} sub={`${scoped.length - m.total} older leads had activity`} />
        <KpiCard label="Approved" color="text-emerald-700" value={m.approved} sub={`${m.conversion}% conversion · ${m.winRate}% win rate`} />
        <KpiCard label="First response" color="text-indigo-700" value={fmtDays(m.firstTouch)} sub={`Median time to first action · ${m.notTouched} untouched`} />
        <KpiCard label="Time to win" value={fmtDays(m.timeToWin)} sub="Average, created → approved" />
        <KpiCard label="Fresh waiting" color={m.freshWaiting ? "text-amber-700" : undefined} value={m.freshWaiting} sub={`${m.unassigned} open leads unassigned`} />
        <KpiCard label="Open pipeline" value={m.openCount} sub={`${m.ages[3].count} older than a month`} />
        <KpiCard label="Meetings ahead" color="text-sky-700" value={m.upcoming} sub={m.overdue ? `${m.overdue} overdue` : "None overdue"} subTone={m.overdue ? "text-rose-600 font-semibold" : undefined} />
        <KpiCard label="Team actions" value={m.actions} sub={`${m.actionMix[0]?.name ? `Mostly ${m.actionMix[0].name.toLowerCase()}s` : "No activity"}`} />
      </div>

      {/* ─── TREND + FUNNEL ─── */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2" title="Leads over time" sub={`New leads per ${trend.grain}, and how they ended up`}>
          <div className="h-64 sm:h-72">
            {m.total ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend.data} margin={{ top: 6, right: 8, left: -20, bottom: 0 }}>
                  <defs>
                    <linearGradient id="laLeads" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#4f46e5" stopOpacity={0.22} /><stop offset="95%" stopColor="#4f46e5" stopOpacity={0} /></linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke={GRID} />
                  <XAxis dataKey="label" tick={{ fill: INK, fontSize: 10 }} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={18} />
                  <YAxis tick={{ fill: INK, fontSize: 10 }} axisLine={false} tickLine={false} allowDecimals={false} />
                  <Tooltip contentStyle={tipStyle} />
                  <Legend iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12 }} />
                  <Area type="monotone" dataKey="Leads" stroke="#4f46e5" strokeWidth={2} fill="url(#laLeads)" />
                  <Area type="monotone" dataKey="Approved" stroke={STATUS_COLOR.Approved} strokeWidth={2} fill="transparent" />
                  <Area type="monotone" dataKey="Lost" name="Not interested" stroke={STATUS_COLOR["Not Interested"]} strokeWidth={2} strokeDasharray="4 3" fill="transparent" />
                </AreaChart>
              </ResponsiveContainer>
            ) : <EmptyBox />}
          </div>
        </Card>

        <Card title="Pipeline funnel" sub="How far new leads have got">
          <ul className="space-y-3">
            {m.funnel.map((st, i) => (
              <li key={st.key}>
                <div className="flex items-baseline justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-800">{st.label}</span>
                  <span className="text-xs tabular-nums text-stone-900">
                    <b>{st.count}</b>
                    {i > 0 && <span className="ml-1 text-stone-400">{pct(st.count, m.funnel[i - 1].count)}% of previous</span>}
                  </span>
                </div>
                <div className="mt-1 h-6 w-full overflow-hidden rounded-md bg-stone-100">
                  <div
                    className="h-full rounded-md"
                    style={{ width: `${(st.count / funnelMax) * 100}%`, background: ["#a8a29e", "#f97316", "#4f46e5", "#10b981"][i] }}
                  />
                </div>
                <p className="mt-0.5 text-[10.5px] text-stone-400">{st.hint}</p>
              </li>
            ))}
          </ul>
          {m.lost > 0 && (
            <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[11.5px] text-rose-800">
              {m.lost} lead{m.lost > 1 ? "s" : ""} marked Not Interested ({pct(m.lost, m.total)}%)
            </p>
          )}
        </Card>
      </div>

      {/* ─── BREAKDOWNS ─── */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
        <Card title="Status" sub="New leads by current status">
          <Bars rows={m.statuses.map((s) => ({ name: s.name, count: s.count, color: STATUS_COLOR[s.key] }))} total={m.total}
            onPick={(name) => setFilter("status", STATUS_ORDER.find((s) => statusLabel(s) === name) || "")} />
        </Card>
        <Card title="Open leads by age" sub="Everything still in progress">
          <Bars rows={m.ages.map((a, i) => ({ name: a.label, count: a.count, color: ["#10b981", "#f59e0b", "#f97316", "#ef4444"][i] }))} total={m.openCount} />
        </Card>
        <Card title="Top industries">
          <Bars rows={m.industries} total={m.total} />
        </Card>
        <Card title="Client mix">
          <div className="space-y-4">
            <Split label="Region" rows={m.region} total={m.total} colors={["#4f46e5", "#f59e0b", "#a8a29e"]} />
            <Split label="Client type" rows={m.clientType} total={m.total} colors={["#0ea5e9", "#8b5cf6", "#a8a29e"]} />
            <div>
              <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-stone-500">Countries</p>
              <Bars rows={m.countries} total={m.total} />
            </div>
          </div>
        </Card>
        <Card title="Team activity" sub="Actions logged in range">
          <Bars rows={m.actionMix.map((a) => ({ ...a, name: `${actionMeta(a.name).icon} ${a.name}` }))} total={m.actions} />
        </Card>
        <Card title="Overdue meetings" sub="Scheduled, not marked done">
          {m.overdueLeads.length === 0 ? (
            <p className="py-6 text-center text-sm text-stone-500">Nothing overdue.</p>
          ) : (
            <ul className="max-h-64 space-y-1.5 overflow-y-auto">
              {m.overdueLeads.map((l: any) => (
                <li key={l._id}>
                  <button onClick={() => setSelectedLead(l)} className="flex w-full items-center gap-2 rounded-lg border border-stone-100 px-3 py-2 text-left hover:bg-rose-50/50">
                    <span className="h-2 w-2 shrink-0 rounded-full bg-rose-500" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-stone-800">{getLeadDisplayTitle(l)}</span>
                      <span className="block text-[11px] text-stone-500">
                        {new Date(l.scheduledFollowUp.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · {l.assignedTo || "Unassigned"}
                      </span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* ─── PERFORMANCE TABLES ─── */}
      <div className="grid grid-cols-1 gap-4 xl:grid-cols-3">
        <PerfTable title="By service" rows={m.byService} onPick={(v) => setFilter("service", v === "Not set" ? "" : v)} />
        <PerfTable title="By lead source" rows={m.bySource} onPick={(v) => setFilter("source", v === "Not set" ? "" : v)} />
        <PerfTable title="By owner" rows={m.byOwner} onPick={(v) => setFilter("assignee", v === "Unassigned" ? "__none__" : v)} />
      </div>

      {/* ─── ACTIVITY FEED ─── */}
      <Card title="Latest activity" sub="Every change, note, meeting and file in range, newest first">
        {m.feed.length === 0 ? (
          <p className="py-6 text-center text-sm text-stone-500">No activity in this range.</p>
        ) : (
          <ul className="max-h-80 divide-y divide-stone-100 overflow-y-auto">
            {m.feed.map((a: any, i: number) => {
              const meta = actionMeta(a.action);
              return (
                <li key={i}>
                  <button onClick={() => setSelectedLead(a.lead)} className="flex w-full items-start gap-3 px-1 py-2.5 text-left hover:bg-stone-50">
                    <span className={`mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-full ring-1 text-sm ${meta.ring}`}>{meta.icon}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-stone-800">
                        <b>{a.performedBy}</b> <span className="text-stone-500">{a.action.toLowerCase()}</span> · {getLeadDisplayTitle(a.lead)}
                      </span>
                      {a.details && <span className="block truncate text-[11.5px] text-stone-500">{a.details}</span>}
                    </span>
                    <span className="shrink-0 text-[11px] text-stone-400">{relTime(a.timestamp)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* ─── LEADS LIST ─── */}
      <div className="bg-white rounded-2xl border border-stone-200 shadow-sm overflow-hidden">
        <div className="px-4 sm:px-5 py-3 sm:py-4 border-b border-stone-200 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1">
              {([["new", `New in range (${fresh.length})`], ["active", `Any activity (${scoped.length})`]] as const).map(([k, label]) => (
                <button
                  key={k}
                  onClick={() => setListScope(k)}
                  className={`rounded-full px-3 py-1 text-xs font-semibold ${listScope === k ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <span className="text-[11px] text-stone-500">
              {filteredLeads.length} shown
            </span>
          </div>
          <input
            type="text"
            placeholder="Search name, email, industry, company…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
          />
        </div>

        {filteredLeads.length === 0 ? (
          <div className="p-10 text-center text-sm text-stone-500">No leads matched.</div>
        ) : (
          <>
            {/* MOBILE cards */}
            <ul className="lg:hidden max-h-[36rem] overflow-y-auto divide-y divide-stone-100">
              {filteredLeads.map((lead: any) => (
                <li key={lead._id}>
                  <button
                    onClick={() => setSelectedLead(lead)}
                    className="w-full text-left px-4 py-3 active:bg-indigo-50 hover:bg-stone-50 transition-colors"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="font-semibold text-stone-800 truncate">{getLeadDisplayTitle(lead)}</p>
                        <p className="text-[11px] text-stone-500 truncate">
                          {lead.companyName ? `Contact: ${lead.fullName}` : lead.email}
                        </p>
                      </div>
                      <span className={`shrink-0 px-2 py-0.5 text-[9px] font-bold uppercase tracking-wider rounded-full border ${STATUS_STYLES[lead.status] || "bg-stone-100 text-stone-700 border-stone-200"}`}>
                        {statusLabel(lead.status)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2 mt-2 text-[11px] text-stone-500">
                      <span className="truncate">{lead.serviceCategory || "—"}</span>
                      <span>·</span>
                      <span className="truncate">{lead.assignedTo || "Unassigned"}</span>
                      <span className="ml-auto shrink-0">{relTime(lead.updatedAt)}</span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>

            {/* DESKTOP table */}
            <div className="hidden lg:block max-h-[36rem] overflow-auto">
              <table className="w-full text-sm">
                <thead className="sticky top-0 z-10 bg-stone-50 border-b border-stone-200">
                  <tr className="text-[11px] uppercase tracking-wider text-stone-500 font-bold">
                    <th className="text-left px-5 py-3">Client</th>
                    <th className="text-left px-3 py-3">Service</th>
                    <th className="text-left px-3 py-3">Source</th>
                    <th className="text-left px-3 py-3">Status</th>
                    <th className="text-left px-3 py-3">Assigned</th>
                    <th className="text-left px-3 py-3">Created</th>
                    <th className="text-left px-3 py-3">First action</th>
                    <th className="text-left px-3 py-3">Activity</th>
                    <th className="text-right px-5 py-3"></th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLeads.map((lead: any) => (
                    <tr
                      key={lead._id}
                      className="border-b border-stone-100 hover:bg-indigo-50/40 transition-colors cursor-pointer"
                      onClick={() => setSelectedLead(lead)}
                    >
                      <td className="px-5 py-3">
                        <p className="font-semibold text-stone-800 max-w-[16rem] truncate">{getLeadDisplayTitle(lead)}</p>
                        <p className="text-[11px] text-stone-500 max-w-[16rem] truncate">
                          {lead.industry || (lead.companyName ? `Contact: ${lead.fullName}` : lead.email)}
                        </p>
                      </td>
                      <td className="px-3 py-3 text-stone-700 text-xs">{lead.serviceCategory || "—"}</td>
                      <td className="px-3 py-3 text-stone-700 text-xs">{lead.sourceName || "—"}</td>
                      <td className="px-3 py-3">
                        <span className={`inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full border ${STATUS_STYLES[lead.status] || "bg-stone-100 text-stone-700 border-stone-200"}`}>
                          {statusLabel(lead.status)}
                        </span>
                      </td>
                      <td className="px-3 py-3 text-stone-700 text-xs">{lead.assignedTo || <span className="italic text-stone-400">Unassigned</span>}</td>
                      <td className="px-3 py-3 text-stone-500 text-xs">{new Date(lead.createdAt).toLocaleDateString()}</td>
                      <td className="px-3 py-3 text-stone-500 text-xs">
                        {lead.firstTouchAt ? `after ${fmtDays((new Date(lead.firstTouchAt).getTime() - new Date(lead.createdAt).getTime()) / DAY)}` : <span className="text-amber-700">Not yet</span>}
                      </td>
                      <td className="px-3 py-3 text-xs text-stone-600">
                        <span className="inline-block min-w-[26px] text-center px-2 py-0.5 font-bold rounded-md bg-indigo-50 text-indigo-700 border border-indigo-200" title="Audit entries in range">
                          {lead.auditLogs?.length || 0}
                        </span>
                        {lead.messageCount > 0 && <span className="ml-1.5 text-stone-500" title="Chat messages">💬 {lead.messageCount}</span>}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <span className="text-indigo-600 text-xs font-semibold">View →</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      {selectedLead && (
        <LeadDrilldownDrawer
          lead={selectedLead}
          initialFrom={from}
          initialTo={to}
          onClose={() => setSelectedLead(null)}
          onEdit={onUpdateLead ? () => {
            setSelectedLead(null);
            handleEditLead(selectedLead);
          } : undefined}
          fetchingLead={fetchingLead}
        />
      )}
    </div>
  );
}

/* ── Overview building blocks ── */
const inputCls = "w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";

function FieldBox({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex min-w-0 flex-col gap-1">
      <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500">{label}</span>
      {children}
    </label>
  );
}

function Card({ title, sub, children, className = "" }: { title: string; sub?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-stone-200 bg-white p-4 shadow-sm sm:p-5 ${className}`}>
      <h3 className="text-sm font-bold text-stone-900">{title}</h3>
      <p className="mb-3 mt-0.5 text-[11.5px] text-stone-500">{sub || " "}</p>
      {children}
    </section>
  );
}

function Bars({ rows, total, onPick }: { rows: { name: string; count: number; color?: string }[]; total: number; onPick?: (name: string) => void }) {
  if (!rows.length || !total) return <EmptyBox />;
  const max = Math.max(...rows.map((r) => r.count), 1);
  return (
    <ul className="space-y-2">
      {rows.map((r) => {
        const body = (
          <>
            <div className="flex items-center justify-between gap-2 text-[11.5px]">
              <span className="truncate text-stone-700">{r.name}</span>
              <span className="shrink-0 tabular-nums text-stone-900"><b>{r.count}</b> <span className="text-stone-400">{pct(r.count, total)}%</span></span>
            </div>
            <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-stone-100">
              <div className="h-full rounded-full" style={{ width: `${(r.count / max) * 100}%`, background: r.color || "#6366f1" }} />
            </div>
          </>
        );
        return (
          <li key={r.name} title={`${r.name}: ${r.count}`}>
            {onPick ? <button onClick={() => onPick(r.name)} className="block w-full text-left hover:opacity-80">{body}</button> : body}
          </li>
        );
      })}
    </ul>
  );
}

function Split({ label, rows, total, colors }: { label: string; rows: { name: string; count: number }[]; total: number; colors: string[] }) {
  if (!total) return null;
  return (
    <div>
      <p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-stone-500">{label}</p>
      <div className="flex h-2.5 w-full gap-[2px] overflow-hidden rounded-full">
        {rows.map((r, i) => <div key={r.name} title={`${r.name}: ${r.count}`} style={{ width: `${(r.count / total) * 100}%`, background: colors[i % colors.length] }} />)}
      </div>
      <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1">
        {rows.map((r, i) => (
          <span key={r.name} className="inline-flex items-center gap-1.5 text-[11px] text-stone-600">
            <span className="h-2 w-2 rounded-full" style={{ background: colors[i % colors.length] }} />
            {r.name} <b className="tabular-nums text-stone-900">{r.count}</b> <span className="text-stone-400">{pct(r.count, total)}%</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function PerfTable({ title, rows, onPick }: { title: string; rows: { name: string; leads: number; approved: number; lost: number; open: number }[]; onPick: (name: string) => void }) {
  return (
    <section className="overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
      <h3 className="border-b border-stone-200 px-4 py-3 text-sm font-bold text-stone-900 sm:px-5">{title}</h3>
      {rows.length === 0 ? <EmptyBox /> : (
        <div className="max-h-72 overflow-auto">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-stone-50">
              <tr className="text-left text-[10px] font-bold uppercase tracking-wider text-stone-500">
                <th className="px-4 py-2 sm:px-5">Name</th>
                <th className="px-2 py-2 text-right">Leads</th>
                <th className="px-2 py-2 text-right">Open</th>
                <th className="px-2 py-2 text-right">Won</th>
                <th className="px-4 py-2 sm:px-5">Conversion</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {rows.map((r) => {
                const c = pct(r.approved, r.leads);
                return (
                  <tr key={r.name} onClick={() => onPick(r.name)} className="cursor-pointer hover:bg-stone-50" title="Filter by this">
                    <td className="max-w-[10rem] truncate px-4 py-2 font-medium text-stone-800 sm:px-5">{r.name}</td>
                    <td className="px-2 py-2 text-right tabular-nums">{r.leads}</td>
                    <td className="px-2 py-2 text-right tabular-nums text-stone-600">{r.open}</td>
                    <td className="px-2 py-2 text-right tabular-nums font-semibold text-emerald-700">{r.approved}</td>
                    <td className="px-4 py-2 sm:px-5">
                      <div className="flex items-center gap-2">
                        <div className="h-1.5 w-14 overflow-hidden rounded-full bg-stone-100">
                          <div className="h-full rounded-full bg-emerald-500" style={{ width: `${c}%` }} />
                        </div>
                        <span className="tabular-nums text-stone-700">{c}%</span>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

function EmptyBox() {
  return <div className="flex min-h-24 items-center justify-center text-xs text-stone-400">No data in this range</div>;
}

/* ════════════════════════════════════════════════════════════════════
   DRILLDOWN DRAWER
   ════════════════════════════════════════════════════════════════════ */
function LeadDrilldownDrawer({
  lead,
  initialFrom,
  initialTo,
  onClose,
  onEdit,
  fetchingLead,
}: {
  lead: any;
  initialFrom: string;
  initialTo: string;
  onClose: () => void;
  onEdit?: () => void;
  fetchingLead?: boolean;
}) {
  const [from, setFrom] = useState(initialFrom);
  const [to, setTo] = useState(initialTo);
  const [tab, setTab] = useState<"data" | "audit">("data");
  const [actionFilter, setActionFilter] = useState<string | "">("");

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = prev; };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  const logs = useMemo(() => {
    const all: any[] = lead.auditLogs || [];
    const fromT = from ? new Date(from).setHours(0, 0, 0, 0) : null;
    const toT = to ? new Date(to).setHours(23, 59, 59, 999) : null;
    const filtered = all.filter((l) => {
      const t = new Date(l.timestamp).getTime();
      if (fromT !== null && t < fromT) return false;
      if (toT !== null && t > toT) return false;
      if (actionFilter && l.action !== actionFilter) return false;
      return true;
    });
    return filtered.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  }, [lead.auditLogs, from, to, actionFilter]);

  const actionBreakdown = useMemo(() => {
    const map: Record<string, number> = {};
    (lead.auditLogs || []).forEach((l: any) => {
      const a = l.action || "Other";
      map[a] = (map[a] || 0) + 1;
    });
    return map;
  }, [lead.auditLogs]);

  const grouped = useMemo(() => {
    const groups: { date: string; items: any[] }[] = [];
    logs.forEach((l) => {
      const day = new Date(l.timestamp).toLocaleDateString(undefined, {
        weekday: "short", month: "short", day: "numeric", year: "numeric",
      });
      const last = groups[groups.length - 1];
      if (last && last.date === day) last.items.push(l);
      else groups.push({ date: day, items: [l] });
    });
    return groups;
  }, [logs]);

  const intl = lead.isInternationalClient || (lead.country && lead.country !== "Pakistan");
  const regionLabel = lead.clientRegion || (intl ? "International" : "Local");

  return (
    <div className="fixed inset-0 z-50 flex sm:justify-end">
      <div
        className="absolute inset-0 bg-stone-900/60 backdrop-blur-sm animate-in fade-in duration-150"
        onClick={onClose}
      />

      <div
        className="
          relative w-full sm:max-w-2xl h-full
          bg-[#fafaf9] shadow-2xl flex flex-col
          animate-in slide-in-from-right duration-200
          sm:rounded-l-2xl overflow-hidden
        "
      >
        {/* HEADER */}
        <div className="shrink-0 bg-gradient-to-br from-stone-900 via-stone-800 to-stone-900 text-white px-4 sm:px-5 pt-4 pb-3 sm:pb-4">
          <div className="mx-auto w-10 h-1 bg-white/30 rounded-full mb-3 sm:hidden" />

          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-bold uppercase tracking-widest text-stone-400">
                Lead drilldown
              </p>
              <h2 className="text-lg sm:text-xl font-bold truncate mt-0.5 flex items-center gap-2">
                {getLeadDisplayTitle(lead)}
                {lead.clientType === "Business" && (
                  <span className="shrink-0 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-violet-400/20 text-violet-200 border border-violet-300/40">
                    Business
                  </span>
                )}
                {intl && (
                  <span className="shrink-0 px-1.5 py-0.5 rounded text-[8px] font-bold uppercase tracking-wider bg-amber-400/20 text-amber-200 border border-amber-300/40">
                    Intl
                  </span>
                )}
              </h2>
              <p className="text-xs text-stone-300 mt-0.5 truncate">
                {lead.companyName ? `Contact: ${lead.fullName}` : lead.email}
              </p>
            </div>
            
            <div className="flex items-center gap-1 shrink-0">
              {onEdit && (
                <button
                  onClick={onEdit}
                  disabled={fetchingLead}
                  className="p-2 rounded-full hover:bg-white/15 transition-colors disabled:opacity-50"
                  title="Edit Lead"
                >
                  {fetchingLead ? (
                    <span className="w-5 h-5 border-2 border-white/40 border-t-white rounded-full animate-spin block" />
                  ) : (
                    <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                    </svg>
                  )}
                </button>
              )}
              <button
                onClick={onClose}
                className="p-2 -mr-1 rounded-full active:bg-white/15 hover:bg-white/15 transition-colors"
                aria-label="Close"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            </div>
          </div>

          <div className="mt-3 grid grid-cols-2 gap-1 bg-white/10 rounded-xl p-1">
            <button
              onClick={() => setTab("data")}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === "data"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-white/80 active:bg-white/10"
              }`}
            >
              Details
            </button>
            <button
              onClick={() => setTab("audit")}
              className={`py-2 text-xs font-semibold rounded-lg transition-colors ${
                tab === "audit"
                  ? "bg-white text-stone-900 shadow-sm"
                  : "text-white/80 active:bg-white/10"
              }`}
            >
              Audit ({lead.auditLogs?.length || 0})
            </button>
          </div>
        </div>

        {/* BODY */}
        <div className="flex-1 overflow-y-auto overscroll-contain px-4 sm:px-5 py-4 space-y-4">
          {tab === "data" ? (
            <LeadDataView lead={lead} />
          ) : (
            <>
              <div className="bg-white rounded-xl border border-stone-200 shadow-sm p-3 space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">From</span>
                    <input
                      type="date"
                      value={from}
                      max={to}
                      onChange={(e) => setFrom(e.target.value)}
                      className="px-2 py-1.5 text-xs border border-stone-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                    />
                  </label>
                  <label className="flex flex-col gap-1">
                    <span className="text-[10px] font-bold text-stone-500 uppercase tracking-wider">To</span>
                    <input
                      type="date"
                      value={to}
                      min={from}
                      onChange={(e) => setTo(e.target.value)}
                      className="px-2 py-1.5 text-xs border border-stone-300 rounded-md focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500"
                    />
                  </label>
                </div>

                {(from || to || actionFilter) && (
                  <button
                    onClick={() => { setFrom(""); setTo(""); setActionFilter(""); }}
                    className="w-full py-1.5 text-xs font-semibold text-stone-700 bg-stone-100 active:bg-stone-200 rounded-md transition-colors"
                  >
                    Clear filters
                  </button>
                )}

                {Object.keys(actionBreakdown).length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    <FilterChip
                      active={actionFilter === ""}
                      onClick={() => setActionFilter("")}
                      label={`All (${lead.auditLogs?.length || 0})`}
                    />
                    {Object.entries(actionBreakdown).map(([action, count]) => (
                      <FilterChip
                        key={action}
                        active={actionFilter === action}
                        onClick={() => setActionFilter(action)}
                        label={`${actionMeta(action).icon} ${action} (${count})`}
                      />
                    ))}
                  </div>
                )}
              </div>

              {logs.length === 0 ? (
                <div className="text-center py-12 text-sm text-stone-500 bg-white border border-stone-200 rounded-xl">
                  No audit entries match this filter.
                </div>
              ) : (
                <div className="space-y-4">
                  {grouped.map((group, gi) => (
                    <div key={gi}>
                      <div className="sticky top-0 z-10 bg-[#fafaf9]/95 backdrop-blur py-1.5 -mx-1 px-1 mb-1">
                        <p className="text-[11px] font-bold text-stone-500 uppercase tracking-wider">
                          {group.date}
                        </p>
                      </div>
                      <ol className="relative ml-2 space-y-2">
                        <div className="absolute left-[13px] top-2 bottom-2 w-px bg-stone-200" aria-hidden />
                        {group.items.map((log, i) => {
                          const m = actionMeta(log.action);
                          return (
                            <li key={i} className="relative pl-10">
                              <span
                                className={`absolute left-0 top-1 w-[26px] h-[26px] rounded-full flex items-center justify-center text-[11px] ring-4 ring-[#fafaf9] ${m.ring}`}
                              >
                                {m.icon}
                              </span>
                              <div className="bg-white rounded-xl border border-stone-200 p-3 shadow-sm">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                  <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ring-1 ${m.ring} ${m.color}`}>
                                    {log.action}
                                  </span>
                                  <span className="text-[10px] text-stone-500 tabular-nums">
                                    {new Date(log.timestamp).toLocaleTimeString([], {
                                      hour: "2-digit", minute: "2-digit",
                                    })}
                                  </span>
                                </div>
                                <p className="text-[13px] text-stone-800 mt-1.5 whitespace-pre-wrap leading-relaxed">
                                  {log.details}
                                </p>
                                <div className="flex items-center gap-2 mt-2.5">
                                  <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-stone-900 text-white text-[10px] font-bold">
                                    {(log.performedBy || "?")[0].toUpperCase()}
                                  </span>
                                  <span className="text-[11px] text-stone-600 font-medium">
                                    {log.performedBy}
                                  </span>
                                </div>
                              </div>
                            </li>
                          );
                        })}
                      </ol>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ── Read-only lead data view ── */
function LeadDataView({ lead }: { lead: any }) {
  const intl = lead.isInternationalClient || (lead.country && lead.country !== "Pakistan");
  const regionLabel = lead.clientRegion || (intl ? "International" : "Local");
  const notes = diaryItems(lead);

  return (
    <div className="space-y-3">
      <DataSection title="Client">
        <Row label="Full Name" value={lead.fullName} />
        <Row label="Email" value={lead.email} />
        <Row label="Phone" value={lead.phone} />
        <Row label="Client Type" value={lead.clientType} />
        <Row label="Company" value={lead.companyName} />
        <Row label="Industry" value={lead.industry} /> {/* ✅ ADDED HERE */}
        <Row label="Designation" value={lead.designation} />
        <Row label="Country" value={lead.country} />
        <Row label="Region" value={regionLabel} />
      </DataSection>

      {(lead.source === "form" || lead.createdById === "public-form") && lead.submissionLocation &&
        (lead.submissionLocation.city || lead.submissionLocation.country || lead.submissionLocation.ip) && (
        <DataSection title="Submitted From (Website)">
          <Row
            label="Location"
            value={[lead.submissionLocation.city, lead.submissionLocation.region, lead.submissionLocation.country]
              .filter(Boolean).join(", ") || "Unknown"}
          />
          <Row label="IP Address" value={lead.submissionLocation.ip} />
          <Row
            label="Coordinates"
            value={lead.submissionLocation.latitude && lead.submissionLocation.longitude
              ? `${lead.submissionLocation.latitude}, ${lead.submissionLocation.longitude}` : undefined}
          />
          <Row label="From Page" value={lead.submissionLocation.referer} />
          <Row label="Device" value={lead.submissionLocation.userAgent} />
          {lead.submissionLocation.latitude && lead.submissionLocation.longitude && (
            <a
              href={`https://www.google.com/maps?q=${encodeURIComponent(`${lead.submissionLocation.latitude},${lead.submissionLocation.longitude}`)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-block text-[12px] font-semibold text-indigo-600 hover:text-indigo-500"
            >
              View on map
            </a>
          )}
        </DataSection>
      )}

      {lead.socialLinks && lead.socialLinks.length > 0 && (
        <DataSection title="Social Links">
          <div className="flex flex-wrap gap-2">
            {lead.socialLinks.map((l: any, i: number) => (
              <a
                key={i}
                href={l.url?.startsWith("http") ? l.url : `https://${l.url}`}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-200 bg-white hover:bg-stone-50 transition-colors"
              >
                <span className="text-[11px] font-semibold text-stone-700">{l.name || "Link"}</span>
              </a>
            ))}
          </div>
        </DataSection>
      )}

      <DataSection title="Ownership">
        <Row label="Consultant" value={lead.consultantName} />
        <Row label="Assigned To" value={lead.assignedTo || "Unassigned"} />
        <Row label="Status" value={lead.status} />
        <Row label="Created" value={new Date(lead.createdAt).toLocaleString()} />
        <Row label="Last Updated" value={lead.updatedAt ? new Date(lead.updatedAt).toLocaleString() : undefined} />
      </DataSection>

      <DataSection title="Service & Project">
        <Row label="Category" value={lead.serviceCategory} />
        <Row label="Requirement Type" value={lead.requirementType} />
        <Row label="Brief Description" value={lead.briefDescription} />
        <Row label="Client Requirements" value={lead.clientRequirements} />
        <Row label="Project Title" value={lead.projectTitle} />
        <Row label="Project Goals" value={lead.projectGoals} />
        <Row label="Target Audience" value={lead.targetAudience || lead.targetAudienceFull} />
        <Row label="Existing Website" value={lead.existingWebsite} />
        <Row label="Timeline" value={lead.timeline} />
        <Row label="Launch Date" value={lead.launchDate} />
        <Row label="Website Goal" value={lead.websiteGoal} />
        <Row label="Pages Needed" value={lead.pagesNeeded} />
        <Row label="Features Needed" value={lead.featuresNeeded} />
      </DataSection>

      {lead.serviceCategory === "Logo Design" && (
        <DataSection title="Logo Design">
          <Row label="Brand Name" value={lead.brandName} />
          <Row label="Tagline" value={lead.tagline} />
          <Row label="Nature of Business" value={lead.natureOfBusiness} />
          <Row label="Logo Type" value={lead.logoType} />
          <Row label="Color Preferences" value={lead.colorPreferences} />
          <Row label="Liked Logos" value={lead.likedLogos} />
          <Row label="Competitor Branding" value={lead.competitorBranding} />
          <Row label="USP" value={lead.usp} />
          <Row label="Logo Message" value={lead.logoMessage} />
        </DataSection>
      )}

      {lead.serviceCategory === "Digital Marketing" && (
        <DataSection title="Digital Marketing">
          <Row label="Brand Name" value={lead.brandName} />
          <Row label="Business Activities" value={lead.businessActivities} />
          <Row label="Major Clients" value={lead.majorClients} />
          <Row label="Country-wise Market" value={lead.countryWiseMarket} />
          <Row label="Total Products" value={lead.totalProducts} />
          <Row label="Top-Rated Products" value={lead.topRatedProducts} />
          <Row label="Top Product Keywords" value={lead.topProductKeywords} />
          <Row label="GSC Details" value={lead.gscDetails} />
          <Row label="Competitor Names / URLs" value={lead.competitorNamesUrls} />
        </DataSection>
      )}

      <DataSection title="Contact Preferences">
        <Row label="Preferred Method" value={lead.preferredContactMethod} />
        <Row label="Preferred Time" value={lead.preferredContactTime} />
        <Row label="Additional Notes" value={lead.additionalNotes} />
      </DataSection>

      {(notes.length > 0 || lead.decisionMaker) && (
        <DataSection title="Notes Diary">
          <Row label="Decision Maker" value={lead.decisionMaker} />
          {groupByDay(notes).map((g) => (
            <div key={g.day || "earlier"} className="mt-2">
              <p className="mb-1 text-[11px] font-bold text-stone-600">{g.label}</p>
              {g.items.map((n) => (
                <div key={n.key} className="mb-1.5 text-[13px] text-stone-800 whitespace-pre-wrap break-words leading-relaxed bg-amber-50 border border-amber-200 rounded-md p-3">
                  {n.author && <span className="block text-[11px] font-semibold text-stone-500">{n.author}</span>}
                  {n.maker && <span className="block font-bold underline underline-offset-2">{n.maker}</span>}
                  {n.text}
                </div>
              ))}
            </div>
          ))}
        </DataSection>
      )}

      {Array.isArray(lead.attachments) && lead.attachments.length > 0 && (
        <DataSection title={`Attachments (${lead.attachments.length})`}>
          <ul className="space-y-1.5">
            {lead.attachments.map((f: any, i: number) => (
              <li
                key={i}
                className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-lg bg-stone-50 border border-stone-200 text-sm"
              >
                <span className="truncate text-stone-800">{f.fileName}</span>
                <span className="text-[11px] text-stone-500 shrink-0">
                  {formatBytes(f.fileSize)}
                </span>
              </li>
            ))}
          </ul>
        </DataSection>
      )}
    </div>
  );
}

/* ─── Shared UI ─── */
function FilterChip({ active, onClick, label }: { active: boolean; onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`text-[10px] font-bold uppercase tracking-wider px-2 py-1 rounded-md border transition-colors ${
        active
          ? "bg-stone-900 text-white border-stone-900"
          : "bg-white text-stone-700 border-stone-300 active:bg-stone-100 hover:bg-stone-100"
      }`}
    >
      {label}
    </button>
  );
}

function KpiCard({
  label, value, sub, color, subTone,
}: { label: string; value: string | number; sub?: string; color?: string; subTone?: string }) {
  return (
    <div className="bg-white p-3 sm:p-4 rounded-2xl border border-stone-200 shadow-sm">
      <p className="text-[10px] sm:text-[10.5px] font-bold uppercase tracking-wider text-stone-500">{label}</p>
      <p className={`mt-1 text-2xl sm:text-[28px] font-bold leading-tight tabular-nums ${color || "text-stone-900"}`}>{value}</p>
      {sub && <p className={`text-[10.5px] sm:text-[11px] mt-0.5 ${subTone || "text-stone-500"}`}>{sub}</p>}
    </div>
  );
}

function DataSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h3 className="text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-1.5 px-1">{title}</h3>
      <div className="bg-white rounded-xl border border-stone-200 p-3 space-y-2">{children}</div>
    </div>
  );
}

function Row({ label, value }: { label: string; value?: string | number }) {
  if (value === undefined || value === null || String(value).trim() === "") return null;
  return (
    <div className="flex items-start justify-between gap-3 text-[13px]">
      <span className="text-stone-500 shrink-0">{label}</span>
      <span className="text-stone-800 text-right break-words font-medium">{String(value)}</span>
    </div>
  );
}

function formatBytes(bytes?: number) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0;
  let n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}
