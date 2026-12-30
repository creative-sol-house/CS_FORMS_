"use client";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { InquiryDoc, SessionUser, UserDoc, ServiceCategory, hasOpenMeeting, draftKey, waitingOn } from "@/lib/types";
import Sidebar from "@/components/Sidebar";
import UpNextWidget from "@/components/up-next-widget";
import InstallButton from "@/components/install-button";
import EnableNotifications from "@/components/EnableNotifications";
import { disablePush } from "@/lib/push-client";
import { createLeadSync } from "@/lib/lead-sync";
import { useIsDesktop, useListWindow } from "@/lib/use-list-window";
import dynamic from "next/dynamic";

// Loaded only when first shown, to keep the first page load small
const UsersPanel = dynamic(() => import("@/components/UsersPanel"));
const UserAnalysisPanel = dynamic(() => import("@/components/UserAnalysisPanel"));
const LeadAnalysisPanel = dynamic(() => import("@/components/LeadAnalysisPanel"));
const ManageLeadModal = dynamic(() => import("@/components/ManageLeadModal"));
const ChatModal = dynamic(() => import("@/components/ChatModal"));
const LeadForm = dynamic(() => import("@/components/LeadForm"));
const DiaryModal = dynamic(() => import("@/components/LeadDiary").then((m) => m.DiaryModal));
const SchedulePage = dynamic(() => import("@/components/schedule-page"));
const FreshLeadsPage = dynamic(() => import("@/components/fresh-leads"));
const TrendChart = dynamic(() => import("@/components/dashboard-charts").then((m) => m.TrendChart), { ssr: false });
const StatusChart = dynamic(() => import("@/components/dashboard-charts").then((m) => m.StatusChart), { ssr: false });

/* ───────────────────────── constants ───────────────────────── */

type ServiceFilter = "All" | ServiceCategory;
type Region = "All" | "Local" | "International";

const SERVICE_TABS: { value: ServiceFilter; label: string; short: string }[] = [
  { value: "All", label: "All Services", short: "All" },
  { value: "Automation Software", label: "Automation", short: "Auto" },
  { value: "Web Development", label: "Web Dev", short: "Web" },
  { value: "Logo Design", label: "Logo", short: "Logo" },
  { value: "Digital Marketing", label: "Marketing", short: "Mktg" },
  { value: "Mobile App Development", label: "Mobile App", short: "App" },
  { value: "Software Development", label: "Software", short: "Soft" },
  { value: "UI/UX Design", label: "UI/UX", short: "UI/UX" },
  { value: "Social Media Marketing", label: "Social Media", short: "SMM" },
  { value: "Search Engine Optimization", label: "SEO", short: "SEO" },
  { value: "Content Writing", label: "Content", short: "Content" },
  { value: "Data Entry", label: "Data Entry", short: "Data" },
  { value: "Voice Over Services", label: "Voice Over", short: "Voice" },
  { value: "Virtual Assistance", label: "Virtual Assistant", short: "VA" },
  { value: "Business Solutions", label: "Business Solutions", short: "Biz" },
  { value: "Hosting", label: "Hosting", short: "Host" },
  { value: "Production Houses", label: "Production Houses", short: "Prod" },
  { value: "Other", label: "Other", short: "Other" },
];

const STATUSES = ["Select", "Reached Out", "Pending", "Interested", "Call Back", "Approved", "Not Interested"] as const;
const REAL_STATUSES = STATUSES.filter((s) => s !== "Select");

const STATUS_COLOR: Record<string, string> = {
  "Select": "#6b7280",
  "Reached Out": "#f97316", Pending: "#f59e0b", Interested: "#4f46e5",
  "Call Back": "#8b5cf6", Approved: "#10b981", "Not Interested": "#ef4444",
};
const STATUS_PILL: Record<string, string> = {
  Approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  "Not Interested": "bg-rose-50 text-rose-700 border-rose-200",
  Interested: "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Select": "bg-stone-50 text-stone-700 border-stone-200",
  "Reached Out": "bg-orange-50 text-orange-700 border-orange-200",
  Pending: "bg-amber-50 text-amber-700 border-amber-200",
  "Call Back": "bg-violet-50 text-violet-700 border-violet-200",
};
const ROLE_BADGE = {
  admin: { label: "Admin", cls: "bg-violet-50 text-violet-700 border-violet-200" },
  business_developer: { label: "BD", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  client: { label: "Client", cls: "bg-stone-100 text-stone-700 border-stone-200" },
};
const TITLES: Record<string, string> = {
  dashboard: "Dashboard Overview", leads: "Total Leads", users: "User Management",
  "user-analysis": "User Analysis", "fresh-leads": "Fresh Leads", schedule: "Schedule",
  "lead-analysis": "Lead Analysis", "password-requests": "Password Requests",
};
const TONES = {
  indigo: { text: "text-indigo-600", bar: "bg-indigo-500", track: "bg-indigo-100", ring: "ring-indigo-500" },
  stone: { text: "text-stone-500", bar: "bg-stone-800", track: "bg-stone-100", ring: "ring-stone-500" },
  emerald: { text: "text-emerald-600", bar: "bg-emerald-500", track: "bg-emerald-100", ring: "ring-emerald-500" },
  rose: { text: "text-rose-600", bar: "bg-rose-500", track: "bg-rose-100", ring: "ring-rose-500" },
  amber: { text: "text-amber-600", bar: "bg-amber-500", track: "bg-amber-100", ring: "ring-amber-500" },
  blue: { text: "text-blue-600", bar: "bg-blue-500", track: "bg-blue-100", ring: "ring-blue-500" },
};
type Tone = keyof typeof TONES;

const ICON = {
  eye: ["M15 12a3 3 0 11-6 0 3 3 0 016 0z", "M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z"],
  eyeOff: ["M13.875 18.825A10.05 10.05 0 0112 19c-4.478 0-8.268-2.943-9.543-7a9.97 9.97 0 011.563-3.029m5.858.908a3 3 0 114.243 4.243M9.878 9.878l4.242 4.242M9.88 9.88l-3.29-3.29m7.532 7.532l3.29 3.29M3 3l3.59 3.59m0 0A9.953 9.953 0 0112 5c4.478 0 8.268 2.943 9.543 7a10.025 10.025 0 01-4.132 5.411m0 0L21 21"],
  key: ["M15 7a2 2 0 012 2m4 0a6 6 0 01-7.743 5.743L11 17H9v2H7v2H4a1 1 0 01-1-1v-2.586a1 1 0 01.293-.707l5.964-5.964A6 6 0 1121 9z"],
  logout: ["M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1"],
  plus: ["M12 4v16m8-8H4"],
  calendar: ["M8 7V3m8 4V3M3 11h18M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"],
  sun: ["M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"],
  chart: ["M9 19v-6a2 2 0 00-2-2H5a2 2 0 00-2 2v6a2 2 0 002 2h2a2 2 0 002-2zm0 0V9a2 2 0 012-2h2a2 2 0 012 2v10m-6 0a2 2 0 002 2h2a2 2 0 002-2m0 0V5a2 2 0 012-2h2a2 2 0 012 2v14a2 2 0 01-2 2h-2a2 2 0 01-2-2z"],
  diary: ["M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253"],
  chat: ["M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"],
  edit: ["M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"],
  trash: ["M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"],
  bell: ["M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V4a2 2 0 10-4 0v1.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"],
  clock: ["M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"],
  chevron: ["M19 9l-7 7-7-7"],
    grid: ["M4 6a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2V6zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2V6zM4 16a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2H6a2 2 0 01-2-2v-2zm10 0a2 2 0 012-2h2a2 2 0 012 2v2a2 2 0 01-2 2h-2a2 2 0 01-2-2v-2z"],
};

/* ───────────────────────── helpers ───────────────────────── */

const L = (i: InquiryDoc) => i as any;

const unreadCountFor = (lead: InquiryDoc, name: string) =>
  (lead.messages || []).filter((m) => m.sender !== name && !(Array.isArray(m.readBy) && m.readBy.includes(name))).length;

const isOwn = (i: InquiryDoc, u?: SessionUser | null) =>
  !!u && ((L(i).createdById && L(i).createdById === u.userId) || (L(i).createdBy && L(i).createdBy === u.name) || (i.consultantName && i.consultantName === u.name));

const leadTitle = (i: InquiryDoc) => (i.clientType === "Business" && L(i).companyName?.trim?.()) || i.fullName || "Unnamed Lead";
const leadSubtitle = (i: InquiryDoc) => (i.clientType === "Business" && L(i).companyName?.trim?.() && i.fullName ? i.fullName : i.email || "");
const isIntl = (i: InquiryDoc) => {
  if (typeof L(i).isInternationalClient === "boolean") return L(i).isInternationalClient as boolean;
  const c = L(i).country?.trim?.();
  return !!c && c !== "Pakistan";
};
const creatorName = (i: InquiryDoc): string =>
  L(i).createdBy || i.auditLogs?.find((l) => l.action === "Created")?.performedBy || i.consultantName || "Unknown";

const inRange = (iso: string, from: string, to: string) => {
  const t = new Date(iso).getTime();
  if (from && t < new Date(from).setHours(0, 0, 0, 0)) return false;
  if (to && t > new Date(to).setHours(23, 59, 59, 999)) return false;
  return true;
};

type Filters = {
  search: string; from: string; to: string; service: ServiceFilter; status: string;
  industry: string; region: Region; creator: string; mine: boolean; unread: boolean;
};
const EMPTY: Filters = { search: "", from: "", to: "", service: "All", status: "", industry: "", region: "All", creator: "", mine: false, unread: false };

function applyFilters(list: InquiryDoc[], f: Filters, user: SessionUser | null) {
  const q = f.search.toLowerCase();
  return list.filter((i) => {
    if (f.service !== "All" && i.serviceCategory !== f.service) return false;
    if (f.status === "Assigned") { if (!i.assignedTo) return false; }
    else if (f.status && i.status !== f.status) return false;
    if (f.industry && (L(i).industry || "") !== f.industry) return false;
    if (f.region !== "All" && (f.region === "International") !== isIntl(i)) return false;
    if (f.creator && creatorName(i) !== f.creator) return false;
    if (f.mine && !isOwn(i, user)) return false;
    if (f.unread && user && unreadCountFor(i, user.name) === 0) return false;
    if (!inRange(i.createdAt, f.from, f.to)) return false;
    if (!q) return true;
    return [i.fullName, i.email, i.phone, i.consultantName, L(i).companyName].some((v) => v?.toLowerCase?.().includes(q));
  });
}

const api = async (url: string, method: string, body?: unknown) => {
  const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  return res.json();
};

/* ───────────────────────── ui atoms ───────────────────────── */

const inputCls = "w-full px-2.5 py-1.5 bg-white border border-stone-300 rounded-lg text-xs sm:text-sm text-black outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";
const labelCls = "block text-[9px] font-bold text-stone-500 mb-0.5 uppercase tracking-wider";
const cardCls = "bg-white border border-stone-200 rounded-xl shadow-sm";
const focusCls = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50";

function Icon({ d, className = "w-4 h-4", sw = 2 }: { d: string[]; className?: string; sw?: number }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={sw} viewBox="0 0 24 24" aria-hidden>
      {d.map((p) => <path key={p} strokeLinecap="round" strokeLinejoin="round" d={p} />)}
    </svg>
  );
}

