"use client";

import { useEffect, useMemo, useState } from "react";
import { InquiryDoc, SessionUser } from "@/lib/types";
import ChatModal from "@/components/ChatModal";
import ManageLeadModal from "@/components/ManageLeadModal";
import LeadForm from "@/components/LeadForm"; // 👈 Added missing import

const STATUSES = ["Select", "Reached Out", "Pending", "Interested", "Call Back", "Approved", "Not Interested"] as const;

const ICONS = {
  chat: "M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z",
  eye: "M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7zM15 12a3 3 0 11-6 0 3 3 0 016 0z",
  search: "M21 21l-4.35-4.35M17 10.5a6.5 6.5 0 11-13 0 6.5 6.5 0 0113 0z",
  refresh: "M4 4v5h5M20 20v-5h-5M5.6 9A8 8 0 0119 8.5M18.4 15A8 8 0 015 15.5",
  inbox: "M3 13h5l1 3h6l1-3h5M3 13l2.5-7.5A2 2 0 017.4 4h9.2a2 2 0 011.9 1.5L21 13v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5z",
};

const TONES = [
  "from-indigo-500 to-violet-500",
  "from-sky-500 to-indigo-500",
  "from-emerald-500 to-teal-500",
  "from-rose-500 to-orange-400",
  "from-fuchsia-500 to-purple-500",
  "from-amber-500 to-rose-500",
];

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

const railTone = (iso: string) =>
  hoursOld(iso) < 24 ? "bg-emerald-400" : hoursOld(iso) < 72 ? "bg-amber-400" : "bg-rose-400";

