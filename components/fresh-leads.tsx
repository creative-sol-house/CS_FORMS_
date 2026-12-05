"use client";

import { useEffect, useMemo, useState } from "react";
import { InquiryDoc, SessionUser } from "@/lib/types";
import ChatModal from "@/components/ChatModal";
import ManageLeadModal from "@/components/ManageLeadModal";
import LeadForm from "@/components/LeadForm"; // 👈 Added missing import

const STATUSES = ["Select", "Reached Out", "Pending", "Interested", "Call Back", "Approved", "Not Interested"] as const;

const ICONS = {
  chat: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z",
  edit: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  eye: "M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  search: "M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z",
  refresh: "M4 4v5h5M20 20v-5h-5M5.6 9A8 8 0 0119 8.5M18.4 15A8 8 0 015 15.5",
  inbox: "M3 13h5l1 3h6l1-3h5M3 13l2.5-7.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L21 13v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5z",
};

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

const GRID = "lg:grid lg:grid-cols-[minmax(0,2.2fr)_minmax(0,1.3fr)_minmax(0,1.2fr)_70px_150px_124px] lg:items-center lg:gap-4";

export default function FreshLeadsPage() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [loading, setLoading] = useState(false);
  const [leads, setLeads] = useState<InquiryDoc[]>([]);
  const [error, setError] = useState("");

  const [f, setF] = useState({ search: "", from: "", to: "", industry: "" });
  const setFilter = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  const [selected, setSelected] = useState<InquiryDoc | null>(null);
  const [chatLead, setChatLead] = useState<InquiryDoc | null>(null);
  
  // 👈 Added missing state for editing
  const [editingLead, setEditingLead] = useState<InquiryDoc | null>(null);

  const isAdmin = user?.role === "admin";

  useEffect(() => {
    (async () => {
      try {
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          setUser((await res.json()).user);
          await loadLeads();
        }
      } catch {
      } finally {
        setChecking(false);
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadLeads = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/inquiries/select", { cache: "no-store" });
      if (res.status === 401) return setUser(null);
      const json = await res.json();
      json.success ? setLeads(json.inquiries || []) : setError(json.error || "Failed to load fresh leads");
    } catch (e: any) {
      setError(e.message || "Network error");
    } finally {
      setLoading(false);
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
    if (updates.status && updates.status !== "Select") setLeads((p) => p.filter((l) => l._id !== id));
    const json = await patch(id, updates);
    if (!json.success) return loadLeads();
    const updated = json.inquiry as InquiryDoc;
    if ((updated as any).status !== "Select") {
      setLeads((p) => p.filter((l) => l._id !== id));
      if (selected?._id === id) setSelected(null);
      if (chatLead?._id === id) setChatLead(null);
      return;
    }
    setLeads((p) => p.map((l) => (l._id === id ? updated : l)));
    if (selected?._id === id) setSelected(updated);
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
    () => Array.from(new Set(leads.map((l) => ((l as any).industry || "").trim()).filter(Boolean))).sort() as string[],
    [leads]
  );

  const filtered = useMemo(() => {
    const q = f.search.toLowerCase();
    const from = f.from ? new Date(f.from).setHours(0, 0, 0, 0) : -Infinity;
    const to = f.to ? new Date(f.to).setHours(23, 59, 59, 999) : Infinity;
    return leads.filter((l: any) => {
      const t = new Date(l.createdAt).getTime();
      if (l.status !== "Select" || t < from || t > to) return false;
      if (f.industry && (l.industry || "") !== f.industry) return false;
      return (
        !q ||
        [l.fullName, l.email, l.phone, l.consultantName, l.companyName, l.industry].some((v) =>
          v?.toLowerCase?.().includes(q)
        )
      );
    });
  }, [leads, f]);

  const activeFilters = Object.values(f).filter(Boolean).length;

  const stats = useMemo(
    () => [
      { label: "Waiting", value: leads.length },
      { label: "New in 24h", value: leads.filter((l) => hoursOld(l.createdAt) < 24).length },
      { label: "Unread chats", value: leads.reduce((n, l) => n + unreadCountFor(l, user?.name || ""), 0) },
    ],
    [leads, user]
  );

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
        <dl className="grid grid-cols-3 divide-x divide-stone-200 rounded-xl border border-stone-200 bg-white shadow-sm sm:flex">
          {stats.map((s) => (
            <div key={s.label} className="px-4 py-2.5 sm:px-6">
              <dt className="text-[11px] font-medium uppercase tracking-wide text-stone-500">{s.label}</dt>
              <dd className="text-xl font-semibold tabular-nums text-stone-900">{s.value}</dd>
            </div>
          ))}
        </dl>
        <button
          onClick={loadLeads}
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 rounded-lg border border-stone-200 bg-white px-3.5 py-2 text-sm font-semibold text-stone-700 hover:bg-stone-50 disabled:opacity-60"
        >
          <Icon d={ICONS.refresh} className={`w-4 h-4 ${loading ? "animate-spin" : ""}`} />
          {loading ? "Refreshing" : "Refresh"}
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
          {error}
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
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 lg:w-[34rem]">
            <input aria-label="From date" type="date" value={f.from} onChange={(e) => setFilter("from", e.target.value)} className={field} />
            <input aria-label="To date" type="date" value={f.to} onChange={(e) => setFilter("to", e.target.value)} className={field} />
            <select aria-label="Industry" value={f.industry} onChange={(e) => setFilter("industry", e.target.value)} className={`${field} col-span-2 sm:col-span-1`}>
              <option value="">All industries</option>
              {industryOptions.map((ind) => <option key={ind}>{ind}</option>)}
            </select>
          </div>
          {activeFilters > 0 && (
            <button onClick={() => setF({ search: "", from: "", to: "", industry: "" })} className="rounded-lg px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50">
              Clear ({activeFilters})
            </button>
          )}
        </div>

        {/* Column headings (desktop) */}
        <div className={`hidden ${GRID} border-b border-stone-200 bg-stone-50 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wide text-stone-500`}>
          <span>Client</span><span>Industry / Service</span><span>Created by</span><span>Age</span><span>Status</span><span className="text-right">Actions</span>
        </div>

        <ul className="divide-y divide-stone-100">
          {loading && leads.length === 0 &&
            Array.from({ length: 4 }).map((_, k) => <li key={k} className="h-16 animate-pulse bg-stone-50" />)}

          {filtered.map((i: any) => {
            const unread = unreadCountFor(i, user.name);
            return (
              <li key={i._id} className={`space-y-2 px-3 py-3 sm:px-4 lg:space-y-0 hover:bg-stone-50/70 ${GRID}`}>
                <div className="flex min-w-0 items-start justify-between gap-2">
                  <button onClick={() => setSelected(i)} className="min-w-0 text-left">
                    <p className="truncate text-sm font-semibold text-stone-900 hover:text-indigo-700">{title(i)}</p>
                    <p className="truncate text-xs text-stone-500">{subtitle(i)}</p>
                  </button>
                  <span className="shrink-0 text-xs text-stone-400 lg:hidden">{relTime(i.createdAt)}</span>
                </div>
                <div className="min-w-0 text-xs">
                  <p className="truncate font-medium text-stone-700">{i.industry || "No industry"}</p>
                  <p className="truncate text-stone-500">{i.serviceCategory || "General"}</p>
                </div>
                <p className="truncate text-xs text-stone-600">
                  <span className="lg:hidden text-stone-400">Created by </span>{creator(i)}
                </p>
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

        {!loading && filtered.length === 0 && (
          <div className="px-4 py-14 text-center">
            <p className="font-semibold text-stone-800">{activeFilters ? "No leads match these filters" : "No fresh leads"}</p>
            <p className="mt-1 text-sm text-stone-500">
              {activeFilters ? "Try widening the dates or clearing the search." : "New leads show up here until they get a status."}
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
            setLeads((prev) =>
              prev.map((i) => (i._id === updated._id ? updated : i))
            );
            setEditingLead(null);
          }}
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