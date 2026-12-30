"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { InquiryDoc, SessionUser, UserDoc, waitingOn } from "@/lib/types";
import ChatModal from "@/components/ChatModal";
import ManageLeadModal from "@/components/ManageLeadModal";
import LeadForm from "@/components/LeadForm";
import { createLeadSync } from "@/lib/lead-sync";
import { useListWindow } from "@/lib/use-list-window";
import { DIARY_ICON, DiaryModal, LeadPatch } from "@/components/LeadDiary";

const POLL_MS = 45_000; // same rhythm as the dashboard, only while the tab is visible

const STATUSES = ["Select", "Reached Out", "Pending", "Interested", "Call Back", "Approved", "Not Interested"] as const;

const ICONS = {
  chat: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z",
  edit: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  eye: "M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  search: "M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z",
  refresh: "M4 4v5h5M20 20v-5h-5M5.6 9A8 8 0 0119 8.5M18.4 15A8 8 0 015 15.5",
  inbox: "M3 13h5l1 3h6l1-3h5M3 13l2.5-7.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L21 13v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5z",
  user: "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z",
};

type Scope = "all" | "mine-assigned" | "mine-created" | "unassigned" | "assigned";

const unreadCountFor = (lead: InquiryDoc, userName: string) =>
  (lead.messages || []).reduce(
    (n, m) =>
      m.sender === userName || (Array.isArray(m.readBy) && m.readBy.includes(userName)) ? n : n + 1,
    0
  );

const hoursOld = (iso: string) => (Date.now() - new Date(iso).getTime()) / 36e5;

