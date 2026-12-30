"use client";
import { useState, useMemo, useEffect } from "react";
import { createPortal } from "react-dom";
import { InquiryDoc, UserDoc, LeadAttachment, meetingState, MEETING_BADGE } from "@/lib/types";
import CustomSelect from "./CustomSelect";
import IndustrySelect from "./IndustrySelect";
import LeadDiary, { DIARY_ICON, LeadPatch } from "./LeadDiary";
import { diaryItems } from "@/lib/diary";

/* ─────────────── Constants ─────────────── */
const STATUS_OPTIONS = ["Select", "Reached Out", "Interested", "Pending", "Call Back", "Approved", "Not Interested"];

const STATUS_STYLES: Record<string, string> = {
  Approved: "bg-emerald-100 text-emerald-800 border-emerald-200",
  "Not Interested": "bg-rose-100 text-rose-800 border-rose-200",
  Interested: "bg-indigo-100 text-indigo-800 border-indigo-200",
  "Call Back": "bg-amber-100 text-amber-800 border-amber-200",
  Pending: "bg-stone-200 text-stone-800 border-stone-300",
  Select: "bg-blue-100 text-blue-800 border-blue-200",
  "Reached Out": "bg-purple-100 text-purple-800 border-purple-200",
};
const STATUS_FALLBACK = "bg-stone-100 text-stone-700 border-stone-200";

const HIDDEN_LEAD_FIELDS = new Set([
  "_id", "__v", "createdAt", "updatedAt",
  "fullName", "email", "phone", "clientType", "companyName", "designation",
  "consultantName", "preferredContactMethod", "preferredContactTime",
  "status", "assignedTo", "notes", "diary", "decisionMaker", "messages", "auditLogs", "attachments",
  "submissionLocation", "createdBy", "createdById", "consultantId",
  "leadCreatedAt", "source",
  "country", "location", "isInternationalClient", "clientRegion", "socialLinks",
  "industry", "scheduledFollowUp",
]);

const FIELD_LABELS: Record<string, string> = {
  targetAudience: "Target Audience",
  targetAudienceFull: "Target Audience (Full)",
  businessKeywords50: "Business Keywords",
  gscDetails: "Google Search Console Details",
  dynamicUrlRecs: "Dynamic URL Recommendations",
  serpPositioning: "SERP Positioning",
  usp: "Unique Selling Proposition (USP)",
  relevantLink: "Relevant Links",
};

/* SVG path data (24×24 outline icons) */
const P = {
  mail: "M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z",
  phone: "M3 5a2 2 0 012-2h3.28a1 1 0 01.948.684l1.498 4.493a1 1 0 01-.502 1.21l-2.257 1.13a11.042 11.042 0 005.516 5.516l1.13-2.257a1 1 0 011.21-.502l4.493 1.498a1 1 0 01.684.949V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z",
  building: "M19 21V5a2 2 0 00-2-2H7a2 2 0 00-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 011-1h2a1 1 0 011 1v5m-4 0h4",
  info: "M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z",
  doc: "M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z",
  link: "M13.828 10.172a4 4 0 00-5.656 0l-4 4a4 4 0 105.656 5.656l1.102-1.101m-.758-4.899a4 4 0 005.656 0l4-4a4 4 0 00-5.656-5.656l-1.1 1.1",
  clip: "M15.172 7l-6.586 6.586a2 2 0 102.828 2.828l6.414-6.586a4 4 0 00-5.656-5.656l-6.415 6.585a6 6 0 108.486 8.486L20.5 13",
  clock: "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z",
  chevron: "M19 9l-7 7-7-7",
  x: "M6 18L18 6M6 6l12 12",
  edit: "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z",
  print: "M6 9V2h12v7M6 18H4a2 2 0 01-2-2v-5a2 2 0 012-2h16a2 2 0 012 2v5a2 2 0 01-2 2h-2M6 14h12v8H6z",
  download: "M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5 5-5M12 15V3",
  external: "M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14",
  eye: "M15 12a3 3 0 11-6 0 3 3 0 016 0zM2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z",
  pin: "M17.657 16.657L13.414 20.9a2 2 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0zM15 11a3 3 0 11-6 0 3 3 0 016 0z",
};

/* ─────────────── Small shared helpers ─────────────── */
const Icon = ({ d, className = "w-4 h-4" }: { d: string; className?: string }) => (
  <svg className={className} fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
    <path strokeLinecap="round" strokeLinejoin="round" d={d} />
  </svg>
);

function PrintPortal({ children }: { children: React.ReactNode }) {
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? createPortal(children, document.body) : null;
}

function isInternational(lead: InquiryDoc): boolean {
  const l = lead as any;
  if (typeof l.isInternationalClient === "boolean") return l.isInternationalClient;
  const country = l.country?.trim?.();
  return !!country && country !== "Pakistan";
}

function getLeadDisplayTitle(lead: InquiryDoc): string {
  const company = (lead as any).companyName?.trim?.();
  return lead.clientType === "Business" && company ? company : lead.fullName || "Unnamed Lead";
}

const getRegion = (lead: InquiryDoc): string =>
  (lead as any).clientRegion || (isInternational(lead) ? "International" : "Local");

const isPdfFile = (f: LeadAttachment) =>
  f.fileType === "application/pdf" || f.url?.toLowerCase().endsWith(".pdf");
const isImageFile = (f: LeadAttachment) => !!f.fileType?.startsWith("image/");
const attachmentUrl = (f: LeadAttachment) =>
  f.publicId ? `/api/attachments/${encodeURIComponent(f.publicId)}` : f.url || "";