function Badge({ cls, children }: { cls: string; children: ReactNode }) {
  return <span className={`inline-block shrink-0 px-1.5 py-0.5 rounded-full text-[8px] sm:text-[9px] font-bold uppercase tracking-wider border ${cls}`}>{children}</span>;
}

function IconButton({ children, label, onClick, badge, danger }: { children: ReactNode; label: string; onClick: () => void; badge?: boolean; danger?: boolean }) {
  return (
    <button
      onClick={onClick} title={label} aria-label={label}
      className={`relative inline-flex items-center justify-center w-8 h-8 sm:w-7 sm:h-7 rounded-lg border transition active:scale-95 shrink-0 ${focusCls} ${
        danger ? "bg-rose-50 border-rose-200 text-rose-600 hover:bg-rose-100"
               : "bg-stone-50 border-stone-200 text-stone-600 hover:bg-indigo-50 hover:border-indigo-200 hover:text-indigo-700"}`}
    >
      {children}
      {badge && <span className="absolute -top-0.5 -right-0.5 w-2 h-2 bg-rose-500 rounded-full ring-2 ring-white"/>}
    </button>
  );
}

const PILL = {
  indigo: "text-indigo-600",
  emerald: "text-emerald-600",
  amber: "text-amber-600",
};
function Pill({ icon, label, tone = "indigo", href, onClick, solid, badge }: { icon: string[]; label: string; tone?: keyof typeof PILL; href?: string; onClick?: () => void; solid?: boolean; badge?: number }) {
  const cls = `flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-lg border text-[11px] sm:text-sm font-semibold shrink-0 whitespace-nowrap transition-colors ${focusCls} ${
    solid ? "bg-indigo-600 border-indigo-600 text-white hover:bg-indigo-700" : "bg-white border-stone-200 text-stone-700 hover:bg-stone-50 hover:border-stone-300"}`;
  const inner = (
    <>
      <Icon d={icon} className={`w-3.5 h-3.5 sm:w-4 sm:h-4 ${solid ? "" : PILL[tone]}`} sw={2} />
      <span>{label}</span>
      {!!badge && (
        <span className="ml-0.5 min-w-5 rounded-full bg-amber-500 px-1.5 py-0.5 text-center text-[10px] font-bold leading-none text-white tabular-nums">
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </>
  );
  return href ? <Link href={href} className={cls}>{inner}</Link> : <button onClick={onClick} className={cls}>{inner}</button>;
}

function StatCard({ label, value, sub, tone = "stone", active, onClick, hero, pct }: { label: string; value: number; sub?: string; tone?: Tone; active?: boolean; onClick: () => void; hero?: boolean; pct?: number }) {
  const t = TONES[tone];
  return (
    <button
      onClick={onClick}
      className={`text-left p-3 sm:p-4 rounded-xl shadow-sm transition-colors ${focusCls} ${
        hero ? "bg-indigo-600 text-white" : "bg-white border border-stone-200 hover:border-stone-300"} ${active ? `ring-2 ring-offset-2 ${hero ? "ring-indigo-500" : t.ring}` : ""}`}
    >
      <p className={`text-[9px] sm:text-[10px] font-bold uppercase tracking-wider mb-1 ${hero ? "text-indigo-100" : t.text}`}>{label}</p>
      <p className={`text-2xl sm:text-3xl font-extrabold tabular-nums ${hero ? "" : "text-stone-800"}`}>{value}</p>
      {pct !== undefined ? (
        <div className={`w-full h-1 mt-2 rounded-full overflow-hidden ${t.track}`}><div className={`${t.bar} h-full transition-all duration-500`} style={{ width: `${pct}%` }} /></div>
      ) : sub && <p className={`text-[9px] sm:text-[10px] mt-1 font-medium ${hero ? "text-indigo-200" : "text-stone-500"}`}>{sub}</p>}
    </button>
  );
}

function Select({ label, value, onChange, children }: { label: string; value: string; onChange: (v: string) => void; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <label className={labelCls}>{label}</label>
      <select value={value} onChange={(e) => onChange(e.target.value)} className={`${inputCls} !px-2 !py-1 !text-[11px] bg-white`}>{children}</select>
    </div>
  );
}

/* ───────────────────────── filter panel ───────────────────────── */

function FilterPanel({ f, set, onClear, activeCount, industries, creators, statusOptions, showMine, showTabs, unreadTotal, title }: {
  f: Filters; set: (p: Partial<Filters>) => void; onClear: () => void; activeCount: number; industries: string[]; creators?: string[];
  statusOptions: readonly string[]; showMine?: boolean; showTabs?: boolean; unreadTotal?: number; title?: string;
}) {
  return (
    <div className={`${cardCls} p-2.5 sm:p-3 space-y-2.5`}>
      <div className="flex flex-wrap items-center gap-2">
        {title && <h3 className="text-xs sm:text-sm font-bold text-stone-800 mr-1">{title}</h3>}
        <input className={`${inputCls} flex-1 min-w-40`} placeholder="Search name, company, email, phone…" value={f.search} onChange={(e) => set({ search: e.target.value })} />
        {showMine && (
          <label className="inline-flex items-center gap-1.5 text-[11px] text-stone-700 cursor-pointer select-none">
            <input type="checkbox" checked={f.mine} onChange={(e) => set({ mine: e.target.checked })} className="w-3.5 h-3.5 accent-indigo-600" /> Mine
          </label>
        )}
        <button
          type="button" aria-pressed={f.unread} onClick={() => set({ unread: !f.unread })}
          className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition ${focusCls} ${f.unread ? "bg-rose-600 text-white border-rose-600 shadow-sm" : "bg-white text-stone-700 border-stone-300 hover:bg-stone-50"}`}
        >
          <Icon d={ICON.bell} className={`w-3.5 h-3.5 ${f.unread ? "text-white" : "text-rose-600"}`} /> Unread
          {!!unreadTotal && <span className={`text-[9px] font-bold min-w-4 text-center px-1 py-0.5 rounded-full ${f.unread ? "bg-white/25 text-white" : "bg-rose-600 text-white"}`}>{unreadTotal}</span>}
        </button>
        {activeCount > 0 && (
          <button onClick={onClear} className={`px-2.5 py-1.5 text-[11px] font-semibold text-stone-600 hover:text-stone-900 border border-stone-300 rounded-lg hover:bg-stone-50 ${focusCls}`}>
            Clear ({activeCount})
          </button>
        )}
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
        <div><label className={labelCls}>From</label><input type="date" value={f.from} onChange={(e) => set({ from: e.target.value })} className={`${inputCls} !px-2 !py-1 !text-[11px]`} /></div>
        <div><label className={labelCls}>To</label><input type="date" value={f.to} onChange={(e) => set({ to: e.target.value })} className={`${inputCls} !px-2 !py-1 !text-[11px]`} /></div>
        {creators ? (
          <Select label="Created by" value={f.creator} onChange={(v) => set({ creator: v })}>
            <option value="">Anyone</option>{creators.map((c) => <option key={c}>{c}</option>)}
          </Select>
        ) : (
          <Select label="Service" value={f.service} onChange={(v) => set({ service: v as ServiceFilter })}>
            {SERVICE_TABS.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
          </Select>
        )}
        <Select label="Industry" value={f.industry} onChange={(v) => set({ industry: v })}>
          <option value="">Any</option>{industries.map((x) => <option key={x}>{x}</option>)}
        </Select>
        <Select label="Status" value={f.status} onChange={(v) => set({ status: v })}>
          <option value="">Any</option>{statusOptions.map((s) => <option key={s}>{s}</option>)}
        </Select>
        <Select label="Region" value={f.region} onChange={(v) => set({ region: v as Region })}>
          <option value="All">All</option><option value="Local">Local (PK)</option><option value="International">International</option>
        </Select>
      </div>

      {showTabs && (
        <div className="flex items-center gap-0.5 border-b border-stone-200 overflow-x-auto scrollbar-hide">
          {SERVICE_TABS.map((t) => (
            <button key={t.value} onClick={() => set({ service: t.value })}
              className={`shrink-0 px-2.5 sm:px-3 py-1.5 text-[11px] sm:text-xs font-medium border-b-2 whitespace-nowrap transition-colors ${f.service === t.value ? "border-indigo-600 text-indigo-700" : "border-transparent text-black/60 hover:text-black hover:border-stone-300"}`}>
              <span className="hidden sm:inline">{t.label}</span><span className="sm:hidden">{t.short}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── lead list (cards on mobile, table on desktop) ───────────────────────── */

type Variant = "recent" | "bd" | "all";
type Ctx = {
  user: SessionUser; isAdmin: boolean; developers: UserDoc[]; users: UserDoc[];
  update: (id: string, u: any) => void; chat: (l: InquiryDoc) => void; diary: (l: InquiryDoc) => void; view: (l: InquiryDoc) => void;
  remove: (id: string) => void; canEdit: (l: InquiryDoc) => boolean; edit: (l: InquiryDoc) => void;
};

function LeadList({ leads, variant, c }: { leads: InquiryDoc[]; variant: Variant; c: Ctx }) {
  const recent = variant === "recent", bd = variant === "bd", all = variant === "all";

  const roleOf = (i: InquiryDoc) => {
    const id = L(i).createdById, name = creatorName(i);
    return (c.users.find((u) => id && u._id === id) || c.users.find((u) => u.name === name))?.role || (i.consultantName ? "business_developer" : "client");
  };

  const desktop = useIsDesktop();
  const { count, endRef } = useListWindow(leads.length);
  const rows = leads.slice(0, count);

  // Called as plain functions, not <Client/>: they are re-created on every render,
  // and React would throw away and rebuild every row each time.
  const Client = ({ i }: { i: InquiryDoc }) => (
    <div className="min-w-0">
      <p className="font-semibold text-xs sm:text-[13px] text-stone-800 truncate flex items-center gap-1">
        <span className="truncate">{leadTitle(i)}</span>
        {isIntl(i) && <span className="shrink-0 px-1 py-0.5 rounded text-[7px] font-bold uppercase tracking-wider bg-amber-50 text-amber-700 border border-amber-200">Intl</span>}
      </p>
      <p className="text-[11px] text-stone-500 truncate">{leadSubtitle(i)}</p>
    </div>
  );
  const Creator = ({ i }: { i: InquiryDoc }) => {
    const b = ROLE_BADGE[roleOf(i)];
    return <div className="flex items-center gap-1 min-w-0"><span className="text-[11px] text-stone-700 truncate">{creatorName(i)}</span><Badge cls={b.cls}>{b.label}</Badge></div>;
  };
  // "Select" sends the lead back to Fresh Leads, so it drops off this list
  const setStatus = (i: InquiryDoc, status: string) => {
    if (status === "Select" && !window.confirm(`Move ${leadTitle(i)} to Fresh Leads? It will leave the dashboard.`)) return;
    c.update(i._id, { status });
  };
  const StatusCell = ({ i }: { i: InquiryDoc }) => (
    <select value={i.status} onChange={(e) => setStatus(i, e.target.value)} aria-label={`Status of ${leadTitle(i)}`}
      className={`w-full min-w-0 text-[10px] border rounded-md p-1 focus:border-indigo-400 outline-none ${recent ? STATUS_PILL[i.status] || "bg-white border-stone-200" : "bg-white border-stone-200"}`}>
      {STATUSES.map((s) => <option key={s} value={s} className="bg-white text-black">{s === "Select" ? "Select (Fresh Leads)" : s}</option>)}
    </select>
  );
  const Assigned = ({ i }: { i: InquiryDoc }) => {
    if (all && c.isAdmin)
      return (
        <select value={i.assignedTo || ""} onChange={(e) => c.update(i._id, { assignedTo: e.target.value })} className="w-full text-[10px] border border-stone-200 rounded-md p-1 bg-white outline-none">
          <option value="">Unassigned</option>{c.developers.map((d) => <option key={d._id} value={d.name}>{d.name}</option>)}
        </select>
      );
    if (!i.assignedTo) return <span className="text-[10px] text-stone-400 italic">{bd ? "Unassigned" : "—"}</span>;
    const me = i.assignedTo === c.user.name;
    return (
      <div className="flex flex-col gap-0.5 min-w-0">
        <span className={`text-[11px] truncate ${me ? "text-indigo-700 font-semibold" : "text-stone-800"}`}>{i.assignedTo}{me ? " (you)" : ""}</span>
        {bd && !me && isOwn(i, c.user) && <span className="text-[8px] text-amber-700 bg-amber-50 border border-amber-200 rounded px-1 py-0.5 w-fit">You created · now with {i.assignedTo}</span>}
      </div>
    );
  };
  const Actions = ({ i, size = "w-3.5 h-3.5" }: { i: InquiryDoc; size?: string }) => {
    const unread = unreadCountFor(i, c.user.name) > 0;
    return (
      <div className="flex items-center justify-end gap-1">
        <IconButton label="Chat" onClick={() => c.chat(i)} badge={unread}><Icon d={ICON.chat} className={size} /></IconButton>
        <IconButton label="Diary" onClick={() => c.diary(i)}><Icon d={ICON.diary} className={size} /></IconButton>
        <IconButton label="View" onClick={() => c.view(i)}><Icon d={ICON.eye} className={size} /></IconButton>
        {c.canEdit(i) && <IconButton label="Edit" onClick={() => c.edit(i)}><Icon d={ICON.edit} className={size} /></IconButton>}
        {all && c.isAdmin && <IconButton label="Delete" danger onClick={() => c.remove(i._id)}><Icon d={ICON.trash} className={size} /></IconButton>}
      </div>
    );
  };
  const Industry = ({ i }: { i: InquiryDoc }) => <span className="text-[11px] text-indigo-700 font-medium truncate block">{L(i).industry || "—"}</span>;
  const Txt = ({ v }: { v?: string }) => <span className="text-[11px] text-stone-700 truncate block">{v || "—"}</span>;

  type Col = { h: string; w: string; cell: (i: InquiryDoc) => ReactNode; right?: boolean };
  const cols: Col[] = (
    recent ? [
      { h: "Client", w: "26%", cell: (i) => Client({ i }) },
      { h: "Service", w: "15%", cell: (i) => Txt({ v: i.serviceCategory }) },
      { h: "Industry", w: "15%", cell: (i) => Industry({ i }) },
      { h: "Created By", w: "22%", cell: (i) => Creator({ i }) },
      { h: "Status", w: "14%", cell: (i) => StatusCell({ i }) },
      { h: "Date", w: "8%", right: true, cell: (i) => <span className="text-[10px] text-stone-500">{new Date(i.createdAt).toLocaleDateString()}</span> },
    ] : bd ? [
      { h: "Client", w: "22%", cell: (i) => Client({ i }) },
      { h: "Created By", w: "16%", cell: (i) => Creator({ i }) },
      { h: "Industry", w: "14%", cell: (i) => Industry({ i }) },
      { h: "Assigned To", w: "18%", cell: (i) => Assigned({ i }) },
      { h: "Status", w: "14%", cell: (i) => StatusCell({ i }) },
      { h: "", w: "16%", right: true, cell: (i) => Actions({ i }) },
    ] : [
      { h: "Client", w: "20%", cell: (i) => Client({ i }) },
      { h: "Created By", w: "13%", cell: (i) => Creator({ i }) },
      { h: "Industry", w: "12%", cell: (i) => Industry({ i }) },
      { h: "Service", w: "12%", cell: (i) => Txt({ v: i.serviceCategory || "General" }) },
      { h: "Status", w: "12%", cell: (i) => StatusCell({ i }) },
      { h: "Assigned", w: "13%", cell: (i) => Assigned({ i }) },
      { h: "Actions", w: "18%", right: true, cell: (i) => Actions({ i }) },
    ]
  );

  const Empty = <p className="px-3 py-8 text-center text-xs text-black/50">No leads match these filters.</p>;

  return (
    <div className={`${cardCls} overflow-hidden`}>
      {/* mobile + tablet cards */}
      {!desktop && <ul className="lg:hidden divide-y divide-stone-100">
        {leads.length === 0 ? <li>{Empty}</li> : rows.map((i) => {
          const unread = unreadCountFor(i, c.user.name);
          return (
            <li key={i._id} className="px-3 py-3 space-y-1.5 active:bg-stone-50">
              <div className="flex items-start justify-between gap-2">
                {Client({ i })}
                {recent ? <div className="w-28 shrink-0">{StatusCell({ i })}</div> : unread > 0 && <span className="shrink-0 min-w-4.5 h-4.5 px-1 flex items-center justify-center rounded-full bg-rose-600 text-white text-[9px] font-bold">{unread}</span>}
              </div>
              <div className="flex items-center gap-1.5 text-[10px] text-stone-500 flex-wrap">
                {Creator({ i })}
                <span>·</span><span className="truncate">{i.serviceCategory || "General"}</span>
                {L(i).industry && <><span>·</span><span className="truncate text-indigo-600 font-medium">{L(i).industry}</span></>}
                {recent && <span className="ml-auto">{new Date(i.createdAt).toLocaleDateString()}</span>}
              </div>
              {!recent && i.assignedTo && <div className="text-[10px] text-stone-500 flex items-center gap-1 flex-wrap">Assigned to {Assigned({ i })}</div>}
              {!recent && (
                <div className="flex items-center gap-1.5 pt-0.5">
                  <div className="flex-1 min-w-0">{StatusCell({ i })}</div>
                  {Actions({ i })}
                </div>
              )}
            </li>
          );
        })}
      </ul>}

      {/* desktop table */}
      {desktop && <div className="hidden lg:block overflow-x-auto">
        <table className={`w-full text-sm table-fixed ${recent ? "min-w-[900px]" : "min-w-[1020px]"}`}>
          <thead>
            <tr className="bg-stone-50 border-b border-stone-200">
              {cols.map((k, n) => <th key={n} style={{ width: k.w }} className={`px-3 py-2.5 font-semibold text-stone-600 text-[10px] uppercase tracking-wider ${k.right ? "text-right" : "text-left"}`}>{k.h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-stone-100">
            {leads.length === 0 ? <tr><td colSpan={cols.length}>{Empty}</td></tr> : rows.map((i) => (
              <tr key={i._id} className="hover:bg-stone-50/70 transition-colors">
                {cols.map((k, n) => <td key={n} className={`px-3 py-2.5 min-w-0 ${k.right ? "text-right" : ""}`}>{k.cell(i)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>}
      <div ref={endRef} />
    </div>
  );
}

/* ───────────────────────── login ───────────────────────── */

function LoginScreen({ onLogin, loading, error }: { onLogin: (e: string, p: string) => void; loading: boolean; error: string }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [forgot, setForgot] = useState(false);
  const [fEmail, setFEmail] = useState("");
  const [fLoading, setFLoading] = useState(false);
  const [fMsg, setFMsg] = useState({ type: "", text: "" });

  const submitForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setFLoading(true); setFMsg({ type: "", text: "" });
    try {
      const json = await api("/api/auth/forgot-password", "POST", { email: fEmail });
      setFMsg(json.success ? { type: "success", text: json.message } : { type: "error", text: json.error });
      if (json.success) setFEmail("");
    } catch { setFMsg({ type: "error", text: "Network error" }); }
    finally { setFLoading(false); }
  };

  const field = "w-full px-3.5 py-3 text-sm text-black rounded-xl border border-stone-300 outline-none transition focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20";
  return (
    <main className="min-h-screen flex items-center justify-center px-4 py-8 bg-[#fafaf9] text-black">
      <div className="w-full max-w-md">
        <div className="text-center mb-8">
          <h1 className="text-3xl font-bold tracking-tight">Sign In</h1>
          <p className="text-sm text-black/60 mt-1.5">Manage client inquiries</p>
        </div>
        <div className="rounded-3xl bg-white border border-stone-200 p-5 sm:p-7 space-y-4 shadow-xl shadow-stone-900/5">
          <div>
            <label className="block text-[11px] font-semibold mb-2 uppercase tracking-wide">Email Address</label>
            <input type="email" autoComplete="email" className={field} placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <div>
            <label className="block text-[11px] font-semibold mb-2 uppercase tracking-wide">Password</label>
            <div className="relative flex items-center">
              <input type={show ? "text" : "password"} autoComplete="current-password" className={`${field} pr-10`} placeholder="••••••••"
                value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === "Enter" && onLogin(email, password)} />
              <button type="button" onClick={() => setShow(!show)} aria-label={show ? "Hide password" : "Show password"} className="absolute right-3 text-stone-400 hover:text-stone-700 focus:outline-none">
                <Icon d={show ? ICON.eyeOff : ICON.eye} />
              </button>
            </div>
          </div>
          <div className="flex justify-end">
            <button type="button" onClick={() => setForgot(true)} className="text-xs font-medium text-indigo-600 hover:text-indigo-800 hover:underline">Forgot Password?</button>
          </div>
          {error && <div className="text-rose-700 text-xs bg-rose-50 border border-rose-200 rounded-xl px-3 py-2.5">{error}</div>}
          <button onClick={() => onLogin(email, password)} disabled={loading || !email || !password}
            className="w-full px-5 py-3 rounded-xl font-semibold text-sm text-white bg-stone-900 hover:bg-stone-800 active:scale-[.99] disabled:opacity-40 transition">
            {loading ? "Signing in…" : "Continue"}
          </button>
        </div>
      </div>

      {forgot && (
        <div className="fixed inset-0 bg-stone-900/40 backdrop-blur-sm flex items-center justify-center p-4 z-50">
          <div className="bg-white rounded-2xl max-w-sm w-full shadow-2xl border border-stone-200 overflow-hidden">
            <div className="p-4 border-b border-stone-200 flex justify-between items-center bg-stone-50">
              <h2 className="text-lg font-semibold">Request Password Reset</h2>
              <button onClick={() => { setForgot(false); setFMsg({ type: "", text: "" }); }} aria-label="Close" className="text-black/50 hover:text-black text-xl font-bold">✕</button>
            </div>
            <form onSubmit={submitForgot} className="p-4 sm:p-5 space-y-4">
              <p className="text-sm text-black/70">Enter your email address. An admin will be notified and your new password will be sent to your email.</p>
              <input type="email" required className="w-full px-3 py-2 border border-stone-300 rounded-xl outline-none focus:border-indigo-500" placeholder="you@example.com" value={fEmail} onChange={(e) => setFEmail(e.target.value)} />
              {fMsg.text && <div className={`text-xs px-3 py-2 rounded-xl border ${fMsg.type === "success" ? "bg-emerald-50 text-emerald-800 border-emerald-200" : "bg-rose-50 text-rose-800 border-rose-200"}`}>{fMsg.text}</div>}
              <button type="submit" disabled={fLoading || !fEmail} className="w-full py-2.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold rounded-xl disabled:opacity-40 transition">
                {fLoading ? "Sending..." : "Send Request"}
              </button>
            </form>
          </div>
        </div>
      )}
    </main>
  );
}

/* ───────────────────────── profile menu ───────────────────────── */

function ProfileMenu({ user, onPassword, onLogout }: { user: SessionUser; onPassword: () => void; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  const item = "w-full text-left px-3 py-2 text-sm rounded-xl flex items-center gap-2 transition-colors";
  return (
    <div ref={ref} className="relative shrink-0">
      <button onClick={() => setOpen(!open)} aria-expanded={open} className={`flex items-center gap-2 p-1 md:pr-3 bg-white border border-stone-200 hover:border-indigo-300 rounded-full shadow-sm transition-colors ${focusCls}`}>
        <div className="w-8 h-8 rounded-full bg-stone-900 text-white flex items-center justify-center font-bold text-sm overflow-hidden shrink-0">
          {user.profilePicture ? <img src={user.profilePicture} alt="Me" className="w-full h-full object-cover" /> : user.name.charAt(0).toUpperCase()}
        </div>
        <div className="hidden md:block text-left min-w-0">
          <p className="text-sm font-semibold leading-tight truncate max-w-30">{user.name}</p>
          <p className="text-[10px] text-black/60 uppercase tracking-wider">{user.role.replace("_", " ")}</p>
        </div>
        <Icon d={ICON.chevron} className={`hidden md:block w-3.5 h-3.5 text-black/50 transition-transform ${open ? "rotate-180" : ""}`} />
      </button>
      {open && (
        <div className="absolute right-0 top-full mt-2 w-60 max-w-[calc(100vw-1.5rem)] bg-white border border-stone-200 rounded-2xl shadow-xl z-50 overflow-hidden">
          <div className="p-3 border-b border-stone-100 bg-stone-50">
            <p className="text-sm font-semibold truncate">{user.name}</p>
            <p className="text-xs text-black/60 truncate">{user.email}</p>
          </div>
          <div className="p-2 space-y-1">
            <button onClick={() => { setOpen(false); onPassword(); }} className={`${item} hover:bg-indigo-50 hover:text-indigo-700`}><Icon d={ICON.key} className="w-4 h-4 text-black/50" />Request Password Change</button>
            <button onClick={onLogout} className={`${item} text-rose-600 hover:bg-rose-50`}><Icon d={ICON.logout} className="w-4 h-4 text-rose-500" />Sign Out</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* ───────────────────────── main ───────────────────────── */

// Lets the app open while offline; cleared on sign-out
const USER_KEY = "last-user";

export default function AdminClient() {
  const router = useRouter();
  const tab = useSearchParams().get("tab") || "dashboard";

  const [user, setUser] = useState<SessionUser | null>(null);
  const [checking, setChecking] = useState(true);
  const [loginLoading, setLoginLoading] = useState(false);
  const [loginError, setLoginError] = useState("");
  const [allInquiries, setInquiries] = useState<InquiryDoc[]>([]);
  // Fresh leads ("Select") stay off the dashboard until their status is updated.
  // A lead reassigned to me keeps its status but stays in my Fresh Leads until I update it.
  const inquiries = useMemo(
    () => allInquiries.filter((i) => i.status !== "Select" && !(user && user.role !== "admin" && waitingOn(i, user) === user.name)),
    [allInquiries, user]
  );
  const [allUsers, setAllUsers] = useState<UserDoc[]>([]);
  const [af, setAf] = useState<Filters>(EMPTY); // admin / total leads filters
  const [bf, setBf] = useState<Filters>(EMPTY); // business-developer dashboard filters
  const [selected, setSelected] = useState<InquiryDoc | null>(null);
  // Keeps a card mounted while its popup is open, so the success screen isn't cut off
  const [closingId, setClosingId] = useState<string | null>(null);
  const [chatLead, setChatLead] = useState<InquiryDoc | null>(null);
  const [diaryLead, setDiaryLead] = useState<InquiryDoc | null>(null);
  const [editingLead, setEditingLead] = useState<InquiryDoc | null>(null);
  const [addOpen, setAddOpen] = useState(false);
  const [addService, setAddService] = useState<ServiceCategory | undefined>();

  const isAdmin = user?.role === "admin";
  const patchA = (p: Partial<Filters>) => setAf((s) => ({ ...s, ...p }));
  const patchB = (p: Partial<Filters>) => setBf((s) => ({ ...s, ...p }));
  const passwordRequests = allUsers.filter((u) => u.passwordRequest === true);
  const developers = allUsers.filter((u) => u.role === "business_developer");

  /* data */
  const [sync] = useState(() => createLeadSync("/api/admin/inquiries"));
  const leadsRef = useRef(allInquiries);
  useEffect(() => { leadsRef.current = allInquiries; }, [allInquiries]);
  const loadInquiries = async () => {
    const res = await sync.full();
    if (res.status === 401) return setUser(null);
    if (res.leads) setInquiries(res.leads);
  };
  const loadUsers = async () => {
    const json = await (await fetch("/api/admin/users", { cache: "no-store" })).json();
    if (json.success) setAllUsers(json.users);
  };
  const bootstrap = async (u: SessionUser, leads: Promise<void>, users?: Promise<void>) => {
    setUser(u);
    try { localStorage.setItem(USER_KEY, JSON.stringify(u)); } catch {}
    // User Analysis loads its own data when its tab opens
    await Promise.all([leads, u.role === "admin" ? users || loadUsers() : null]);
  };

  useEffect(() => {
    (async () => {
      try {
        // Ask for everything at once instead of one after the other
        let wasAdmin = false;
        try { wasAdmin = JSON.parse(localStorage.getItem(USER_KEY) || "null")?.role === "admin"; } catch {}
        const leads = loadInquiries();
        const users = wasAdmin ? loadUsers() : undefined;
        leads.catch(() => {}); users?.catch(() => {}); // failures are handled in bootstrap
        const res = await fetch("/api/auth/me", { cache: "no-store" });
        if (res.ok) {
          const me = (await res.json()).user;
          await bootstrap(me, leads, users);
        } else if (res.status === 401) {
          try { localStorage.removeItem(USER_KEY); } catch {}
        }
      } catch {
        // No network: open with the last signed-in user so leads can still be drafted
        if (!navigator.onLine) {
          try { setUser(JSON.parse(localStorage.getItem(USER_KEY) || "null")); } catch {}
        }
      } finally { setChecking(false); }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Fetch the form code while online so it still opens if the connection drops
  useEffect(() => {
    if (!user) return;
    import("@/components/LeadForm").catch(() => {});
    import("@/components/ManageLeadModal").catch(() => {});
    import("@/components/LeadDiary").catch(() => {});
    const refresh = () => { loadInquiries().catch(() => {}); };
    window.addEventListener("online", refresh);
    return () => window.removeEventListener("online", refresh);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user]);

  // Opened from a notification: ?lead=<id>
  const leadParam = useSearchParams().get("lead");
  useEffect(() => {
    if (!user || !leadParam) return;
    (async () => {
      try {
        const json = await (await fetch(`/api/admin/inquiries?focus=${encodeURIComponent(leadParam)}`, { cache: "no-store" })).json();
        if (json.success && json.inquiries[0]) setSelected(json.inquiries[0]);
      } catch {}
      router.replace(`?tab=${tab}`);
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, leadParam]);

  // An unfinished new lead saved on this device
  const [hasDraft, setHasDraft] = useState(false);
  useEffect(() => {
    if (!user || addOpen) return;
    try { setHasDraft(!!localStorage.getItem(draftKey(user.userId))); } catch {}
  }, [user, addOpen]);

  /* updates: poll the list every 45s, only while this tab is visible.
     (A long-lived stream kept a Vercel function running per open tab.) */
  useEffect(() => {
    if (!user) return;
    const POLL_MS = 45_000;
    let timer: ReturnType<typeof setInterval> | null = null;
    let busy = false;
    let lastPoll = Date.now(); // the first load already happened in bootstrap
    // Keep an open lead/chat in step with the list, but only when it actually changed,
    // so an open form isn't reset by an identical copy.
    const refreshed = (list: InquiryDoc[]) => (p: InquiryDoc | null) => {
      if (!p) return p;
      const fresh = list.find((i) => i._id === p._id);
      return fresh && JSON.stringify(fresh) !== JSON.stringify(p) ? fresh : p;
    };
    const poll = async () => {
      if (busy || document.visibilityState !== "visible" || !navigator.onLine) return;
      busy = true;
      lastPoll = Date.now();
      try {
        const res = await sync.changes(() => leadsRef.current);
        if (res.status === 401) return setUser(null);
        const list = res.leads;
        if (!list) return;
        setInquiries(list);
        setSelected(refreshed(list));
        setChatLead(refreshed(list));
        setDiaryLead(refreshed(list));
      } catch {} finally { busy = false; }
    };
    const start = () => {
      if (timer) clearInterval(timer);
      timer = setInterval(poll, POLL_MS);
    };
    const stop = () => { if (timer) clearInterval(timer); timer = null; };
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        if (Date.now() - lastPoll >= POLL_MS) poll(); // catch up after being hidden
        start();
      } else stop();
    };
    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibility);
    return () => { stop(); document.removeEventListener("visibilitychange", onVisibility); };
  }, [user, sync]);

  /* actions */
  const setView = async (v: string) => {
    router.push(`?tab=${v}`);
    if (v === "password-requests" || v === "users") await loadUsers();
  };

  const login = async (email: string, password: string) => {
    setLoginLoading(true); setLoginError("");
    try {
      const json = await api("/api/auth/login", "POST", { email, password });
      if (!json.success) return setLoginError(json.error || "Login failed");
      const leads = loadInquiries();
      leads.catch(() => {});
      const me = await (await fetch("/api/auth/me", { cache: "no-store" })).json();
      await bootstrap(me.user, leads);
    } catch (e: any) { setLoginError("Network error: " + e.message); }
    finally { setLoginLoading(false); }
  };

  const logout = async () => {
    await disablePush();
    await fetch("/api/auth/logout", { method: "POST" });
    try { localStorage.removeItem(USER_KEY); } catch {}
    setUser(null); setInquiries([]);
  };

  const requestPassword = async () => {
    if (!user || !confirm("Request password reset? An admin will be notified.")) return;
    try {
      const json = await api("/api/auth/forgot-password", "POST", { email: user.email });
      if (json.success) { alert("Request sent. Admin notified by email."); setUser((p) => (p ? { ...p, passwordRequest: true } : p)); }
      else alert("Failed: " + (json.error || "Unknown error"));
    } catch { alert("Network error."); }
  };

  const resetPassword = async (u: UserDoc) => {
    const newPassword = prompt(`Enter new temporary password for ${u.name}:`);
    if (!newPassword) return;
    const json = await api("/api/admin/users", "PATCH", { userId: u._id, newPassword, clearRequest: true });
    if (json.success) { alert("Password reset successfully and emailed to user."); await loadUsers(); }
    else alert("Failed: " + json.error);
  };

  const updateLead = async (id: string, updates: any) => {
    // Show a status or assignee change right away, and put it back if the save fails
    const before = allInquiries.find((i) => i._id === id);
    const shown: Partial<InquiryDoc> = {}, undo: Partial<InquiryDoc> = {};
    if (updates.status !== undefined) { shown.status = updates.status; undo.status = before?.status; }
    if (updates.assignedTo !== undefined) { shown.assignedTo = updates.assignedTo; undo.assignedTo = before?.assignedTo; }
    const put = (patch: Partial<InquiryDoc>) => {
      if (!before || !Object.keys(patch).length) return;
      setInquiries((p) => p.map((i) => (i._id === id ? { ...i, ...patch } : i)));
      setSelected((p) => (p?._id === id ? { ...p, ...patch } : p));
    };
    put(shown);
    let json;
    try { json = await api("/api/admin/inquiries", "PATCH", { id, updates }); }
    catch { put(undo); return alert("Couldn't save. Check your connection and try again."); }
    if (!json.success) { put(undo); return alert(json.error || "Couldn't save the change."); }
    setInquiries((p) => p.map((i) => (i._id === id ? json.inquiry : i)));
    setSelected((p) => (p?._id === id ? json.inquiry : p));
  };

  /* The diary saves itself; put the saved fields into every copy of the lead. */
  const patchLead = (id: string, patch: Partial<InquiryDoc>) => {
    const merge = (l: InquiryDoc | null) => (l?._id === id ? { ...l, ...patch } : l);
    setInquiries((p) => p.map((i) => (i._id === id ? { ...i, ...patch } : i)));
    setSelected(merge);
    setDiaryLead(merge);
  };

  /* Throws on failure so the widget's popup can show the error. */
  const closeFollowUp = async (id: string, followUpStatus: "completed" | "cancelled") => {
    const json = await api("/api/admin/inquiries", "PATCH", { id, updates: { followUpStatus } });
    if (!json.success) throw new Error(json.error || "Couldn't update the follow-up. Please try again.");
    setInquiries((p) => p.map((i) => (i._id === id ? json.inquiry : i)));
    setSelected((p) => (p?._id === id ? json.inquiry : p));
  };

  const openChat = async (lead: InquiryDoc) => {
    setChatLead(lead);
    try {
      const json = await api("/api/admin/inquiries", "PATCH", { id: lead._id, updates: { markRead: true } });
      if (!json.success) return;
      setChatLead((p) => (p?._id === lead._id ? json.inquiry : p));
      setInquiries((p) => p.map((i) => (i._id === lead._id ? json.inquiry : i)));
    } catch {}
  };

  const sendMessage = async (text: string) => {
    if (!chatLead) return;
    const json = await api("/api/admin/inquiries", "PATCH", { id: chatLead._id, updates: { newMessage: text } });
    if (!json.success) throw new Error(json.error || "Send failed");
  };

  const remove = async (id: string) => {
    if (!confirm("Delete this inquiry permanently?")) return;
    await fetch(`/api/admin/inquiries?id=${id}`, { method: "DELETE" });
    setInquiries((p) => p.filter((i) => i._id !== id));
    setSelected(null);
  };

  const openAdd = (s?: ServiceCategory) => { setAddService(s); setAddOpen(true); };
  const canEdit = (l: InquiryDoc) => isAdmin || isOwn(l, user) || (!!user && l.assignedTo === user.name);

  /* derived */
  const mainLeads = useMemo(() => inquiries.filter((i) => i.status !== "Select"), [inquiries]);
  const industries = useMemo(() => Array.from(new Set(inquiries.map((i) => L(i).industry?.trim()).filter(Boolean) as string[])).sort((a, b) => a.localeCompare(b)), [inquiries]);
  const creators = useMemo(() => Array.from(new Set(inquiries.map(creatorName).filter((c) => c !== "Unknown"))).sort(), [inquiries]);
  const filtered = useMemo(() => applyFilters(inquiries, af, user), [inquiries, af, user]);
  const bdFiltered = useMemo(() => applyFilters(inquiries, bf, user), [inquiries, bf, user]);
  const activeCount = Object.keys(EMPTY).filter((k) => (af as any)[k] !== (EMPTY as any)[k]).length;
  const bdActiveCount = Object.keys(EMPTY).filter((k) => (bf as any)[k] !== (EMPTY as any)[k]).length;

  const bdSummary = useMemo(() => {
    const r = inquiries.filter((i) => inRange(i.createdAt, bf.from, bf.to));
    const n = (s: string) => r.filter((i) => i.status === s).length;
    return { total: r.length, approved: n("Approved"), pending: n("Pending"), mine: r.filter((i) => isOwn(i, user)).length };
  }, [inquiries, bf.from, bf.to, user]);

  const totalUnread = useMemo(() => (user ? inquiries.filter((i) => unreadCountFor(i, user.name) > 0).length : 0), [inquiries, user]);

  const trend = useMemo(() => {
    const m: Record<string, number> = {};
    mainLeads.forEach((i) => { const d = new Date(i.createdAt).toLocaleDateString("en-US", { month: "short", day: "numeric" }); m[d] = (m[d] || 0) + 1; });
    return Object.entries(m).map(([date, leads]) => ({ date, leads })).reverse();
  }, [mainLeads]);

  const pie = useMemo(() => REAL_STATUSES.map((s) => ({ name: s, value: mainLeads.filter((i) => i.status === s).length, color: STATUS_COLOR[s] })).filter((s) => s.value > 0), [mainLeads]);

  const upNext = useMemo(() => {
    const now = Date.now();
    return inquiries
      .filter((l) => (l._id === closingId || hasOpenMeeting(l)) && l.scheduledFollowUp?.date && new Date(l.scheduledFollowUp.date).getTime() >= now - 86400000)
      .sort((a, b) => new Date(a.scheduledFollowUp!.date).getTime() - new Date(b.scheduledFollowUp!.date).getTime())
      .slice(0, 3);
  }, [inquiries, closingId]);

  /* render */
  if (checking) return <div className="min-h-screen flex items-center justify-center bg-[#fafaf9] text-black">Loading...</div>;
  if (!user) return <LoginScreen onLogin={login} loading={loginLoading} error={loginError} />;

  const ctx: Ctx = { user, isAdmin, developers, users: allUsers, update: updateLead, chat: openChat, diary: setDiaryLead, view: setSelected, remove, canEdit, edit: setEditingLead };
  const title = isAdmin
    ? (tab === "fresh-leads" ? "Unassigned Leads" : TITLES[tab]) || "Dashboard Overview"
    : tab === "fresh-leads" || tab === "schedule" ? TITLES[tab] : "My Dashboard";
  const pct = (n: number) => (n / (mainLeads.length || 1)) * 100;
  // Admin: unassigned leads. Business developer: leads reassigned to me that I haven't updated yet.
  const freshBadge = allInquiries.filter((i) =>
    isAdmin ? !i.assignedTo : waitingOn(i, user) === user.name || (i.status === "Select" && i.assignedTo === user.name)
  ).length;
  const goStatus = (status: string) => { patchA({ status }); setView("leads"); };

  return (
    <div className="flex flex-col lg:flex-row min-h-screen bg-[#fafaf9] text-black">
      {isAdmin && <Sidebar user={user} view={tab} setView={setView} passwordRequestCount={passwordRequests.length} logout={logout} />}

      <main className="flex-1 w-full min-w-0 px-3 sm:px-5 lg:px-8 py-3 lg:py-6 overflow-x-hidden pb-24 lg:pb-8 max-w-[1600px] mx-auto">
        <header className="mb-4 sm:mb-6 space-y-3">
          <div className={`flex items-center justify-between gap-3 ${isAdmin ? "pr-12 lg:pr-0" : ""}`}>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2.5 sm:gap-3">
                {/* plain img so the service worker can show it offline */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/icons/icon-192-v4.png" alt="Leads" width={48} height={48} className="w-10 h-10 sm:w-12 sm:h-12 shrink-0" />
                <div className="min-w-0">
                  <h1 className="text-lg sm:text-2xl lg:text-3xl font-bold tracking-tight truncate">{title}</h1>
                  <p className="hidden sm:block text-sm text-black/60 mt-0.5">Manage and track your client inquiries</p>
                </div>
              </div>
              <EnableNotifications />
            </div>
            <ProfileMenu user={user} onPassword={requestPassword} onLogout={logout} />
          </div>
<div className="flex flex-wrap items-center gap-2 py-1">
  {tab !== "dashboard" && <Pill href="?tab=dashboard" icon={ICON.grid} label="Dashboard" />}
  {["dashboard", "leads"].includes(tab) && <Pill solid icon={ICON.plus} label="Add" onClick={() => openAdd()} />}
  <Pill href="?tab=schedule" tone="emerald" icon={ICON.calendar} label="Schedule" />
  <Pill href="?tab=fresh-leads" tone="amber" icon={ICON.sun} label={isAdmin ? "Unassigned Leads" : "Fresh Leads"} badge={freshBadge} />
  <Pill href="/sol-ad-dash/my-analytics" icon={ICON.chart} label="My Analytics" />
  <div className="shrink-0"><InstallButton /></div>
</div>
        </header>

        {hasDraft && (
          <div className="mb-4 flex flex-wrap items-center gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-xs sm:text-sm text-indigo-900">
            <span className="mr-auto font-medium">You have an unfinished lead saved on this device.</span>
            <button onClick={() => openAdd()} className="rounded-lg bg-indigo-600 px-3 py-1.5 font-semibold text-white hover:bg-indigo-700">Continue</button>
            <button
              onClick={() => { if (confirm("Delete this draft?")) { try { localStorage.removeItem(draftKey(user.userId)); } catch {} setHasDraft(false); } }}
              className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 font-semibold hover:bg-indigo-100"
            >
              Discard
            </button>
          </div>
        )}

        {user.passwordRequest && (
          <div className="mb-4 p-3 bg-amber-50 border border-amber-200 text-amber-800 rounded-xl text-xs sm:text-sm">
            Your password reset request is pending admin approval. A new password will be emailed to you.
          </div>
        )}

        {/* ── ADMIN DASHBOARD ── */}
        {tab === "dashboard" && isAdmin && (
          <div className="space-y-4 sm:space-y-6">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
              <StatCard hero label="Total Leads" value={mainLeads.length} sub="All time" onClick={() => goStatus("")} />
              <StatCard tone="stone" label="Assigned" value={mainLeads.filter((i) => i.assignedTo).length} pct={pct(mainLeads.filter((i) => i.assignedTo).length)} onClick={() => goStatus("Assigned")} />
              <StatCard tone="emerald" label="Approved" value={mainLeads.filter((i) => i.status === "Approved").length} pct={pct(mainLeads.filter((i) => i.status === "Approved").length)} onClick={() => goStatus("Approved")} />
              <StatCard tone="rose" label="Not Interested" value={mainLeads.filter((i) => i.status === "Not Interested").length} pct={pct(mainLeads.filter((i) => i.status === "Not Interested").length)} onClick={() => goStatus("Not Interested")} />
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-3 sm:gap-4">
              <div className={`lg:col-span-2 ${cardCls} p-3 sm:p-5`}>
                <h3 className="text-sm font-bold text-stone-800">Lead Acquisition Trend</h3>
                <p className="text-[11px] text-stone-400 mb-3">Volume over time</p>
                <div className="h-52 sm:h-72 w-full">
                  <TrendChart data={trend} />
                </div>
              </div>

              <div className={`${cardCls} p-3 sm:p-5 flex flex-col`}>
                <h3 className="text-sm font-bold text-stone-800 mb-2">Status Breakdown</h3>
                <div className="flex-1 min-h-48 relative">
                  <StatusChart data={pie} />
                  <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                    <span className="text-2xl font-extrabold text-stone-800 tabular-nums">{mainLeads.length}</span>
                    <span className="text-[9px] font-bold text-stone-400 uppercase tracking-wider">Total</span>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 mt-3 pt-3 border-t border-stone-100">
                  {REAL_STATUSES.map((s) => (
                    <div key={s} className="flex items-center gap-1.5 min-w-0">
                      <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: STATUS_COLOR[s] }} />
                      <span className="text-[11px] text-stone-600 font-medium truncate">{s}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <section>
              <div className="flex justify-between items-center mb-2 px-1">
                <h3 className="text-sm font-bold text-stone-800">Recent Leads</h3>
                <button onClick={() => setView("leads")} className="text-[11px] font-bold text-indigo-600 hover:text-indigo-800 uppercase tracking-wider">View All</button>
              </div>
              <LeadList leads={mainLeads.slice(0, 5)} variant="recent" c={ctx} />
            </section>
          </div>
        )}

        {/* ── BD DASHBOARD ── */}
        {tab === "dashboard" && !isAdmin && (
          <div className="space-y-4 sm:space-y-5">
            {upNext.length > 0 && (
              <section>
                <div className="flex items-center gap-2 mb-2 px-1"><Icon d={ICON.clock} className="w-4 h-4 text-indigo-600" sw={2.5} /><h2 className="text-sm font-bold text-stone-800">Up Next</h2></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                  {upNext.map((lead) => (
                    <UpNextWidget key={lead._id} lead={lead} onOpen={() => setSelected(lead)}
                      onMarkDone={(id) => closeFollowUp(id, "completed")}
                      onCancelMeeting={(id) => closeFollowUp(id, "cancelled")}
                      onPopupChange={(open) => setClosingId(open ? lead._id : null)} />
                  ))}
                </div>
              </section>
            )}

            <FilterPanel title="Filters" f={bf} set={patchB} onClear={() => setBf(EMPTY)} activeCount={bdActiveCount} industries={industries} statusOptions={REAL_STATUSES} showMine />

            <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5 sm:gap-4">
              <StatCard hero label="Total" value={bdSummary.total} sub="In range" active={bf.status === ""} onClick={() => patchB({ status: "" })} />
              <StatCard tone="blue" label="Mine" value={bdSummary.mine} sub="I created" active={bf.mine} onClick={() => patchB({ mine: !bf.mine })} />
              <StatCard tone="emerald" label="Approved" value={bdSummary.approved} sub="Won" active={bf.status === "Approved"} onClick={() => patchB({ status: "Approved" })} />
              <StatCard tone="amber" label="Pending" value={bdSummary.pending} sub="Awaiting" active={bf.status === "Pending"} onClick={() => patchB({ status: "Pending" })} />
            </div>

            <LeadList leads={bdFiltered} variant="bd" c={ctx} />
          </div>
        )}

        {/* ── TOTAL LEADS ── */}
        {tab === "leads" && (
          <div className="space-y-3">
            <FilterPanel f={af} set={patchA} onClear={() => setAf(EMPTY)} activeCount={activeCount} industries={industries} creators={creators} statusOptions={REAL_STATUSES} showTabs unreadTotal={totalUnread} />
            <p className="text-[11px] text-stone-500 px-1">Showing {filtered.length} of {inquiries.length} lead{inquiries.length !== 1 ? "s" : ""}</p>
            <LeadList leads={filtered} variant="all" c={ctx} />
          </div>
        )}

        {/* ── OTHER TABS ── */}
        {tab === "fresh-leads" && <FreshLeadsPage me={user} assignees={allUsers} />}
        {tab === "schedule" && <SchedulePage me={user} />}
        {tab === "users" && isAdmin && <UsersPanel currentUserId={user.userId} users={allUsers} reload={loadUsers} />}
        {tab === "user-analysis" && isAdmin && <UserAnalysisPanel onSelectLead={setSelected} />}
        {tab === "lead-analysis" && isAdmin && <LeadAnalysisPanel onUpdateLead={(lead) => { setEditingLead(lead); setSelected(null); }} />}

        {tab === "password-requests" && isAdmin && (
          <div className="space-y-3">
            <h2 className="text-base sm:text-lg font-semibold">Password Reset Requests</h2>
            {passwordRequests.length === 0 ? <p className="text-sm text-black/50">No pending password reset requests.</p> : (
              <ul className={`${cardCls} divide-y divide-stone-100 overflow-hidden`}>
                {passwordRequests.map((u) => (
                  <li key={u._id} className="px-4 py-3 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 hover:bg-stone-50/60">
                    <div className="min-w-0 sm:w-1/4"><p className="font-semibold text-sm truncate">{u.name}</p></div>
                    <p className="text-xs text-black/70 truncate sm:flex-1">{u.email}</p>
                    <p className="text-[11px] text-black/50 sm:w-1/4">{u.requestDate ? new Date(u.requestDate).toLocaleString() : "N/A"}</p>
                    <button onClick={() => resetPassword(u)} className="w-full sm:w-auto px-4 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-xs rounded-lg transition active:scale-95">Reset Password</button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </main>

      {/* ── modals ── */}
      {selected && (
        <ManageLeadModal
          lead={selected} onClose={() => setSelected(null)} onUpdate={(u) => updateLead(selected._id, u)} onPatch={(p) => patchLead(selected._id, p)} onDelete={() => remove(selected._id)}
          developers={developers} isAdmin={isAdmin} currentUser={user.name} canEdit={canEdit(selected)} canDelete={isAdmin}
          onEdit={() => { setEditingLead(selected); setSelected(null); }}
        />
      )}
      {editingLead && (
        <LeadForm
          consultantName={user.name} consultantId={user.userId} leadId={editingLead._id} lockedService={editingLead.serviceCategory}
          initialData={editingLead} onClose={() => setEditingLead(null)}
          onSaved={(u) => { setInquiries((p) => p.map((i) => (i._id === u._id ? u : i))); setEditingLead(null); }}
        />
      )}
      {diaryLead && (
        <DiaryModal
          lead={diaryLead} title={leadTitle(diaryLead)} currentUser={user.name} isAdmin={isAdmin}
          onPatch={(p) => patchLead(diaryLead._id, p)} onClose={() => setDiaryLead(null)}
        />
      )}
      {chatLead && <ChatModal lead={chatLead} currentUser={user.name} currentUserRole={user.role} onClose={() => setChatLead(null)} onSendMessage={sendMessage} />}
      {addOpen && (
        <LeadForm
          consultantName={user.name} consultantId={user.userId} lockedService={addService} onClose={() => setAddOpen(false)}
          onSaved={(lead) => { setInquiries((p) => (p.some((i) => i._id === lead._id) ? p : [lead, ...p])); setAddOpen(false); }}
        />
      )}
    </div>
  );
}