function relTime(iso: string) {
  const h = hoursOld(iso);
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m ago`;
  if (h < 24) return `${Math.round(h)}h ago`;
  if (h < 24 * 7) return `${Math.round(h / 24)}d ago`;
  return new Date(iso).toLocaleDateString();
}

const Icon = ({ d, className = "w-4 h-4" }: { d: string; className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
    <path d={d} />
  </svg>
);

const GRID = "lg:grid lg:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_64px_140px_124px] lg:items-center lg:gap-3";
const GRID_ADMIN = "lg:grid lg:grid-cols-[28px_minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.1fr)_minmax(0,1.3fr)_64px_140px_124px] lg:items-center lg:gap-3";

export default function FreshLeadsPage({ me, assignees = [] }: { me: SessionUser; assignees?: UserDoc[] }) {
  const [user, setUser] = useState<SessionUser | null>(me);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [leads, setLeads] = useState<InquiryDoc[]>([]);
  const [error, setError] = useState("");

  const [f, setF] = useState({ search: "", from: "", to: "", industry: "", assignee: "" });
  const [scope, setScope] = useState<Scope>(me.role === "admin" ? "unassigned" : "all");
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [bulkTo, setBulkTo] = useState("");
  const [assigning, setAssigning] = useState(false);
  const [flash, setFlash] = useState("");
  const setFilter = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const [selected, setSelected] = useState<InquiryDoc | null>(null);
  const [chatLead, setChatLead] = useState<InquiryDoc | null>(null);
  const [diaryLead, setDiaryLead] = useState<InquiryDoc | null>(null);
  
  // 👈 Added missing state for editing
  const [editingLead, setEditingLead] = useState<InquiryDoc | null>(null);

  const isAdmin = user?.role === "admin";
  const defaultScope: Scope = isAdmin ? "unassigned" : "all";
  // Admin sees every unassigned lead, plus assigned ones the assignee hasn't started.
  // A developer sees "Select" leads, plus leads reassigned to them that they haven't updated yet.
  const isFresh = (l: InquiryDoc) =>
    isAdmin
      ? !l.assignedTo || l.status === "Select" || !!waitingOn(l)
      : l.status === "Select" || waitingOn(l, user) === user?.name;
  const waiting = (l: InquiryDoc) => !!l.assignedTo && (l.status === "Select" || !!waitingOn(l));
  const grid = isAdmin ? GRID_ADMIN : GRID;

  // Admins assign to anyone; business developers listed first
  const people = useMemo(
    () => [...assignees].sort((a, b) =>
      a.role === b.role ? a.name.localeCompare(b.name) : a.role === "business_developer" ? -1 : 1),
    [assignees]
  );

  useEffect(() => {
    (async () => {
      try {
        await loadLeads();
      } catch {
      } finally {
        setChecking(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const [sync] = useState(() => createLeadSync("/api/admin/inquiries/select"));
  const leadsRef = useRef(leads);
  useEffect(() => { leadsRef.current = leads; }, [leads]);

  // quiet = background refresh, which only downloads what changed
  const loadLeads = async (quiet = false) => {
    if (!quiet) setLoading(true);
    if (!quiet) setError("");
    try {
      const res = quiet ? await sync.changes(() => leadsRef.current) : await sync.full();
      if (res.status === 401) return setUser(null);
      const list = res.leads;
      if (list) {
        setLeads(list);
        // drop picks for leads that are no longer fresh
        setPicked((p) => (p.size ? new Set([...p].filter((id) => list.some((l) => l._id === id))) : p));
      } else if (!quiet) setError(res.error || "Failed to load fresh leads");
    } catch (e: any) {
      if (!quiet) setError(e.message || "Network error");
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  // Poll every 45s while this tab is visible, so a lead the admin assigns shows up on its own
  const loadRef = useRef(loadLeads);
  useEffect(() => { loadRef.current = loadLeads; });
  useEffect(() => {
    if (!user) return;
    let timer: ReturnType<typeof setInterval> | null = null;
    let last = Date.now();
    const poll = () => {
      if (document.visibilityState !== "visible" || !navigator.onLine) return;
      last = Date.now();
      loadRef.current(true);
    };
    const start = () => { if (timer) clearInterval(timer); timer = setInterval(poll, POLL_MS); };
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    const onVis = () => {
      if (document.visibilityState === "visible") { if (Date.now() - last >= POLL_MS) poll(); start(); }
      else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVis);
    return () => { stop(); document.removeEventListener("visibilitychange", onVis); };
  }, [user]);

  const showFlash = (msg: string) => {
    setFlash(msg);
    setTimeout(() => setFlash(""), 3500);
  };

  // Admin: give one lead to someone (or "" to unassign)
  const assignOne = async (lead: InquiryDoc, name: string) => {
    const before = lead.assignedTo || "";
    if (name === before) return;
    setLeads((p) => p.map((l) => (l._id === lead._id ? { ...l, assignedTo: name } : l)));
    try {
      const json = await patch(lead._id, { assignedTo: name });
      if (!json.success) throw new Error(json.error || "Could not assign");
      setLeads((p) => p.map((l) => (l._id === lead._id ? json.inquiry : l)));
      showFlash(name ? `${title(lead)} assigned to ${name}` : `${title(lead)} unassigned`);
    } catch (e: any) {
      setLeads((p) => p.map((l) => (l._id === lead._id ? { ...l, assignedTo: before } : l)));
      setError(e.message || "Could not assign");
    }
  };

  // Admin: give all ticked leads to one person
  const assignPicked = async () => {
    if (!picked.size) return;
    const ids = [...picked];
    const name = bulkTo === "__none__" ? "" : bulkTo;
    if (!bulkTo) return;
    setAssigning(true);
    try {
      const json = await patch("__bulk_assign__", { ids, assignedTo: name });
      if (!json.success) throw new Error(json.error || "Could not assign");
      setLeads((p) => p.map((l) => (picked.has(l._id) ? { ...l, assignedTo: name } : l)));
      setPicked(new Set());
      setBulkTo("");
      showFlash(name ? `${ids.length} lead${ids.length > 1 ? "s" : ""} assigned to ${name}` : `${ids.length} lead${ids.length > 1 ? "s" : ""} unassigned`);
    } catch (e: any) {
      setError(e.message || "Could not assign");
    } finally {
      setAssigning(false);
    }
  };

  const patch = async (id: string, updates: any) => {
    const res = await fetch("/api/admin/inquiries", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id, updates }),
    });
    return res.json();
  };

  const updateLead = async (id: string, updates: any) => {
    // Show a status change right away; a failed save reloads the list below
    if (updates.status) setLeads((p) => p.map((l) => (l._id === id ? { ...l, status: updates.status } : l)));
    const json = await patch(id, updates).catch(() => ({ success: false }));
    if (!json.success) return loadLeads();
    const updated = json.inquiry as InquiryDoc;
    if (!isFresh(updated)) {
      setLeads((p) => p.filter((l) => l._id !== id));
      if (selected?._id === id) setSelected(null);
      if (chatLead?._id === id) setChatLead(null);
      return;
    }
    setLeads((p) => p.map((l) => (l._id === id ? updated : l)));
    if (selected?._id === id) setSelected(updated);
  };

  // The diary saves itself; put the saved fields into every copy of the lead
  const patchLead = (id: string, patch: LeadPatch) => {
    const merge = (l: InquiryDoc | null) => (l?._id === id ? { ...l, ...patch } : l);
    setLeads((p) => p.map((l) => (l._id === id ? { ...l, ...patch } : l)));
    setSelected(merge);
    setDiaryLead(merge);
  };

  const openChat = async (lead: InquiryDoc) => {
    setChatLead(lead);
    try {
      const json = await patch(lead._id, { markRead: true });
      if (json.success) {
        const updated = json.inquiry as InquiryDoc;
        setChatLead((p) => (p?._id === lead._id ? updated : p));
        setLeads((p) => p.map((l) => (l._id === lead._id ? updated : l)));
      }
    } catch {}
  };

  const sendMessage = async (text: string) => {
    if (!chatLead) return;
    const json = await patch(chatLead._id, { newMessage: text });
    if (!json.success) throw new Error(json.error || "Send failed");
  };

  const industryOptions = useMemo(
    () => Array.from(new Set(leads.map((l) => ((l as any).industry || "").trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b)) as string[],
    [leads]
  );

  const filtered = useMemo(() => {
    const q = f.search.toLowerCase();
    const from = f.from ? new Date(f.from).setHours(0, 0, 0, 0) : -Infinity;
    const to = f.to ? new Date(f.to).setHours(23, 59, 59, 999) : Infinity;
    const me = user?.name || "";
    return leads.filter((l: any) => {
      const t = new Date(l.createdAt).getTime();
      if (!isFresh(l) || t < from || t > to) return false;
      if (f.industry && (l.industry || "") !== f.industry) return false;
      if (f.assignee && (l.assignedTo || "") !== f.assignee) return false;
      if (scope === "unassigned" && l.assignedTo) return false;
      if (scope === "assigned" && !waiting(l)) return false;
      if (scope === "mine-assigned" && l.assignedTo !== me) return false;
      if (scope === "mine-created" && !(l.createdById === user?.userId || l.createdBy === me)) return false;
      return (
        !q ||
        [l.fullName, l.email, l.phone, l.consultantName, l.companyName, l.industry, l.assignedTo].some((v) =>
          v?.toLowerCase?.().includes(q)
        )
      );
    });
    // isFresh only depends on user, which is listed
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leads, f, scope, user]);

  const { count, endRef } = useListWindow(filtered.length);

  const activeFilters = Object.values(f).filter(Boolean).length + (scope !== defaultScope ? 1 : 0);

  const stats = useMemo(() => {
    const me = user?.name || "";
    type Stat = { label: string; value: number; scope?: Scope };
    const base: Stat[] = isAdmin
      ? [
          { label: "Unassigned", value: leads.filter((l) => !l.assignedTo).length, scope: "unassigned" as Scope },
          { label: "Waiting on assignee", value: leads.filter(waiting).length, scope: "assigned" as Scope },
        ]
      : [
          { label: "Waiting", value: leads.length, scope: "all" as Scope },
          { label: "Assigned to me", value: leads.filter((l) => l.assignedTo === me).length, scope: "mine-assigned" as Scope },
        ];
    base.push(
      { label: "New in 24h", value: leads.filter((l) => hoursOld(l.createdAt) < 24).length },
      { label: "Unread chats", value: leads.reduce((n, l) => n + unreadCountFor(l, me), 0) },
    );
    return base;
  }, [leads, user, isAdmin]);

  const scopes: [Scope, string][] = isAdmin
    ? [["unassigned", "Unassigned"], ["assigned", "Waiting on assignee"], ["all", "All"]]
    : [["all", "All"], ["mine-assigned", "Assigned to me"], ["mine-created", "Created by me"]];

  const allPicked = filtered.length > 0 && filtered.every((l) => picked.has(l._id));
  const togglePick = (id: string) =>
    setPicked((p) => { const n = new Set(p); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const togglePickAll = () =>
    setPicked(allPicked ? new Set() : new Set(filtered.map((l) => l._id)));

  const title = (i: any) => (i.clientType === "Business" && i.companyName?.trim?.()) || i.fullName || "Unnamed lead";
  const subtitle = (i: any) =>
    i.clientType === "Business" && i.companyName?.trim?.() && i.fullName ? i.fullName : i.email || "";
  const creator = (i: any) =>
    i.createdBy || i.auditLogs?.find((l: any) => l.action === "Created")?.performedBy || i.consultantName || "Unknown";
  const shell = "min-h-[50vh] flex items-center justify-center text-black";
  if (checking) return <div className={shell}><div className="w-6 h-6 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" /></div>;
  if (!user) return <div className={shell}><p className="text-sm text-slate-500">Please sign in from the dashboard first.</p></div>;

  const field =
    "w-full min-w-0 rounded-lg border border-stone-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/20";

  return (
    <div className="text-black space-y-3">
      {/* Summary */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <dl className="grid grid-cols-2 divide-x divide-y divide-stone-200 overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm sm:flex sm:divide-y-0">
          {stats.map((s) => {
            const inner = (
              <>
                <dt className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{s.label}</dt>
                <dd className="text-xl font-semibold tabular-nums text-stone-900">{s.value}</dd>
              </>
            );
            return s.scope ? (
              <button
                key={s.label}
                onClick={() => setScope(s.scope!)}
                className={`px-4 py-2.5 text-left sm:px-6 transition-colors hover:bg-stone-50 ${scope === s.scope && s.scope !== defaultScope ? "bg-amber-50" : ""}`}
              >
                {inner}
              </button>
            ) : (
              <div key={s.label} className="px-4 py-2.5 sm:px-6">{inner}</div>
            );
          })}
        </dl>
        <button
          onClick={() => loadLeads()}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          <Icon d={ICONS.refresh} className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Refreshing" : "Refresh"}
        </button>
      </div>

      {error && (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          <span>{error}</span>
          <button onClick={() => setError("")} className="text-xs font-semibold hover:underline">Dismiss</button>
        </div>
      )}
      {flash && (
        <div role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-800">
          {flash}
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm">
        {/* Filters */}
        <div className="flex flex-col gap-2 border-b border-stone-200 p-3 lg:flex-row lg:items-center">
          <div className="relative flex-1">
            <Icon d={ICONS.search} className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400" />
            <input
              className={`${field} pl-9`}
              placeholder="Search name, company, email, phone"
              value={f.search}
              onChange={(e) => setFilter("search", e.target.value)}
            />
          </div>
          <div className={`grid grid-cols-2 gap-2 ${isAdmin ? "sm:grid-cols-4 lg:w-176" : "sm:grid-cols-3 lg:w-136"}`}>
            <input aria-label="From date" type="date" value={f.from} onChange={(e) => setFilter("from", e.target.value)} className={field} />
            <input aria-label="To date" type="date" value={f.to} onChange={(e) => setFilter("to", e.target.value)} className={field} />
            <select aria-label="Industry" value={f.industry} onChange={(e) => setFilter("industry", e.target.value)} className={`${field} col-span-2 sm:col-span-1`}>
              <option value="">All industries</option>
              {industryOptions.map((ind) => <option key={ind}>{ind}</option>)}
            </select>
            {isAdmin && (
              <select aria-label="Assigned to" value={f.assignee} onChange={(e) => setFilter("assignee", e.target.value)} className={`${field} col-span-2 sm:col-span-1`}>
                <option value="">Anyone</option>
                {people.map((p) => <option key={p._id} value={p.name}>{p.name}</option>)}
              </select>
            )}
          </div>
          {activeFilters > 0 && (
            <button onClick={() => { setF({ search: "", from: "", to: "", industry: "", assignee: "" }); setScope(defaultScope); }} className="rounded-lg px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">
              Clear ({activeFilters})
            </button>
          )}
        </div>

        {/* Scope tabs */}
        <div className="flex flex-wrap items-center gap-1.5 border-b border-stone-200 px-3 py-2">
          {scopes.map(([k, label]) => (
            <button
              key={k}
              onClick={() => setScope(k)}
              className={`rounded-full px-3 py-1 text-xs font-semibold transition-colors ${
                scope === k ? "bg-stone-900 text-white" : "bg-stone-100 text-stone-600 hover:bg-stone-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Bulk assign bar (admin) */}
        {isAdmin && picked.size > 0 && (
          <div className="flex flex-wrap items-center gap-2 border-b border-indigo-200 bg-indigo-50 px-3 py-2.5">
            <span className="text-sm font-semibold text-indigo-900">{picked.size} selected</span>
            <select
              aria-label="Assign selected leads to"
              value={bulkTo}
              onChange={(e) => setBulkTo(e.target.value)}
              className="min-w-44 rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-sm outline-none focus:ring-2 focus:ring-indigo-500/20"
            >
              <option value="">Assign to…</option>
              {people.map((p) => (
                <option key={p._id} value={p.name}>{p.name}{p.role === "admin" ? " (admin)" : ""}</option>
              ))}
              <option value="__none__">Remove assignment</option>
            </select>
            <button
              onClick={assignPicked}
              disabled={!bulkTo || assigning}
              className="rounded-lg bg-indigo-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {assigning ? "Assigning…" : "Assign"}
            </button>
            <button onClick={() => setPicked(new Set())} className="ml-auto text-xs font-semibold text-indigo-700 hover:underline">
              Clear selection
            </button>
          </div>
        )}

        {/* Column headings (desktop) */}
        <div className={`hidden ${grid} border-b border-stone-200 bg-stone-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500`}>
          {isAdmin && (
            <input type="checkbox" aria-label="Select all shown leads" checked={allPicked} onChange={togglePickAll} className="h-4 w-4 accent-indigo-600" />
          )}
          <span>Client</span><span>Industry / Service</span><span>Created by</span><span>Assigned to</span><span>Age</span><span>Status</span><span className="text-right">Actions</span>
        </div>

        <ul className="divide-y divide-stone-100">
          {loading && leads.length === 0 &&
            Array.from({ length: 4 }).map((_, k) => <li key={k} className="h-16 animate-pulse bg-stone-50" />)}

          {filtered.slice(0, count).map((i: any) => {
            const unread = unreadCountFor(i, user.name);
            const mine = !isAdmin && i.assignedTo === user.name;
            return (
              <li
                key={i._id}
                className={`space-y-2 px-3 py-3 sm:px-4 lg:space-y-0 ${grid} ${
                  picked.has(i._id) ? "bg-indigo-50/60" : mine ? "bg-amber-50/50 hover:bg-amber-50" : "hover:bg-stone-50/70"
                }`}
              >
                {isAdmin && (
                  <input
                    type="checkbox"
                    aria-label={`Select ${title(i)}`}
                    checked={picked.has(i._id)}
                    onChange={() => togglePick(i._id)}
                    className="hidden h-4 w-4 accent-indigo-600 lg:block"
                  />
                )}
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <div className="flex min-w-0 items-start gap-2.5">
                    {isAdmin && (
                      <input
                        type="checkbox"
                        aria-label={`Select ${title(i)}`}
                        checked={picked.has(i._id)}
                        onChange={() => togglePick(i._id)}
                        className="mt-1 h-4 w-4 shrink-0 accent-indigo-600 lg:hidden"
                      />
                    )}
                    <button onClick={() => setSelected(i)} className="min-w-0 text-left">
                      <p className="flex items-center gap-1.5 truncate text-sm font-semibold text-stone-900 hover:text-indigo-700">
                        <span className="truncate">{title(i)}</span>
                        {mine && (
                          <span className="shrink-0 rounded-full border border-amber-300 bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-amber-800">
                            {waitingOn(i, user) === user.name ? "Reassigned to you" : "Assigned to you"}
                          </span>
                        )}
                        {isAdmin && waiting(i) && (
                          <span className="shrink-0 rounded-full border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wide text-indigo-700">
                            Not started
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-stone-500">{subtitle(i)}</p>
                    </button>
                  </div>
                  <span className="shrink-0 text-xs text-stone-400 lg:hidden">{relTime(i.createdAt)}</span>
                </div>
                <div className="min-w-0 text-xs">
                  <p className="truncate font-medium text-stone-700">{i.industry || "No industry"}</p>
                  <p className="truncate text-stone-500">{i.serviceCategory || "General"}</p>
                </div>
                <p className="truncate text-xs text-stone-600">
                  <span className="lg:hidden text-stone-400">Created by </span>{creator(i)}
                </p>
                <div className="min-w-0 text-xs">
                  {isAdmin ? (
                    <label className="flex items-center gap-2">
                      <span className="shrink-0 text-stone-400 lg:hidden">Assign to</span>
                      <select
                        aria-label={`Assign ${title(i)}`}
                        value={i.assignedTo || ""}
                        onChange={(e) => assignOne(i, e.target.value)}
                        className={`min-w-0 flex-1 rounded-lg border px-2 py-1.5 text-xs font-medium outline-none focus:ring-2 focus:ring-indigo-500/20 ${
                          i.assignedTo ? "border-indigo-200 bg-indigo-50 text-indigo-800" : "border-dashed border-stone-300 bg-white text-stone-500"
                        }`}
                      >
                        <option value="">Unassigned</option>
                        {people.map((p) => (
                          <option key={p._id} value={p.name}>{p.name}{p.role === "admin" ? " (admin)" : ""}</option>
                        ))}
                        {i.assignedTo && !people.some((p) => p.name === i.assignedTo) && (
                          <option value={i.assignedTo}>{i.assignedTo}</option>
                        )}
                      </select>
                    </label>
                  ) : (
                    <p className="flex items-center gap-1 truncate text-stone-600">
                      <span className="lg:hidden text-stone-400">Assigned to </span>
                      {i.assignedTo ? (
                        <span className={mine ? "font-semibold text-amber-800" : ""}>{mine ? "You" : i.assignedTo}</span>
                      ) : (
                        <span className="italic text-stone-400">Unassigned</span>
                      )}
                    </p>
                  )}
                </div>
                <span className="hidden lg:block text-xs tabular-nums text-stone-500">{relTime(i.createdAt)}</span>
                <div className="flex items-center gap-2 lg:contents">
                  <select
                    aria-label="Change status"
                    value={i.status}
                    onChange={(e) => updateLead(i._id, { status: e.target.value })}
                    className="min-w-0 flex-1 rounded-lg border border-stone-200 bg-white px-2 py-1.5 text-xs font-medium text-stone-800 outline-none focus:ring-2 focus:ring-indigo-500/20"
                  >
                    {STATUSES.map((s) => <option key={s}>{s}</option>)}
                  </select>
                  <div className="flex items-center justify-end gap-1.5">
                    <IconButton label="Chat" badge={unread > 0} onClick={() => openChat(i)}>
                      <Icon d={ICONS.chat} />
                    </IconButton>
                    <IconButton label="Diary" onClick={() => setDiaryLead(i)}>
                      <Icon d={DIARY_ICON} />
                    </IconButton>
                    <IconButton label="View" onClick={() => setSelected(i)}>
                      <Icon d={ICONS.eye} />
                    </IconButton>
                    <IconButton label="Edit" onClick={() => setEditingLead(i)}>
                      <Icon d={ICONS.edit} />
                    </IconButton>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
        <div ref={endRef} />

        {!loading && filtered.length === 0 && (
          <div className="px-4 py-14 text-center">
            <p className="font-semibold text-stone-800">{activeFilters ? "No leads match these filters" : isAdmin ? "No unassigned leads" : "No fresh leads"}</p>
            <p className="mt-1 text-sm text-stone-500">
              {activeFilters
                ? "Try widening the dates or clearing the search."
                : isAdmin
                  ? "Every lead with nobody assigned shows up here, whatever its status. Assign them to someone from this list."
                  : "New leads you create, and leads an admin assigns to you, show up here until you update their status."}
            </p>
          </div>
        )}

        <p className="border-t border-stone-200 bg-stone-50 px-4 py-2 text-xs text-stone-500">
          Showing {filtered.length} of {leads.length} lead{leads.length !== 1 ? "s" : ""}
        </p>
      </div>

      {selected && (
        <ManageLeadModal
          lead={selected}
          onClose={() => setSelected(null)}
          onUpdate={(updates) => updateLead(selected._id, updates)}
          onPatch={(p) => patchLead(selected._id, p)}
          onDelete={() => {}}
          developers={people}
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
            setLeads((prev) =>
              prev.map((i) => (i._id === updated._id ? updated : i))
            );
            setEditingLead(null);
          }}
        />
      )}

      {diaryLead && (
        <DiaryModal
          lead={diaryLead}
          title={title(diaryLead)}
          currentUser={user.name}
          isAdmin={isAdmin}
          onPatch={(p) => patchLead(diaryLead._id, p)}
          onClose={() => setDiaryLead(null)}
        />
      )}

      {chatLead && (
        <ChatModal
          lead={chatLead}
          currentUser={user.name}
          currentUserRole={user.role}
          onClose={() => setChatLead(null)}
          onSendMessage={sendMessage}
        />
      )}
    </div>
  );
}

function IconButton({
  children, label, onClick, badge,
}: { children: React.ReactNode; label: string; onClick: () => void; badge?: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      aria-label={label}
      className="relative grid h-9 w-9 shrink-0 place-items-center rounded-lg border border-stone-200 bg-white text-stone-600 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20"
    >
      {children}
      {badge && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-rose-500 ring-2 ring-white" />}
    </button>
  );
}
