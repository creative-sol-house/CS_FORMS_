"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { DECISION_MAKER_SERVICE, DECISION_MAKER_TYPES, InquiryDoc } from "@/lib/types";
import { Kalam } from "next/font/google";
import { DIARY_MAX, DiaryItem, dayKey, diaryItems, groupByDay } from "@/lib/diary";

// Not preloaded: only fetched when someone opens a diary
const hand = Kalam({ weight: ["400", "700"], subsets: ["latin"], preload: false });

export const DIARY_ICON =
  "M12 6.253v13m0-13C10.832 5.477 9.246 5 7.5 5S4.168 5.477 3 6.253v13C4.168 18.477 5.754 18 7.5 18s3.332.477 4.5 1.253m0-13C13.168 5.477 14.754 5 16.5 5c1.747 0 3.332.477 4.5 1.253v13C19.832 18.477 18.247 18 16.5 18c-1.746 0-3.332.477-4.5 1.253";

/** Half-written notes, kept while the page is open so closing a lead by mistake loses nothing. */
const drafts = new Map<string, string>();

export type LeadPatch = Partial<InquiryDoc>;

type Props = {
  lead: InquiryDoc;
  currentUser: string;
  isAdmin: boolean;
  onPatch: (patch: LeadPatch) => void;
  autoFocus?: boolean;
};