function formatBytes(bytes?: number) {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let i = 0, n = bytes;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

function shortType(mime: string) {
  if (!mime) return "FILE";
  if (mime.includes("pdf")) return "PDF";
  if (mime.includes("word") || mime.includes("doc")) return "DOCX";
  if (mime.includes("sheet") || mime.includes("excel") || mime.includes("xls")) return "XLSX";
  if (mime.startsWith("image/")) return mime.split("/")[1].toUpperCase();
  return "FILE";
}

/* ─────────────── Field formatting ─────────────── */
function getVisibleLeadFields(lead: InquiryDoc): [string, unknown][] {
  return Object.entries(lead as any).filter(([key, v]) => {
    if (HIDDEN_LEAD_FIELDS.has(key) || v === undefined || v === null) return false;
    if (typeof v === "string" && v.trim() === "") return false;
    if (Array.isArray(v) && v.length === 0) return false;
    return true;
  });
}

function formatFieldLabel(key: string): string {
  return (
    FIELD_LABELS[key] ||
    key.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
  );
}

function formatFieldValue(value: unknown): string {
  if (value === undefined || value === null) return "";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  if (value instanceof Date) return value.toLocaleString();
  if (typeof value === "number") return String(value);
  if (Array.isArray(value)) return value.map(formatFieldValue).filter(Boolean).join(", ");
  if (typeof value === "object") {
    return Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined && item !== null && item !== "")
      .map(([k, item]) => `${formatFieldLabel(k)}: ${formatFieldValue(item)}`)
      .join("\n");
  }
  return String(value).trim();
}

function isLongField(key: string, value: unknown): boolean {
  return (
    formatFieldValue(value).length > 90 ||
    /description|notes|audience|goals|features|reference|credential|activities|keywords|suggestion|message|detail|timeline|follow.?up/i.test(key)
  );
}

/* ─────────────── UI primitives ─────────────── */
function Cell({ label, value, bold, block }: { label: string; value?: string; bold?: boolean; block?: boolean }) {
  if (value === undefined || value === null || value === "") return null;
  return (
    <div className={`min-w-0 ${block ? "col-span-full" : ""}`}>
      <p className="text-[10px] font-bold text-stone-400 uppercase tracking-wider mb-1">{label}</p>
      <p
        className={`text-stone-800 text-[13px] break-words ${bold ? "font-semibold" : "font-medium"} ${
          block ? "whitespace-pre-wrap leading-relaxed bg-stone-50 p-3 rounded-lg border border-stone-100" : ""
        }`}
      >
        {value}
      </p>
    </div>
  );
}

function Card({
  title, icon, accent = "text-stone-400", children,
}: { title: string; icon: string; accent?: string; children: React.ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-stone-200/80 shadow-sm p-4 sm:p-5">
      <h3 className={`text-[11px] font-bold uppercase tracking-wider mb-4 flex items-center gap-2 ${accent}`}>
        <span className="w-6 h-6 rounded-md bg-stone-50 border border-stone-100 flex items-center justify-center">
          <Icon d={icon} className="w-3.5 h-3.5" />
        </span>
        {title}
      </h3>
      {children}
    </section>
  );
}

function Label({ children }: { children: React.ReactNode }) {
  return <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider mb-2">{children}</label>;
}

function IconBtn({ title, onClick, href, download, children }: {
  title: string; onClick?: () => void; href?: string; download?: string; children: React.ReactNode;
}) {
  const cls = "p-2 rounded-lg text-stone-500 hover:text-indigo-600 hover:bg-indigo-50 transition-colors";
  return href ? (
    <a href={href} download={download} title={title} aria-label={title} className={cls}>{children}</a>
  ) : (
    <button type="button" onClick={onClick} title={title} aria-label={title} className={cls}>{children}</button>
  );
}

/* ── Social icons (brand paths kept intact) ── */
const BRAND_ICONS: Record<string, { color: string; d: string }> = {
  facebook: { color: "text-blue-600", d: "M22 12c0-5.523-4.477-10-10-10S2 6.477 2 12c0 4.991 3.657 9.128 8.438 9.878v-6.987h-2.54V12h2.54V9.797c0-2.506 1.492-3.89 3.777-3.89 1.094 0 2.238.195 2.238.195v2.46h-1.26c-1.243 0-1.63.771-1.63 1.562V12h2.773l-.443 2.89h-2.33v6.988C18.343 21.128 22 16.991 22 12z" },
  linkedin: { color: "text-blue-700", d: "M19 0h-14c-2.761 0-5 2.239-5 5v14c0 2.761 2.239 5 5 5h14c2.762 0 5-2.239 5-5v-14c0-2.761-2.238-5-5-5zm-11 19h-3v-11h3v11zm-1.5-12.268c-.966 0-1.75-.79-1.75-1.764s.784-1.764 1.75-1.764 1.75.79 1.75 1.764-.783 1.764-1.75 1.764zm13.5 12.268h-3v-5.604c0-3.368-4-3.113-4 0v5.604h-3v-11h3v1.765c1.396-2.586 7-2.777 7 2.476v6.759z" },
  twitter: { color: "text-stone-800", d: "M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" },
  youtube: { color: "text-red-600", d: "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z" },
  tiktok: { color: "text-stone-900", d: "M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64 2.93 2.93 0 0 1 .88.13V9.4a6.84 6.84 0 0 0-1-.05A6.33 6.33 0 0 0 5 20.1a6.34 6.34 0 0 0 10.86-4.43v-7a8.16 8.16 0 0 0 4.77 1.52v-3.4a4.85 4.85 0 0 1-1-.1z" },
  whatsapp: { color: "text-emerald-600", d: "M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 0 1-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 0 1-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 0 1 2.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0 0 12.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 0 0 5.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 0 0-3.48-8.413Z" },
  telegram: { color: "text-sky-500", d: "M11.944 0A12 12 0 0 0 0 12a12 12 0 0 0 12 12 12 12 0 0 0 12-12A12 12 0 0 0 12 0a12 12 0 0 0-.056 0zm4.962 7.224c.1-.002.321.023.465.14a.506.506 0 0 1 .171.325c.016.093.036.306.02.472-.18 1.898-.962 6.502-1.36 8.627-.168.9-.499 1.201-.82 1.23-.696.065-1.225-.46-1.9-.902-1.056-.693-1.653-1.124-2.678-1.8-1.185-.78-.417-1.21.258-1.91.177-.184 3.247-2.977 3.307-3.23.007-.032.014-.15-.056-.212s-.174-.041-.249-.024c-.106.024-1.793 1.14-5.061 3.345-.48.33-.913.49-1.302.48-.428-.008-1.252-.241-1.865-.44-.752-.245-1.349-.374-1.297-.789.027-.216.325-.437.893-.663 3.498-1.524 5.83-2.529 6.998-3.014 3.332-1.386 4.025-1.627 4.476-1.635z" },
};

