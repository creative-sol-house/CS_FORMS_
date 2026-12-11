"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { InquiryDoc, isOpenFollowUp } from "@/lib/types";

/* ───────────────────────── helpers ───────────────────────── */

type Tone = "overdue" | "soon" | "today" | "later";

const TONES: Record<Tone, { bar: string; pill: string; dot: string; ring: string; avatar: string }> = {
  overdue: {
    bar: "bg-rose-500",
    pill: "bg-rose-50 text-rose-700 border-rose-200",
    dot: "bg-rose-500",
    ring: "hover:border-rose-200",
    avatar: "bg-rose-100 text-rose-700",
  },
  soon: {
    bar: "bg-amber-500",
    pill: "bg-amber-50 text-amber-800 border-amber-200",
    dot: "bg-amber-500",
    ring: "hover:border-amber-200",
    avatar: "bg-amber-100 text-amber-800",
  },
  today: {
    bar: "bg-indigo-500",
    pill: "bg-indigo-50 text-indigo-700 border-indigo-200",
    dot: "bg-indigo-500",
    ring: "hover:border-indigo-200",
    avatar: "bg-indigo-100 text-indigo-700",
  },
  later: {
    bar: "bg-stone-400",
    pill: "bg-stone-100 text-stone-700 border-stone-200",
    dot: "bg-stone-400",
    ring: "hover:border-stone-300",
    avatar: "bg-stone-100 text-stone-700",
  },
};

/** Combine the stored date (YYYY-MM-DD or ISO) with HH:mm in the viewer's local time. */
function buildDate(date: string, time?: string): Date {
  const day = String(date).slice(0, 10);
  const d = new Date(`${day}T${/^\d{2}:\d{2}$/.test(time || "") ? time : "00:00"}`);
  return isNaN(d.getTime()) ? new Date(date) : d;
}

function timeLeft(target: Date, now: number): string {
  const diff = target.getTime() - now;
  if (diff <= 0) return "Now";
  const totalMin = Math.floor(diff / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days >= 1) return `In ${days} day${days > 1 ? "s" : ""}`;
  if (hours > 0) return `In ${hours}h ${mins}m`;
  return `In ${Math.max(mins, 1)}m`;
}

function overdueBy(target: Date, now: number): string {
  const totalMin = Math.floor((now - target.getTime()) / 60000);
  if (totalMin < 1) return "Just now";
  if (totalMin < 60) return `${totalMin}m overdue`;
  if (totalMin < 1440) return `${Math.floor(totalMin / 60)}h overdue`;
  const d = Math.floor(totalMin / 1440);
  return `${d} day${d > 1 ? "s" : ""} overdue`;
}

function dayLabel(target: Date, now: number): string {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diffDays = Math.round((startOf(target) - startOf(new Date(now))) / 86400000);
  if (diffDays === 0) return "Today";
  if (diffDays === 1) return "Tomorrow";
  if (diffDays === -1) return "Yesterday";
  return target.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
}

const time12 = (d: Date) =>
  d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit", hour12: true });