export default function LeadDiary({ lead, currentUser, isAdmin, onPatch, autoFocus }: Props) {
  const [text, setText] = useState(() => drafts.get(lead._id) || "");
  const [pending, setPending] = useState<DiaryItem | null>(null);
  const [error, setError] = useState("");
  // Which earlier day is open; null means the latest one. Undated old notes are day "".
  const [page, setPage] = useState<string | null>(null);
  const [turn, setTurn] = useState("-18deg");
  const [editing, setEditing] = useState<{ id: string; text: string; maker: string } | null>(null);
  const [busyId, setBusyId] = useState("");
  const [maker, setMaker] = useState<string | null>(null); // value being saved
  const box = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    // Not on touch screens: it would open the keyboard over the diary
    if (autoFocus && window.matchMedia("(pointer: fine)").matches) box.current?.focus();
  }, [autoFocus]);

  const usesMaker = lead.serviceCategory === DECISION_MAKER_SERVICE;
  const heading = usesMaker ? maker ?? lead.decisionMaker ?? "" : "";

  const items = useMemo(() => {
    const all = diaryItems(lead);
    return pending ? [pending, ...all] : all;
  }, [lead, pending]);

  // One page per day. Today is always open for writing, the earlier days turn beside it.
  const now = new Date().toISOString();
  const today = dayKey(now);
  const days = useMemo(() => groupByDay(items), [items]);
  const todayNotes = days.find((d) => d.day === today)?.items || [];
  const past = days.filter((d) => d.day !== today);
  const openDay = page ?? past[0]?.day ?? "";
  const at = past.findIndex((d) => d.day === openDay);
  const older = past.find((d) => d.day < openDay);
  const newer = past.findLast((d) => d.day > openDay);
  const goTo = (day: string) => {
    setTurn(day < openDay ? "-18deg" : "18deg");
    setPage(day);
    setEditing(null);
  };

  const write = (v: string) => {
    setText(v);
    if (v) drafts.set(lead._id, v);
    else drafts.delete(lead._id);
  };

  const send = async (body: Record<string, unknown>) => {
    let json;
    try {
      const res = await fetch("/api/admin/inquiries/diary", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: lead._id, ...body }),
        signal: AbortSignal.timeout(20_000),
      });
      json = await res.json();
    } catch {
      throw new Error("Couldn't save. Check your connection and try again.");
    }
    if (!json.success) throw new Error(json.error || "Couldn't save. Please try again.");
    onPatch(json.patch);
  };

  // The note shows at once and the save runs behind it. If it fails, the text comes back.
  const add = async () => {
    const note = text.trim();
    if (!note || pending) return;
    setError("");
    setPending({ key: "pending", text: note, maker: heading, author: currentUser, at: new Date().toISOString() });
    write("");
    try {
      await send({ action: "add", text: note, maker: heading });
    } catch (e) {
      const typedSince = drafts.get(lead._id);
      write(typedSince ? `${note}\n${typedSince}` : note);
      setError((e as Error).message);
    } finally {
      setPending(null);
    }
  };

  const change = async (id: string, body: Record<string, unknown>) => {
    setError("");
    setBusyId(id);
    try {
      await send({ entryId: id, ...body });
      setEditing(null);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusyId("");
    }
  };

  const saveMaker = async (value: string) => {
    setError("");
    setMaker(value);
    try {
      await send({ action: "decisionMaker", value });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setMaker(null);
    }
  };

  const makerSelect = (value: string, onChange: (v: string) => void, disabled = false) => (
    <select
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value)}
      aria-label="Decision maker type"
      className={`-ml-1 block field-sizing-content h-7 max-w-full cursor-pointer rounded bg-transparent pr-1 text-[17px] font-bold outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${value ? "text-[#a3262a] underline underline-offset-4" : "text-stone-500"}`}
    >
      <option value="">Choose decision maker type</option>
      {DECISION_MAKER_TYPES.map((t) => <option key={t}>{t}</option>)}
    </select>
  );

  const note = (n: DiaryItem) => {
    const mine = !!n.id && n.author === currentUser;
    if (n.id && editing?.id === n.id) {
      const same = editing.text.trim() === n.text && editing.maker === (n.maker || "");
      return (
        <li key={n.key} className="mb-7">
          {(usesMaker || n.maker) && makerSelect(editing.maker, (v) => setEditing({ ...editing, maker: v }))}
          <textarea
            autoFocus
            maxLength={DIARY_MAX}
            value={editing.text}
            onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            aria-label="Edit note"
            className="block field-sizing-content min-h-21 w-full resize-none bg-white/60 p-0 leading-7 outline-none"
          />
          <div className="flex h-7 items-center justify-end gap-2 font-sans text-xs font-semibold">
            <button type="button" onClick={() => setEditing(null)} className="px-2 text-stone-600 hover:underline">Cancel</button>
            <button
              type="button"
              disabled={!editing.text.trim() || !!busyId}
              onClick={() => (same ? setEditing(null) : change(editing.id, { action: "edit", text: editing.text, maker: editing.maker }))}
              className="rounded-md bg-[#6b3f2a] px-3 py-1 leading-4 text-white hover:bg-[#573321] disabled:opacity-40"
            >
              Save
            </button>
          </div>
        </li>
      );
    }
    return (
      <li key={n.key} className={`mb-7 ${n.key === "pending" || busyId === n.id ? "opacity-60" : ""}`}>
        {n.maker && <h4 className="text-[17px] font-bold leading-7 text-[#a3262a] underline underline-offset-4">{n.maker}</h4>}
        <p className="whitespace-pre-wrap break-words leading-7">{n.text}</p>
        <div className="flex h-7 items-center gap-2 font-sans text-[11px] text-stone-500">
          <span className="min-w-0 truncate">
            {[n.author, n.at && new Date(n.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }), n.editedAt && "edited"].filter(Boolean).join(" · ")}
          </span>
          {n.id && (mine || isAdmin) && (
            <span className="ml-auto flex shrink-0 gap-1">
              {mine && (
                <button type="button" disabled={!!busyId} onClick={() => setEditing({ id: n.id!, text: n.text, maker: n.maker || "" })} className="px-1 font-semibold text-indigo-700 hover:underline">
                  Edit
                </button>
              )}
              <button
                type="button"
                disabled={!!busyId}
                onClick={() => { if (window.confirm("Delete this note?")) change(n.id!, { action: "delete" }); }}
                className="px-1 font-semibold text-rose-700 hover:underline"
              >
                Delete
              </button>
            </span>
          )}
        </div>
      </li>
    );
  };

  const ruled = `diary-ruled ${hand.className} pl-10 pr-3 text-[17px] text-[#1f2f5c]`;

  return (
    <div className="@container">
      <div className="grid overflow-hidden rounded-lg bg-[#fdf8e9] shadow-[0_1px_3px_rgba(60,35,15,0.35)] @2xl:grid-cols-2">
        {/* Today's page: the right-hand page of the open book, or the top one on a narrow screen */}
        <section aria-label="Today" className="flex min-w-0 flex-col @2xl:order-2 @2xl:min-h-[60vh] @2xl:shadow-[inset_18px_0_22px_-18px_rgba(70,40,15,0.45)]">
          <PageDate iso={now} note="Today" />
          <div className={`${ruled} flex-1 pb-7`}>
            <ul>{[...todayNotes].reverse().map(note)}</ul>
            {usesMaker && makerSelect(heading, saveMaker, maker !== null)}
            <textarea
              ref={box}
              value={text}
              maxLength={DIARY_MAX}
              onChange={(e) => { write(e.target.value); setError(""); }}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); add(); }
              }}
              aria-label="New note"
              placeholder="Write here..."
              className="block field-sizing-content min-h-28 w-full resize-none bg-transparent p-0 leading-7 outline-none placeholder:text-stone-400"
            />
          </div>
          <div className="flex items-center gap-3 border-t border-[#e6d9b8] px-3 py-2.5">
            {error && <p role="alert" className="min-w-0 text-xs font-medium text-rose-700">{error}</p>}
            <button
              type="button"
              onClick={add}
              disabled={!text.trim() || !!pending}
              title="Ctrl + Enter"
              className="ml-auto shrink-0 rounded-lg bg-[#6b3f2a] px-5 py-2 text-xs font-bold text-white transition-colors hover:bg-[#573321] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {pending ? "Saving..." : "Save note"}
            </button>
          </div>
        </section>

        {/* Earlier days, one page each */}
        <section
          aria-label="Earlier pages"
          className={`min-w-0 flex-col border-t-8 border-[#e6d9b8] @2xl:order-1 @2xl:flex @2xl:border-t-0 @2xl:shadow-[inset_-18px_0_22px_-18px_rgba(70,40,15,0.45)] ${past.length ? "flex" : "hidden"}`}
        >
          <div key={openDay} className="diary-turn flex flex-1 origin-right flex-col" style={{ "--turn": turn } as React.CSSProperties}>
            <PageDate iso={past[at]?.items[0].at || (openDay && `${openDay}T12:00:00`)} note={past.length ? "" : "Earlier pages"} />
            <div className={`${ruled} flex-1 pb-7`}>
              {at >= 0 ? <ul>{[...past[at].items].reverse().map(note)}</ul> : (
                <p className="text-stone-500">{past.length ? "Nothing was written on this day." : "No earlier pages yet."}</p>
              )}
            </div>
          </div>
          {past.length > 0 && (
            <div className="flex items-center justify-between gap-2 border-t border-[#e6d9b8] px-3 py-2.5 text-xs font-semibold text-[#6b3f2a]">
              <button type="button" disabled={!older} onClick={() => older && goTo(older.day)} className="rounded-lg px-2 py-2 hover:bg-[#f3e8c9] disabled:opacity-30">‹ Older</button>
              <label className="flex min-w-0 items-center gap-2">
                <span className="hidden whitespace-nowrap font-medium tabular-nums text-stone-500 @sm:inline">{at >= 0 ? `Page ${past.length - at} of ${past.length}` : "Go to"}</span>
                <input
                  type="date"
                  value={openDay}
                  max={today}
                  onChange={(e) => { const d = e.target.value; if (d && d !== today) goTo(d); }}
                  aria-label="Open the page for a date"
                  className="min-w-0 rounded-md border border-[#e0d2ad] bg-white/70 px-1.5 py-1 font-medium text-stone-700 outline-none focus:border-[#6b3f2a]"
                />
              </label>
              <button type="button" disabled={!newer} onClick={() => newer && goTo(newer.day)} className="rounded-lg px-2 py-2 hover:bg-[#f3e8c9] disabled:opacity-30">Newer ›</button>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

/** The date printed at the top of a diary page. */
function PageDate({ iso, note }: { iso: string; note: string }) {
  if (!iso) return <h3 className="flex h-16 items-center px-3 text-lg font-bold text-[#6b3f2a]">{note || "Earlier notes"}</h3>;
  const d = new Date(iso);
  return (
    <h3 className="flex h-16 items-center gap-2.5 px-3 text-[#6b3f2a]">
      <span className="text-4xl font-bold leading-none tabular-nums">{d.getDate()}</span>
      <span className="text-xs leading-4">
        <span className="block text-sm font-bold">{d.toLocaleDateString(undefined, { weekday: "long" })}</span>
        {d.toLocaleDateString(undefined, { month: "long", year: "numeric" })}
      </span>
      {note && <span className="ml-auto text-xs font-semibold text-stone-500">{note}</span>}
    </h3>
  );
}

/** The diary on its own, opened from the diary icon in a lead list. */
export function DiaryModal({ title, onClose, ...diary }: Props & { title: string; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-stone-900/60 sm:items-center sm:p-6" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Diary: ${title}`}
        onClick={(e) => e.stopPropagation()}
        className="flex h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-t-2xl bg-[#6b3f2a] shadow-2xl sm:h-auto sm:max-h-[90vh] sm:rounded-2xl"
      >
        <header className="flex shrink-0 items-center gap-3 px-4 py-3 text-[#fdf3d9]">
          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-white/10">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d={DIARY_ICON} />
            </svg>
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="text-sm font-bold">Diary</h2>
            <p className="truncate text-xs opacity-80">{title}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-full p-2 hover:bg-white/10">
            <svg className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" viewBox="0 0 24 24" aria-hidden="true">
              <path strokeLinecap="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto px-2 pb-3 sm:px-4 sm:pb-4">
          <LeadDiary key={diary.lead._id} {...diary} autoFocus />
        </div>
      </div>
    </div>
  );
}