function SocialIcon({ name }: { name?: string }) {
  const n = (name || "").toLowerCase();
  if (n.includes("instagram"))
    return (
      <svg className="w-4 h-4 text-pink-600" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
        <rect x="2" y="2" width="20" height="20" rx="5" ry="5" />
        <path d="M16 11.37A4 4 0 1112.63 8 4 4 0 0116 11.37zm1.5-4.87h.01" />
      </svg>
    );
  const key = n === "x" ? "twitter" : Object.keys(BRAND_ICONS).find((k) => n.includes(k));
  if (key) {
    const { color, d } = BRAND_ICONS[key];
    return <svg className={`w-4 h-4 ${color}`} fill="currentColor" viewBox="0 0 24 24"><path d={d} /></svg>;
  }
  return (
    <svg className="w-4 h-4 text-stone-500" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24">
      <circle cx="12" cy="12" r="10" />
      <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
      <path d="M2 12h20" />
    </svg>
  );
}

function FileTypeIcon({ type, size = "sm" }: { type?: string; size?: "sm" | "lg" }) {
  const t = (type || "").toLowerCase();
  const color = t.includes("pdf") ? "text-rose-500"
    : t.includes("word") || t.includes("doc") ? "text-blue-500"
    : t.includes("sheet") || t.includes("excel") || t.includes("xls") ? "text-emerald-500"
    : "text-stone-400";
  return <Icon d={P.doc} className={`${size === "lg" ? "w-16 h-16" : "w-5 h-5"} ${color}`} />;
}