const initials = (name: string) =>
  name
    .split(/[\s@.]+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join("") || "L";

/* ───────────────────────── widget ───────────────────────── */

export default function UpNextWidget({
  lead,
  onMarkDone,
  onCancelMeeting,
  onPopupChange,
  onOpen,
}: {
  lead: InquiryDoc;
  onMarkDone: (leadId: string) => Promise<void>;
  onCancelMeeting: (leadId: string) => Promise<void>;
  onPopupChange: (open: boolean) => void;
  onOpen: () => void;
}) {
  const [now, setNow] = useState(() => Date.now());
  const [confirming, setConfirming] = useState<"done" | "cancel" | null>(null);
  const openPopup = (kind: "done" | "cancel") => {
    setConfirming(kind);
    onPopupChange(true);
  };
  const closePopup = () => {
    setConfirming(null);
    onPopupChange(false);
  };

  // Live countdown — refresh every 30s
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);

  const s = lead.scheduledFollowUp;
  // Hide the card once it's completed or cancelled, but keep it mounted while the
  // popup is still showing its success screen (otherwise the popup vanishes instantly).
  if (!s?.date || (!isOpenFollowUp(s) && !confirming)) return null;

  const when = buildDate(s.date, s.time);
  const isPast = when.getTime() < now;
  const minsAway = (when.getTime() - now) / 60000;
  const tone: Tone = isPast ? "overdue" : minsAway <= 60 ? "soon" : dayLabel(when, now) === "Today" ? "today" : "later";
  const t = TONES[tone];

  const name = lead.fullName || lead.email || "Lead meeting";
  const status = isPast ? overdueBy(when, now) : timeLeft(when, now);
  const subtitle = [lead.companyName, lead.serviceCategory].filter(Boolean).join(" · ");

  return (
    <>
      <div
        className={`group relative overflow-hidden rounded-xl border border-stone-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md ${t.ring}`}
      >
        <span className={`absolute inset-y-0 left-0 w-1 ${t.bar}`} aria-hidden="true" />

        <div className="p-4 pl-5">
          {/* Top row: status + schedule */}
          <div className="flex items-center justify-between gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${t.pill}`}
            >
              <span className="relative flex h-1.5 w-1.5">
                <span className={`relative inline-flex h-1.5 w-1.5 rounded-full ${t.dot}`} />
              </span>
              {status}
            </span>

            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-stone-500">
              <Icon d="M12 8v4l3 2m6-2a9 9 0 11-18 0 9 9 0 0118 0z" className="h-3.5 w-3.5" />
              {dayLabel(when, now)} · {time12(when)}
            </span>
          </div>

          {/* Lead */}
          <button
            type="button"
            onClick={onOpen}
            className="mt-3.5 flex w-full items-center gap-3 rounded-xl text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40"
          >
            <span
              className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold ${t.avatar}`}
              aria-hidden="true"
            >
              {initials(name)}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-semibold text-stone-900 transition-colors group-hover:text-indigo-700">
                {name}
              </span>
              <span className="block truncate text-xs text-stone-500">{subtitle || "Follow-up"}</span>
            </span>
            <Icon
              d="M9 5l7 7-7 7"
              className="h-4 w-4 shrink-0 text-stone-300 transition-all group-hover:translate-x-0.5 group-hover:text-indigo-500"
            />
          </button>

          {/* Note */}
          {s.note && (
            <div className="mt-3.5 flex items-start gap-2 rounded-xl bg-stone-50 px-3 py-2.5 ring-1 ring-inset ring-stone-100">
              <Icon
                d="M8 10h8M8 14h5m-9 6l3-3h11a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v14z"
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-stone-400"
              />
              <p className="line-clamp-2 text-xs leading-relaxed text-stone-600">{s.note}</p>
            </div>
          )}

          {/* Actions */}
          <div className="mt-4 flex items-center gap-2">
            <button
              type="button"
              onClick={onOpen}
              className="flex-1 rounded-lg border border-stone-200 bg-white px-3 py-2 text-xs font-semibold text-stone-700 transition-colors hover:border-stone-300 hover:bg-stone-50"
            >
              View lead
            </button>
            <button
              type="button"
              onClick={() => openPopup("cancel")}
              className="flex-1 rounded-lg border border-rose-200 bg-white px-3 py-2 text-xs font-semibold text-rose-700 transition-colors hover:bg-rose-50"
            >
              Cancel meeting
            </button>
            <button
              type="button"
              onClick={() => openPopup("done")}
              className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-emerald-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500/50 focus-visible:ring-offset-2"
            >
              <Icon d="M5 13l4 4L19 7" className="h-3.5 w-3.5" sw={2.6} />
              Mark done
            </button>
          </div>
        </div>
      </div>

      {confirming && (
        <ConfirmDoneModal
          kind={confirming}
          name={name}
          whenLabel={`${dayLabel(when, now)} at ${time12(when)}`}
          note={s.note}
          onCancel={closePopup}
          onConfirm={() => (confirming === "cancel" ? onCancelMeeting : onMarkDone)(lead._id)}
          onFinished={closePopup}
        />
      )}
    </>
  );
}

/* ───────────────────────── confirm popup ───────────────────────── */

function ConfirmDoneModal({
  kind,
  name,
  whenLabel,
  note,
  onCancel,
  onConfirm,
  onFinished,
}: {
  kind: "done" | "cancel";
  name: string;
  whenLabel: string;
  note?: string;
  onCancel: () => void;
  onConfirm: () => Promise<void>;
  onFinished: () => void;
}) {
  const [phase, setPhase] = useState<"ask" | "saving" | "done">("ask");
  const [error, setError] = useState("");
  const confirmRef = useRef<HTMLButtonElement>(null);
  const isCancel = kind === "cancel";

  // Focus the primary action, lock page scroll, Esc to cancel
  useEffect(() => {
    confirmRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && phase !== "saving") onCancel();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [phase, onCancel]);

  const confirm = async () => {
    setPhase("saving");
    setError("");
    try {
      await onConfirm();
      setPhase("done");
      setTimeout(onFinished, 1100);
    } catch (e: any) {
      setError(e?.message || "Couldn't update the follow-up. Please try again.");
      setPhase("ask");
    }
  };

  if (typeof document === "undefined") return null;

  return createPortal(
    <div className="fixed inset-0 z-[100] flex items-end justify-center p-0 sm:items-center sm:p-6" role="dialog" aria-modal="true" aria-labelledby="done-title">
      <div
        className="absolute inset-0 bg-stone-950/55 backdrop-blur-sm"
        onClick={() => phase !== "saving" && onCancel()}
        aria-hidden="true"
      />

      <div className="relative w-full overflow-hidden rounded-t-3xl bg-white shadow-2xl ring-1 ring-stone-900/5 sm:max-w-sm sm:rounded-3xl">
        {phase === "done" ? (
          <div className="flex flex-col items-center px-6 py-10 text-center">
            <span className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100 text-emerald-600 ring-8 ring-emerald-50">
              <Icon d="M5 13l4 4L19 7" className="h-8 w-8" sw={2.8} />
            </span>
            <h2 className="mt-5 text-lg font-semibold text-stone-900">{isCancel ? "Meeting cancelled" : "Follow-up completed"}</h2>
            <p className="mt-1 text-sm text-stone-500">{isCancel ? "It's off your list." : "Nice work — it's off your list."}</p>
          </div>
        ) : (
          <>
            <div className="px-6 pb-5 pt-7 text-center">
              <span className="mx-auto flex h-14 w-14 items-center justify-center rounded-full bg-emerald-50 text-emerald-600 ring-8 ring-emerald-50/60">
                <Icon d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" className="h-7 w-7" sw={2} />
              </span>
              <h2 id="done-title" className="mt-4 text-lg font-semibold text-stone-900">
                {isCancel ? "Cancel this meeting?" : "Mark this follow-up as done?"}
              </h2>
              <p className="mt-1 text-sm text-stone-500">
                {isCancel
                  ? "Use this if the meeting was called off or not approved."
                  : "Only confirm once you've spoken with the lead."}
              </p>

              <div className="mt-5 rounded-2xl bg-stone-50 px-4 py-3 text-left ring-1 ring-inset ring-stone-100">
                <p className="truncate text-sm font-semibold text-stone-900">{name}</p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-stone-500">
                  <Icon d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" className="h-3.5 w-3.5" />
                  {whenLabel}
                </p>
                {note && <p className="mt-2 line-clamp-2 border-t border-stone-200 pt-2 text-xs text-stone-600">{note}</p>}
              </div>

              {error && (
                <p role="alert" className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
                  {error}
                </p>
              )}
            </div>   

            <div className="flex gap-2.5 border-t border-stone-100 bg-stone-50/70 px-6 py-4">
              <button
                type="button"
                onClick={onCancel}
                disabled={phase === "saving"}
                className="flex-1 rounded-xl border border-stone-200 bg-white px-4 py-2.5 text-sm font-semibold text-stone-700 transition-colors hover:bg-stone-100 disabled:opacity-50"
              >
                {isCancel ? "Keep it" : "Not yet"}
              </button>
              <button
                ref={confirmRef}
                type="button"
                onClick={confirm}
                disabled={phase === "saving"}
                className={`inline-flex flex-1 items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-70 ${
                  isCancel ? "bg-rose-600 hover:bg-rose-700 focus-visible:ring-rose-500/50" : "bg-emerald-600 hover:bg-emerald-700 focus-visible:ring-emerald-500/50"
                }`}
              >
                {phase === "saving" ? (
                  <>
                    <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />
                    Saving…
                  </>
                ) : (
                  isCancel ? "Yes, cancel it" : "Yes, mark done"
                )}
              </button>
            </div>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}


function Icon({ d, className = "h-4 w-4", sw = 2 }: { d: string; className?: string; sw?: number }) {
  return (
    <svg className={className} fill="none" stroke="currentColor" strokeWidth={sw} viewBox="0 0 24 24" aria-hidden="true">
      <path strokeLinecap="round" strokeLinejoin="round" d={d} />
    </svg>
  );
}