const Icon = ({ d, className = "w-4 h-4" }: { d: string; className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" viewBox="0 0 24 24">
    <path d={d} />
  </svg>
);

const GRID = "lg:grid lg:grid-cols-[minmax(0,2.4fr)_minmax(0,1.2fr)_minmax(0,1fr)_minmax(0,1fr)_150px_88px] lg:items-center lg:gap-4";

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
  const initials = (s: string) =>
    s.split(/\s+/).slice(0, 2).map((w) => w[0]?.toUpperCase()).join("") || "?";
  const tone = (s: string) => TONES[[...s].reduce((a, c) => a + c.charCodeAt(0), 0) % TONES.length];

  const shell = "min-h-screen flex items-center justify-center bg-[#fafaf9] text-black";
  if (checking) return <div className={shell}><div className="w-6 h-6 rounded-full border-2 border-indigo-200 border-t-indigo-600 animate-spin" /></div>;
  if (!user) return <div className={shell}><p className="text-sm text-slate-500">Please sign in from the dashboard first.</p></div>;

  const field =
    "w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none transition focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/10";

  return (
    <div className="min-h-screen bg-[#fafaf9] text-black">
      <main className="max-w-7xl mx-auto px-0 sm:px-2 py-2 sm:py-4">
        {/* Header */}
        <header className="flex items-end justify-between gap-3 mb-5 sm:mb-7">
          <div>
            <h1 className="text-2xl sm:text-4xl font-extrabold tracking-tight">Fresh leads</h1>
            <p className="text-sm text-black/50 mt-1">New enquiries waiting for a status. Pick one to move it along.</p>
          </div>
          <button
            onClick={loadLeads}
            disabled={loading}
            className="group inline-flex items-center gap-2 rounded-xl bg-stone-900 px-3.5 py-2 text-xs sm:text-sm font-semibold text-white shadow-lg shadow-stone-900/10 transition hover:bg-stone-800 active:scale-95 disabled:opacity-60"
          >
            <Icon d={ICONS.refresh} className={`w-4 h-4 ${loading ? "animate-spin" : "group-hover:rotate-180 transition-transform duration-500"}`} />
            <span className="hidden sm:inline">{loading ? "Refreshing" : "Refresh"}</span>
          </button>
        </header>

        {/* Stats */}
        <div className="grid grid-cols-3 gap-2 sm:gap-3 mb-4">
          {stats.map((s) => (
            <div key={s.label} className="rounded-2xl border border-stone-200 bg-white px-3 sm:px-5 py-3 shadow-sm">
              <div className="text-xl sm:text-3xl font-extrabold tabular-nums tracking-tight">{s.value}</div>
              <div className="text-[11px] sm:text-xs text-black/50">{s.label}</div>
            </div>
          ))}
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {error}
          </div>
        )}

        {/* Filters */}
        <div className="sticky top-2 z-10 mb-4 rounded-2xl border border-stone-200 bg-white/90 p-2.5 backdrop-blur-xl shadow-sm">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Icon d={ICONS.search} className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-black/40" />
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
              <select
                aria-label="Industry"
                value={f.industry}
                onChange={(e) => setFilter("industry", e.target.value)}
                className={`${field} col-span-2 sm:col-span-1`}
              >
                <option value="">All industries</option>
                {industryOptions.map((ind) => <option key={ind}>{ind}</option>)}
              </select>
            </div>
            {activeFilters > 0 && (
              <button
                onClick={() => setF({ search: "", from: "", to: "", industry: "" })}
                className="rounded-xl px-3 py-2 text-xs font-semibold text-indigo-600 hover:bg-indigo-50"
              >
                Clear {activeFilters}
              </button>
            )}
          </div>
        </div>

        <p className="mb-2 px-1 text-xs text-black/50">
          Showing {filtered.length} of {leads.length} lead{leads.length !== 1 ? "s" : ""}
        </p>

        {/* Column headings (desktop) */}
        {filtered.length > 0 && (
          <div className={`hidden ${GRID} px-5 pb-2 text-xs font-semibold text-black/40`}>
            <span>Client</span><span>Industry</span><span>Service</span><span>Created by</span><span>Status</span><span />
          </div>
        )}

        {/* List */}
        <ul className="space-y-2.5">
          {loading && leads.length === 0 &&
            Array.from({ length: 4 }).map((_, k) => (
              <li key={k} className="h-[84px] rounded-2xl bg-white border border-stone-200 animate-pulse" />
            ))}

          {filtered.map((i: any) => {
            const unread = unreadCountFor(i, user.name);
            const name = title(i);
            return (
              <li
                key={i._id}
                className={`relative overflow-hidden rounded-2xl border border-stone-200 bg-white pl-4 pr-3 py-3 sm:px-5 sm:pl-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md space-y-2.5 lg:space-y-0 ${GRID}`}
              >
                <span className={`absolute inset-y-0 left-0 w-1.5 ${railTone(i.createdAt)}`} title={`Created ${relTime(i.createdAt)}`} />

                {/* Client */}
                <div className="flex min-w-0 items-center gap-3">
                  <div className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br ${tone(name)} text-sm font-bold text-white shadow-sm`}>
                    {initials(name)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{name}</p>
                    <p className="truncate text-xs text-black/50">{subtitle(i)}</p>
                  </div>
                  <span className="shrink-0 text-xs tabular-nums text-black/40 lg:hidden">{relTime(i.createdAt)}</span>
                </div>

                {/* Meta */}
                <div className="flex flex-wrap gap-1.5 lg:contents">
                  <span className="truncate rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 lg:bg-transparent lg:p-0">
                    {i.industry || "No industry"}
                  </span>
                  <span className="truncate rounded-full bg-stone-100 px-2.5 py-1 text-xs text-black/70 lg:bg-transparent lg:p-0">
                    {i.serviceCategory || "General"}
                  </span>
                  <span className="truncate rounded-full bg-stone-100 px-2.5 py-1 text-xs text-black/70 lg:bg-transparent lg:p-0">
                    {creator(i)}
                  </span>
                </div>

                {/* Status + actions */}
                <div className="flex items-center gap-2 lg:contents">
                  <select
                    aria-label="Change status"
                    value={i.status}
                    onChange={(e) => updateLead(i._id, { status: e.target.value })}
                    className="min-w-0 flex-1 rounded-xl border border-indigo-100 bg-indigo-50/60 px-2.5 py-2 text-xs font-semibold text-indigo-800 outline-none transition hover:bg-indigo-50 focus:ring-4 focus:ring-indigo-500/10"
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
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {!loading && filtered.length === 0 && (
          <div className="mt-2 grid place-items-center rounded-3xl border border-dashed border-stone-300 bg-white/50 px-4 py-16 text-center">
            <div className="mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-indigo-50 text-indigo-500">
              <Icon d={ICONS.inbox} className="w-7 h-7" />
            </div>
            <p className="font-semibold">{activeFilters ? "No leads match these filters" : "You're all caught up"}</p>
            <p className="mt-1 max-w-xs text-sm text-black/50">
              {activeFilters ? "Try widening the dates or clearing the search." : "New leads show up here until they get a status."}
            </p>
          </div>
        )}
      </main>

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
      className="relative grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-stone-200 bg-white text-black/60 transition hover:border-indigo-200 hover:bg-indigo-50 hover:text-indigo-700 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-indigo-500/20 active:scale-95"
    >
      {children}
      {badge && <span className="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 animate-pulse rounded-full bg-rose-500 ring-2 ring-white" />}
    </button>
  );
}