/* ─────────────── Attachments ─────────────── */
function AttachmentCard({ file }: { file: LeadAttachment }) {
  const [previewOpen, setPreviewOpen] = useState(false);
  const canPreview = isImageFile(file) || isPdfFile(file);
  const viewUrl = attachmentUrl(file);

  return (
    <>
      <div className="flex items-center gap-3 p-3 rounded-xl border border-stone-200 bg-stone-50/60 hover:bg-white hover:border-indigo-200 hover:shadow-sm transition-all">
        <div className="w-11 h-11 rounded-lg bg-white border border-stone-200 flex items-center justify-center shrink-0 overflow-hidden">
          {isImageFile(file) && file.url ? (
            <img src={file.url} alt={file.fileName} className="w-full h-full object-cover" />
          ) : (
            <FileTypeIcon type={file.fileType} />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-stone-800 truncate" title={file.fileName}>{file.fileName || "Attachment"}</p>
          <p className="text-[11px] text-stone-500">
            {formatBytes(file.fileSize)}
            {file.fileType ? `${file.fileSize ? " · " : ""}${shortType(file.fileType)}` : ""}
          </p>
        </div>
        <div className="flex items-center shrink-0">
          {canPreview && (
            <IconBtn title="Preview" onClick={() => setPreviewOpen(true)}><Icon d={P.eye} /></IconBtn>
          )}
          <IconBtn title="Download" href={viewUrl} download={file.fileName}><Icon d={P.download} /></IconBtn>
        </div>
      </div>
      {previewOpen && <AttachmentPreviewModal file={file} viewUrl={viewUrl} onClose={() => setPreviewOpen(false)} />}
    </>
  );
}

function AttachmentPreviewModal({ file, viewUrl, onClose }: { file: LeadAttachment; viewUrl: string; onClose: () => void }) {
  const isImage = isImageFile(file);
  const isPdf = isPdfFile(file);
  const stop = (e: React.MouseEvent) => e.stopPropagation();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="screen-only fixed inset-0 z-60 bg-stone-950/80 backdrop-blur-sm flex flex-col" onClick={onClose}>
      <div className="flex items-center justify-between gap-3 px-4 py-3 bg-stone-900 text-white shrink-0" onClick={stop}>
        <div className="min-w-0">
          <p className="text-sm font-semibold truncate">{file.fileName}</p>
          <p className="text-[11px] text-stone-400">{formatBytes(file.fileSize)}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <a href={viewUrl} download={file.fileName} className="px-3 py-1.5 text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors">
            Download
          </a>
          <button onClick={onClose} className="p-2 rounded-full hover:bg-white/15 transition-colors" aria-label="Close preview">
            <Icon d={P.x} className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="flex-1 min-h-0 overflow-auto p-2 sm:p-4 flex items-center justify-center" onClick={stop}>
        {isImage && <img src={file.url} alt={file.fileName} className="max-w-full max-h-full object-contain rounded-lg shadow-2xl" />}
        {isPdf && <iframe src={`${viewUrl}#toolbar=1&navpanes=0`} title={file.fileName} className="w-full h-full bg-white rounded-lg shadow-2xl" />}
        {!isImage && !isPdf && (
          <div className="text-center text-white max-w-md flex flex-col items-center">
            <FileTypeIcon type={file.fileType} size="lg" />
            <p className="mt-4 text-lg font-semibold">Preview not available</p>
            <p className="mt-1 text-sm text-stone-300">This file type can't be previewed in the browser. Open or download it instead.</p>
            <a href={viewUrl} target="_blank" rel="noopener noreferrer" className="inline-block mt-4 px-4 py-2 bg-indigo-600 hover:bg-indigo-500 rounded-lg text-sm font-semibold">
              Open in new tab
            </a>
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}

/* ─────────────── Print sections ─────────────── */
type Row = { label: string; value: string };
const toRows = (pairs: [string, unknown][]): Row[] =>
  pairs.map(([label, v]) => ({ label, value: formatFieldValue(v) })).filter((r) => r.value !== "");

function buildPrintSections(lead: InquiryDoc): { title: string; rows: Row[] }[] {
  const l = lead as any;
  const sections: { title: string; rows: Row[] }[] = [];

  const clientPairs: [string, unknown][] = [
    ["Full Name", lead.fullName],
    ["Client Type", lead.clientType],
    ["Email Address", lead.email],
    ["Phone Number", lead.phone],
    ["Company / Organization", lead.companyName],
    ["Industry", l.industry],
    ["Designation / Role", lead.designation],
    ["Consultant Name", lead.consultantName],
    ["Preferred Contact Method", lead.preferredContactMethod],
    ["Preferred Contact Time", lead.preferredContactTime],
    ["Country", l.country],
    ["Location", l.location],
    ["Client Region", getRegion(lead)],
  ];
  if (lead.socialLinks?.length) {
    clientPairs.push(["Social Links", lead.socialLinks.map((s: any) => `${s.name || "Link"}: ${s.url || "—"}`).join("\n")]);
  }
  const client = toRows(clientPairs);
  if (client.length) sections.push({ title: "1. Client & Contact Information", rows: client });

  const submitted = toRows(getVisibleLeadFields(lead).map(([k, v]) => [formatFieldLabel(k), v]));
  if (submitted.length) sections.push({ title: "2. All Submitted Information", rows: submitted });

  const ops = toRows([
    ["Lead Status", lead.status],
    ["Assigned To", lead.assignedTo],
    ["Lead Source", l.source],
    ["Created By", l.createdBy],
    ["Lead Created", lead.leadCreatedAt || lead.createdAt],
  ]);
  if (ops.length) sections.push({ title: "3. Lead Management Information", rows: ops });

  return sections;
}

/* ─────────────── Print sheet ─────────────── */
const PRINT_CSS = `
#print-area{display:none}
@media print{
@page{size:A4 portrait;margin:14mm 14mm 16mm 14mm}
html,body{background:#fff!important;color:#111827!important;font-family:-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif!important;-webkit-print-color-adjust:exact!important;print-color-adjust:exact!important;height:auto!important;overflow:visible!important}
body>*:not(#print-area){display:none!important}
#print-area{display:block!important;width:100%!important}
.pf-container{width:100%;max-width:100%}
.pf-header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #18181b;padding-bottom:12px;margin-bottom:16px}
.pf-doc-label{font-size:9px;font-weight:700;text-transform:uppercase;letter-spacing:.12em;color:#52525b;margin-bottom:3px}
.pf-title{font-size:20px;font-weight:800;color:#09090b;margin:0;letter-spacing:-.02em}
.pf-subtitle{font-size:11px;color:#52525b;margin-top:3px}
.pf-meta-box{border:1px solid #d4d4d8;background:#fafafa;padding:8px 12px;border-radius:4px;font-size:10.5px;line-height:1.5;min-width:195px}
.pf-meta-row{display:flex;justify-content:space-between;gap:12px}
.pf-meta-key{color:#71717a;font-weight:600}
.pf-meta-val{color:#18181b;font-weight:700}
.pf-section{margin-bottom:14px;break-inside:avoid}
.pf-section-header{background:#18181b;color:#fff;font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;padding:5px 10px;border-radius:3px 3px 0 0}
.pf-table{width:100%;border-collapse:collapse;table-layout:fixed}
.pf-table tr{break-inside:avoid}
.pf-table th,.pf-table td{border:1px solid #d4d4d8;padding:6px 10px;font-size:11px;vertical-align:top;text-align:left;word-wrap:break-word}
.pf-table th{width:28%;background:#f4f4f5;color:#3f3f46;font-weight:600}
.pf-table td{width:72%;color:#18181b;white-space:pre-wrap}
.pf-notes-box{border:1px solid #d4d4d8;border-top:none;padding:10px;font-size:11px;line-height:1.5;white-space:pre-wrap;background:#fff;min-height:44px}
.pf-attach-image-box{border:1px solid #d4d4d8;padding:8px;text-align:center;background:#fff;break-inside:avoid}
.pf-attach-image{max-width:100%;max-height:380px;object-fit:contain}
.pf-signatures{display:flex;justify-content:space-between;gap:32px;margin-top:28px;break-inside:avoid}
.pf-sign-block{flex:1}
.pf-sign-line{border-bottom:1px solid #18181b;height:28px;margin-bottom:5px}
.pf-sign-caption{display:flex;justify-content:space-between;font-size:9.5px;color:#52525b;font-weight:600;text-transform:uppercase;letter-spacing:.05em}
}`;

function PrintSheet({ lead, attachments, creatorName, currentUser }: {
  lead: InquiryDoc; attachments: LeadAttachment[]; creatorName: string; currentUser: string;
}) {
  const l = lead as any;
  const sections = buildPrintSections(lead);
  const notes = diaryItems(lead).reverse(); // oldest first on paper
  const images = attachments.filter(isImageFile);
  const others = attachments.filter((f) => !isImageFile(f));

  const meta: [string, string][] = [
    ["Lead ID", l._id ? String(l._id).slice(-8).toUpperCase() : "N/A"],
    ["Status", lead.status],
    ["Category", lead.serviceCategory || "—"],
    ["Industry", l.industry || "—"],
    ["Region", getRegion(lead)],
    ["Assigned To", lead.assignedTo || "Unassigned"],
    ["Lead Created", new Date(lead.leadCreatedAt || lead.createdAt).toLocaleString()],
    ["Created Date", new Date(lead.createdAt).toLocaleDateString()],
  ];

  return (
    <>
      <style>{PRINT_CSS}</style>
      <div id="print-area">
        <div className="pf-container">
          <div className="pf-header">
            <div>
              <div className="pf-doc-label">Official Client Record</div>
              <h1 className="pf-title">Client Lead Intake Form</h1>
              <div className="pf-subtitle">Printed by {currentUser || creatorName} &bull; {new Date().toLocaleString()}</div>
            </div>
            <div className="pf-meta-box">
              {meta.map(([k, v]) => (
                <div key={k} className="pf-meta-row">
                  <span className="pf-meta-key">{k}:</span>
                  <span className="pf-meta-val">{v}</span>
                </div>
              ))}
            </div>
          </div>

          {sections.map((s, i) => (
            <div key={i} className="pf-section">
              <div className="pf-section-header">{s.title}</div>
              <table className="pf-table">
                <tbody>
                  {s.rows.map((r, j) => (
                    <tr key={j}><th>{r.label}</th><td>{r.value}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}

          {others.length > 0 && (
            <div className="pf-section">
              <div className="pf-section-header">Attached Documents ({others.length})</div>
              <table className="pf-table">
                <thead>
                  <tr>
                    <th>File Name</th>
                    <th style={{ width: "15%" }}>Type</th>
                    <th style={{ width: "15%" }}>Size</th>
                    <th style={{ width: "15%" }}>Ref</th>
                  </tr>
                </thead>
                <tbody>
                  {others.map((f, i) => (
                    <tr key={i}>
                      <td>{f.fileName || "—"}</td>
                      <td>{shortType(f.fileType || "")}</td>
                      <td>{formatBytes(f.fileSize) || "—"}</td>
                      <td style={{ fontSize: 9, wordBreak: "break-all" }}>{f.publicId ? f.publicId.slice(-8) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {images.map((f, i) => (
            <div key={i} className="pf-section">
              <div className="pf-section-header">Image {i + 1}: {f.fileName}</div>
              <div className="pf-attach-image-box">
                <img src={f.url} alt={f.fileName} className="pf-attach-image" crossOrigin="anonymous" />
              </div>
            </div>
          ))}

          <div className="pf-section">
            <div className="pf-section-header">Internal Consultation Notes</div>
            <div className="pf-notes-box">
              {lead.decisionMaker && <div><strong>Decision maker:</strong> {lead.decisionMaker}</div>}
              {notes.map((n) => (
                <div key={n.key} style={{ marginBottom: 6 }}>
                  <strong>{[n.at && new Date(n.at).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }), n.author].filter(Boolean).join(" · ")}</strong>
                  {n.maker && <div style={{ textDecoration: "underline" }}>{n.maker}</div>}
                  <div>{n.text}</div>
                </div>
              ))}
              {!notes.length && "No internal notes recorded."}
            </div>
          </div>

          <div className="pf-signatures">
            {[`Prepared By (${creatorName})`, "Approved / Reviewed By"].map((cap) => (
              <div key={cap} className="pf-sign-block">
                <div className="pf-sign-line" />
                <div className="pf-sign-caption"><span>{cap}</span><span>Date</span></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

/* ─────────────── Main modal ─────────────── */
export default function ManageLeadModal({
  lead, onClose, onUpdate, onPatch, onDelete, developers, isAdmin, currentUser, canEdit, canDelete, onEdit,
}: {
  lead: InquiryDoc;
  onClose: () => void;
  onUpdate: (updates: any) => void;
  /** The diary saves itself; this puts the saved fields into the parent's copy of the lead */
  onPatch: (patch: LeadPatch) => void;
  onDelete: () => void;
  developers: UserDoc[];
  isAdmin: boolean;
  currentUser: string;
  canEdit: boolean;
  canDelete: boolean;
  onEdit: () => void;
}) {
  const l = lead as any;
  const [timelineOpen, setTimelineOpen] = useState(false);
  const [industry, setIndustry] = useState<string>(l.industry || "");
  const [savingIndustry, setSavingIndustry] = useState(false);
  const [industryErr, setIndustryErr] = useState("");

  // keep local mirrors in sync when the parent refreshes (e.g. via SSE)
  useEffect(() => setIndustry(l.industry || ""), [l.industry]);

  // Server returns 409-style `needsConfirmation` when a similar industry exists; retry with force.
  const saveIndustry = async (value: string) => {
    const trimmed = value.trim();
    if (trimmed === (l.industry || "").trim()) return;

    setSavingIndustry(true);
    setIndustryErr("");
    try {
      const send = (force: boolean) =>
        fetch("/api/admin/inquiries", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            id: lead._id,
            updates: force ? { industry: trimmed, forceIndustry: true } : { industry: trimmed },
          }),
        }).then((r) => r.json());

      let json = await send(false);
      if (!json.success && json.needsConfirmation) {
        if (confirm(json.error)) json = await send(true);
        else { setIndustry(l.industry || ""); return; }
      }
      if (!json.success) throw new Error(json.error || "Failed to save industry");
      onUpdate({ industry: trimmed });
    } catch (e: any) {
      setIndustryErr(e.message);
      setIndustry(l.industry || "");
    } finally {
      setSavingIndustry(false);
    }
  };

  const logs = useMemo(() => (lead.auditLogs ? [...lead.auditLogs].reverse() : []), [lead.auditLogs]);
  const attachments: LeadAttachment[] = useMemo(() => (lead.attachments as LeadAttachment[]) || [], [lead.attachments]);
  const visibleFields = useMemo(() => getVisibleLeadFields(lead), [lead]);

  const creatorName =
    l.createdBy || lead.auditLogs?.find((x) => x.action === "Created")?.performedBy || lead.consultantName || "Unknown";

  const intl = isInternational(lead);
  const displayTitle = getLeadDisplayTitle(lead);
  const showContact = lead.clientType === "Business" && displayTitle !== lead.fullName;

  const contactChips: [string, string | undefined][] = [
    [P.mail, lead.email],
    [P.phone, lead.phone],
    [P.building, lead.clientType],
  ];

  const generalInfo: [string, string | undefined, boolean?][] = [
    ["Consultant", lead.consultantName],
    ["Company", lead.companyName],
    ["Designation", lead.designation],
    ["Requirement", lead.requirementType],
    ["Service", lead.serviceCategory, true],
    ["Industry", l.industry, true],
    ["Contact Via", lead.preferredContactMethod],
    ["Best Time", lead.preferredContactTime],
    ["Lead Created", lead.leadCreatedAt ? new Date(lead.leadCreatedAt).toLocaleString() : undefined],
    ["Country", l.country],
    ["Location", l.location],
    ["Region", getRegion(lead), true],
  ];

  return (
    <>
      {/* ─────────── SCREEN-ONLY MODAL ─────────── */}
      <div
        className="screen-only fixed inset-0 bg-stone-900/60 backdrop-blur-sm flex items-end sm:items-center justify-center sm:p-6 z-50"
        onClick={onClose}
      >
        <div
          className="bg-[#fafaf9] w-full max-w-6xl h-[96vh] sm:h-auto sm:max-h-[92vh] flex flex-col shadow-2xl rounded-t-2xl sm:rounded-2xl border border-stone-200 overflow-hidden animate-in fade-in zoom-in-95 duration-200"
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label={`Manage lead: ${displayTitle}`}
        >
          {/* HEADER */}
          <header className="relative bg-linear-to-r from-stone-900 via-stone-800 to-stone-900 px-4 sm:px-6 py-4 sm:py-5 shrink-0 overflow-hidden">
            <div className="pointer-events-none absolute -top-24 -right-16 w-72 h-72 rounded-full bg-indigo-500/20 blur-3xl" />
            <div className="relative flex flex-col-reverse gap-4 md:flex-row md:justify-between md:items-start">
              <div className="flex items-start gap-4 sm:gap-5 min-w-0">
                <div className="w-12 h-12 sm:w-14 sm:h-14 shrink-0 rounded-2xl bg-linear-to-br from-indigo-400/40 to-white/10 border border-white/25 flex items-center justify-center text-xl sm:text-2xl font-bold text-white shadow-inner">
                  {displayTitle.charAt(0).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2 sm:gap-3 mb-1 flex-wrap">
                    <h1 className="text-xl sm:text-2xl font-bold text-white tracking-tight flex items-center gap-2 min-w-0">
                      <span className="truncate">{displayTitle}</span>
                      {intl && (
                        <span className="shrink-0 px-2 py-0.5 rounded-full text-[9px] font-bold uppercase tracking-wider bg-amber-400/20 text-amber-200 border border-amber-300/40">
                          Intl
                        </span>
                      )}
                    </h1>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] font-bold uppercase tracking-wider border shadow-sm ${STATUS_STYLES[lead.status] || STATUS_FALLBACK}`}>
                      {lead.status}
                    </span>
                  </div>

                  {showContact && (
                    <div className="text-sm text-stone-300 font-medium mb-1 truncate">
                      Contact: <span className="text-white">{lead.fullName}</span>
                    </div>
                  )}

                  <div className="flex items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-stone-300 font-medium flex-wrap">
                    {contactChips.map(([d, v]) =>
                      v ? (
                        <span key={d} className="flex items-center gap-1.5 min-w-0">
                          <Icon d={d} className="w-4 h-4 opacity-70 shrink-0" />
                          <span className="truncate max-w-[200px] sm:max-w-none">{v}</span>
                        </span>
                      ) : null
                    )}
                  </div>
                  <div className="mt-2 text-xs text-stone-400">
                    Created by <span className="font-semibold text-stone-200">{creatorName}</span> on{" "}
                    {new Date(lead.createdAt).toLocaleDateString()}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2 self-end md:self-start shrink-0">
                {canEdit && (
                  <button
                    onClick={onEdit}
                    title="Edit all fields"
                    className="text-white bg-indigo-600 hover:bg-indigo-500 px-3 py-2 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-lg shadow-indigo-900/30"
                  >
                    <Icon d={P.edit} />
                    <span className="hidden sm:inline">Edit Lead</span>
                  </button>
                )}
                <button
                  onClick={() => window.print()}
                  title="Print professional lead form"
                  className="text-white/90 hover:text-white bg-white/10 hover:bg-white/20 px-3 py-2 rounded-lg backdrop-blur-md transition-all text-xs font-semibold flex items-center gap-1.5 border border-white/15"
                >
                  <Icon d={P.print} />
                  <span className="hidden sm:inline">Print Form</span>
                </button>
                <button
                  onClick={onClose}
                  aria-label="Close"
                  className="text-white/60 hover:text-white bg-white/5 hover:bg-white/20 p-2 rounded-full backdrop-blur-md transition-all"
                >
                  <Icon d={P.x} className="w-5 h-5" />
                </button>
              </div>
            </div>
          </header>

          {/* BODY */}
          <div className="flex-1 min-h-0 overflow-y-auto">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-6 p-3 sm:p-6">
              {/* RIGHT controls render first on mobile so status/notes are reachable; LEFT first on desktop */}
              <div className="lg:col-span-8 space-y-4 sm:space-y-6 min-w-0 order-2 lg:order-1">
                {lead.scheduledFollowUp?.date && (
                  <Card title="Meeting" icon={P.clock} accent="text-indigo-500">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-sm font-semibold text-stone-800">
                        {new Date(lead.scheduledFollowUp.date).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}
                      </p>
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider border ${MEETING_BADGE[meetingState(lead)].cls}`}>
                        {MEETING_BADGE[meetingState(lead)].label}
                      </span>
                    </div>
                    {lead.scheduledFollowUp.note && <p className="mt-2 text-sm text-stone-600 break-words">{lead.scheduledFollowUp.note}</p>}
                    {canEdit && (
                      <div className="mt-3 flex flex-wrap gap-2 border-t border-stone-100 pt-3">
                        {([
                          ["completed", "Mark done", "border-emerald-200 text-emerald-700 hover:bg-emerald-50"],
                          ["cancelled", "Cancel meeting", "border-rose-200 text-rose-700 hover:bg-rose-50"],
                          ["pending", "Reopen", "border-stone-200 text-stone-700 hover:bg-stone-50"],
                        ] as const)
                          // offer only the outcomes it isn't already in
                          .filter(([value]) => value !== (lead.scheduledFollowUp?.status || "pending"))
                          .map(([value, label, cls]) => (
                            <button
                              key={value}
                              type="button"
                              onClick={() => { if (window.confirm(`${label}?`)) onUpdate({ followUpStatus: value } as any); }}
                              className={`rounded-lg border bg-white px-3 py-1.5 text-xs font-semibold ${cls}`}
                            >
                              {label}
                            </button>
                          ))}
                        <button type="button" onClick={onEdit} className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-50">
                          Reschedule or edit
                        </button>
                      </div>
                    )}
                  </Card>
                )}

                <Card title="General Information" icon={P.info}>
                  <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-x-4 gap-y-5 sm:gap-6">
                    {generalInfo.map(([label, value, bold]) => (
                      <Cell key={label} label={label} value={value} bold={bold} />
                    ))}
                  </div>
                </Card>

                <Card title="All Submitted Information" icon={P.doc} accent="text-indigo-500">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-5">
                    {visibleFields.map(([key, value]) => (
                      <Cell key={key} label={formatFieldLabel(key)} value={formatFieldValue(value)} block={isLongField(key, value)} />
                    ))}
                    {visibleFields.length === 0 && (
                      <p className="text-sm text-stone-400 col-span-full">No additional information was submitted.</p>
                    )}
                  </div>
                </Card>

                {!!lead.socialLinks?.length && (
                  <Card title="Social Links" icon={P.link} accent="text-indigo-500">
                    <div className="flex flex-wrap gap-2">
                      {lead.socialLinks.map((s, i) => {
                        const url = s.url ? (s.url.startsWith("http") ? s.url : `https://${s.url}`) : "#";
                        return (
                          <a
                            key={i}
                            href={url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={s.url}
                            className="group inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-stone-200 bg-stone-50 hover:bg-white hover:border-indigo-300 hover:shadow-sm transition-all max-w-full"
                          >
                            <SocialIcon name={s.name} />
                            <span className="text-xs font-semibold text-stone-700 group-hover:text-indigo-700 truncate">{s.name || "Link"}</span>
                            <Icon d={P.external} className="w-3 h-3 text-stone-400 group-hover:text-indigo-500 opacity-60 shrink-0" />
                          </a>
                        );
                      })}
                    </div>
                  </Card>
                )}

                {attachments.length > 0 && (
                  <Card title={`Attachments (${attachments.length})`} icon={P.clip}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {attachments.map((f, i) => <AttachmentCard key={f.publicId || i} file={f} />)}
                    </div>
                  </Card>
                )}

                {/* Activity */}
                <section className="bg-white rounded-2xl border border-stone-200/80 shadow-sm overflow-hidden">
                  <button
                    onClick={() => setTimelineOpen((o) => !o)}
                    aria-expanded={timelineOpen}
                    className="w-full flex items-center justify-between px-4 sm:px-5 py-4 hover:bg-stone-50 transition-colors"
                  >
                    <h3 className="text-[11px] font-bold text-stone-400 uppercase tracking-wider flex items-center gap-2">
                      <span className="w-6 h-6 rounded-md bg-stone-50 border border-stone-100 flex items-center justify-center">
                        <Icon d={P.clock} className="w-3.5 h-3.5" />
                      </span>
                      Activity History ({logs.length})
                    </h3>
                    <Icon d={P.chevron} className={`w-4 h-4 text-stone-400 transition-transform ${timelineOpen ? "rotate-180" : ""}`} />
                  </button>
                  {timelineOpen && (
                    <div className="border-t border-stone-200 bg-stone-50/50 max-h-72 overflow-y-auto">
                      {logs.length === 0 && <p className="p-4 text-sm text-stone-400">No activity recorded yet.</p>}
                      {logs.map((log, i) => {
                        const isNote = log.action.startsWith("Note");
                        return (
                          <div key={i} className="flex gap-3 sm:gap-4 p-3 sm:p-4 border-b border-stone-100 last:border-0 hover:bg-white transition-colors">
                            <div className={`w-8 h-8 rounded-full flex items-center justify-center shrink-0 border shadow-sm ${isNote ? "bg-emerald-50 border-emerald-200" : "bg-indigo-50 border-indigo-200"}`}>
                              {isNote ? "📝" : "⚙️"}
                            </div>
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center justify-between gap-2 mb-1 flex-wrap">
                                <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-full ${isNote ? "bg-emerald-100 text-emerald-800" : "bg-indigo-100 text-indigo-800"}`}>
                                  {log.action}
                                </span>
                                <span className="text-[10px] font-medium text-stone-400">{new Date(log.timestamp).toLocaleString()}</span>
                              </div>
                              <div className="text-sm text-stone-700 space-y-1">
                                {(log.details || "").split(" · ").map((part, j) => (
                                  <div key={j} className="flex items-start gap-2">
                                    <span className="text-stone-400 mt-0.5">•</span>
                                    <span className="break-words min-w-0">{part}</span>
                                  </div>
                                ))}
                              </div>
                              <p className="text-[10px] text-stone-400 mt-1">by {log.performedBy}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>
              </div>

              {/* CONTROLS */}
              <aside className="lg:col-span-4 order-1 lg:order-2 min-w-0">
                <div className="bg-white rounded-2xl border border-stone-200/80 shadow-sm p-4 sm:p-5 lg:sticky lg:top-0 space-y-5">
                  <div>
                    <Label>Lead Status</Label>
                    <CustomSelect
                      options={STATUS_OPTIONS.map((s) => ({ value: s, label: s }))}
                      value={lead.status}
                      onChange={(v) => onUpdate({ status: v })}
                    />
                  </div>

                  {isAdmin && (
                    <div>
                      <Label>Assigned To</Label>
                      <CustomSelect
                        options={[{ value: "", label: "Unassigned" }, ...developers.map((u) => ({ value: u.name, label: u.name }))]}
                        value={lead.assignedTo || ""}
                        onChange={(v) => onUpdate({ assignedTo: v })}
                      />
                      {lead.status !== "Select" && (
                        <p className="mt-1.5 text-[10px] text-stone-500">Reassigning keeps the status. It shows in their Fresh Leads until they update it.</p>
                      )}
                    </div>
                  )}

                  <div className="pt-4 border-t border-stone-100">
                    <div className="flex items-center justify-between mb-2">
                      <label className="block text-[10px] font-bold text-stone-500 uppercase tracking-wider">Industry</label>
                      {savingIndustry && <span className="w-3 h-3 border-2 border-indigo-300 border-t-indigo-600 rounded-full animate-spin" />}
                    </div>
                    <IndustrySelect
                      value={industry}
                      disabled={savingIndustry || !canEdit}
                      onChange={(v) => { setIndustry(v); saveIndustry(v); }}
                    />
                    {industryErr && <p className="mt-1 text-[11px] text-rose-600 font-medium">{industryErr}</p>}
                  </div>

                  <div className="pt-4 border-t border-stone-100">
                    <h3 className="mb-2 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-stone-500">
                      <Icon d={DIARY_ICON} className="w-4 h-4 text-amber-600" /> Notes diary
                    </h3>
                    <div className="slim-scroll max-h-[70vh] overflow-y-auto">
                      <LeadDiary key={lead._id} lead={lead} currentUser={currentUser} isAdmin={isAdmin} onPatch={onPatch} />
                    </div>
                  </div>
                </div>
              </aside>
            </div>
          </div>

          {/* FOOTER */}
          <footer className="px-4 sm:px-6 py-3 sm:py-4 border-t border-stone-200 bg-white flex items-center justify-between gap-3 shrink-0">
            {canDelete ? (
              <button onClick={onDelete} className="px-4 py-2 text-xs font-bold text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg transition-colors">
                Delete Lead
              </button>
            ) : (
              <span />
            )}
            <button onClick={onClose} className="px-6 py-2 text-xs font-bold text-stone-700 bg-stone-100 hover:bg-stone-200 rounded-lg transition-colors">
              Close Window
            </button>
          </footer>
        </div>
      </div>

      {/* ─────────── PRINT-ONLY PAPER FORM (portaled to body) ─────────── */}
      <PrintPortal>
        <PrintSheet lead={lead} attachments={attachments} creatorName={creatorName} currentUser={currentUser} />
      </PrintPortal>
    </>
  );
}