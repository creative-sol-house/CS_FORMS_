import { NextResponse, after } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import Inquiry from "@/lib/Inquiry";
import User from "@/lib/User";
import { verifySession } from "@/lib/auth";
import {
  notifyAssigned,
  notifyBulkAssigned,
  notifyLeadCreated,
  notifyStakeholders,
  notifyStatusChanged,
} from "@/lib/notify";

import {
  sendMail,
  leadAssignedEmail,
  leadCreatedByDeveloperEmail,
} from "@/lib/mailer";
import cloudinary from "cloudinary";
import { buildFieldDiffs, diffAttachments } from "@/lib/auditDiff";
import { listLeads } from "@/lib/lead-list";
import { getIndustrySuggestions, findIndustryConflict } from "@/lib/industry";

async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  if (!token) return null;
  return verifySession(token);
}

/**
 * Validate + normalize a scheduledFollowUp payload.
 *
 * ✅ FIX: We no longer recompute the wall-clock on the server with setHours().
 * That approach was timezone-broken: `new Date("2025-01-15")` parses as UTC
 * midnight, and setHours() then applies the *server's* local hours on top,
 * producing an instant that is shifted by (server TZ - user TZ). That made
 * valid "2 hours from now" slots look like they were in the past.
 *
 * Instead we now expect the client to send an ABSOLUTE instant in
 * `raw.date` (ISO string), built from the user's local Y/M/D/H/M:
 *
 *     const when = new Date(y, mo - 1, d, h, mi, 0, 0); // user's local TZ
 *     scheduledFollowUp.date = when.toISOString();
 *
 * We still accept `raw.time` ("HH:mm") as a display hint but never use it
 * to compute the stored Date. A tiny clock-skew grace window is applied so
 * "now + 1 min" is never rejected because of browser/server drift.
 */
const CLOCK_SKEW_MS = 30_000;

function normalizeScheduledFollowUp(
  raw: any,
  createdBy: string,
  createdById: string
): {
  date: Date;
  time: string;
  note: string;
  createdBy: string;
  createdById: string;
  createdAt: Date;
  status: "pending" | "completed";
} | null {
  if (raw === null || raw === undefined) return null;

  // 1. Validate the absolute instant sent by the client
  const when = raw.date ? new Date(raw.date) : null;
  if (!when || isNaN(when.getTime())) {
    throw "scheduledFollowUp.date is invalid (expected an ISO timestamp)";
  }

  // 2. Validate the display hint (optional, but if present must be HH:mm)
  const time = String(raw.time || "").trim();
  if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw "scheduledFollowUp.time must be HH:mm (24-hour)";
  }

  // 3. Reject past instants — but allow a small skew window so
  //    "now + 1 min" is always accepted. No setHours() here.
  if (when.getTime() < Date.now() - CLOCK_SKEW_MS) {
    throw "scheduledFollowUp cannot be in the past. Please pick a future time today or another day.";
  }

  const note = String(raw.note || "").trim().slice(0, 500);

  const status = raw.status || "pending";
  if (!["pending", "completed"].includes(status)) {
    throw "scheduledFollowUp.status must be either 'pending' or 'completed'";
  }

  return {
    date: when, // absolute UTC instant — correct in every timezone
    time,       // display hint only
    note,
    createdBy,
    createdById,
    createdAt: new Date(),
    status,
  };
}

function normalizeSourceName(raw: any): string {
  const v = String(raw || "").trim().slice(0, 120);
  if (!v) throw "sourceName is required";
  return v;
}

/** Validate + normalize sourceLink (optional) */
function normalizeSourceLink(raw: any): string {
  if (raw === null || raw === undefined) return "";
  const link = String(raw).trim();
  if (!link) return "";
  try {
    new URL(link);
  } catch {
    throw "sourceLink must be a valid URL";
  }
  return link;
}

// ─────────────────────────────────────────────────────────────
// GET — list leads (admin) / list assigned-or-created leads (developer)
//       Supports ?focus=<id> to return a single lead (fast poll)
//       Supports ?since=<time> to return only what changed (see lib/lead-list.ts)
//       Supports ?industries=<q> for industry autocomplete
//       Supports ?industry=<name> to filter leads by industry
//       Leads with status "Select" are excluded from the list.
// ─────────────────────────────────────────────────────────────
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session)
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );

    const url = new URL(req.url);

    // ✅ industry autocomplete
    if (url.searchParams.has("industries")) {
      const q = url.searchParams.get("industries") || "";
      const suggestions = await getIndustrySuggestions(q, 15);
      return NextResponse.json({ success: true, suggestions });
    }

    await connectDB();

    const focus = url.searchParams.get("focus");

    if (focus) {
      const one = await Inquiry.findById(focus).lean();
      if (!one)
        return NextResponse.json({ success: true, inquiries: [] });

      if (session.role !== "admin") {
        const ownsIt =
          (one as any).createdById === session.userId ||
          (one as any).createdBy === session.name;
        const assigned = one.assignedTo === session.name;
        if (!ownsIt && !assigned) {
          return NextResponse.json(
            { success: false, error: "Forbidden" },
            { status: 403 }
          );
        }
      }

      return NextResponse.json({ success: true, inquiries: [one] });
    }

    // ✅ Base visibility query (role-based)
    const baseQuery =
      session.role === "admin"
        ? {}
        : {
            $or: [
              { assignedTo: session.name },
              { createdById: session.userId },
              { createdBy: session.name },
            ],
          };

    // ✅ Exclude leads whose status is "Select"
    const notSelectQuery = { status: { $ne: "Select" } };

    const industry = url.searchParams.get("industry")?.trim();

    // ✅ Combine: visibility + status exclusion + optional industry filter
    const query =
      industry && industry !== "all"
        ? {
            $and: [baseQuery, notSelectQuery, { industry: industry }],
          }
        : {
            $and: [baseQuery, notSelectQuery],
          };

    const list = await listLeads(query, url.searchParams.get("since"));
    return NextResponse.json({ success: true, ...list });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}

// ─────────────────────────────────────────────────────────────
// POST — create a lead (admin or business_developer)
// ─────────────────────────────────────────────────────────────
export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session)
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );

    await connectDB();
    const body = await req.json();

    // Email is optional; validate only when provided
    body.email = body.email?.trim() || "";

    if (body.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(body.email)) {
      return NextResponse.json(
        { success: false, error: "Invalid email address" },
        { status: 400 }
      );
    }

    // ✅ NEW — sourceName is mandatory for user-created leads
    let sourceName: string;
    try {
      sourceName = normalizeSourceName(body.sourceName);
    } catch (msg: any) {
      return NextResponse.json(
        { success: false, error: msg },
        { status: 400 }
      );
    }

    // ✅ NEW — sourceLink is optional
    let sourceLink: string;
    try {
      sourceLink = normalizeSourceLink(body.sourceLink);
    } catch (msg: any) {
      return NextResponse.json(
        { success: false, error: msg },
        { status: 400 }
      );
    }

    // ✅ FIX — optional scheduled follow-up (must be future, TZ-safe)
    let scheduledFollowUp = null;
    try {
      scheduledFollowUp = normalizeScheduledFollowUp(
        body.scheduledFollowUp,
        session.name,
        session.userId
      );
    } catch (msg: any) {
      return NextResponse.json(
        { success: false, error: msg },
        { status: 400 }
      );
    }

    // ✅ NEW — industry accuracy guard
    if (body.industry && !body.forceIndustry) {
      const { similar } = await findIndustryConflict(body.industry, {
        allowExact: true,
      });
      if (similar.length > 0) {
        return NextResponse.json(
          {
            success: false,
            needsConfirmation: true,
            error: `Similar industries already exist: ${similar
              .slice(0, 3)
              .join(", ")}. Add anyway?`,
            similar,
          },
          { status: 409 }
        );
      }
    }

    // ── Normalize the user-supplied "Lead Created" timestamp
    let leadCreatedAt: Date;
    if (body.leadCreatedAt) {
      const parsed = new Date(body.leadCreatedAt);
      leadCreatedAt = isNaN(parsed.getTime()) ? new Date() : parsed;
    } else {
      leadCreatedAt = new Date();
    }

    const isBackdated =
      Math.abs(leadCreatedAt.getTime() - Date.now()) > 60_000;

    // Server-enforced creator identity — never trust client
    const payload = {
      ...body,
      consultantName: session.name,
      consultantId: session.userId,
      createdBy: session.name,
      createdById: session.userId,

      // ✅ NEW — new default status
      status: "Select",

      notes: "",
      diary: [],
      messages: [],
      attachments: Array.isArray(body.attachments) ? body.attachments : [],
      leadCreatedAt,

      // ✅ NEW — source fields
      sourceName,
      sourceLink,

      // ✅ FIX — scheduled follow-up (absolute instant)
      scheduledFollowUp,

      // ✅ canonical industry (trimmed)
      industry: (body.industry || "").trim(),

      auditLogs: [
        {
          action: "Created",
          details:
            `Lead created by ${session.name} (${session.role})` +
            ` · source "${sourceName}"` +
            (sourceLink ? ` (${sourceLink})` : "") +
            (body.industry ? ` · industry "${body.industry.trim()}"` : "") +
            (scheduledFollowUp
              ? ` · follow-up scheduled ${scheduledFollowUp.date.toLocaleString()}` +
                (scheduledFollowUp.time ? ` at ${scheduledFollowUp.time}` : "")
              : "") +
            (isBackdated
              ? ` · backdated to ${leadCreatedAt.toLocaleString()}`
              : ""),
          performedBy: session.name,
          timestamp: new Date(),
        },
        ...(Array.isArray(body.attachments) && body.attachments.length > 0
          ? [
              {
                action: "Attachments",
                details: `${body.attachments.length} file(s) attached on creation`,
                performedBy: session.name,
                timestamp: new Date(),
              },
            ]
          : []),
      ],

      assignedTo: body.assignedTo || "",
    };

    delete (payload as any).newMessage;
    delete (payload as any).markRead;
    delete (payload as any).forceIndustry;

    const lead = await Inquiry.create(payload);

    after(async () => {
      await notifyLeadCreated(lead, session.userId, session.name);
      // A lead can be assigned at creation, so tell that person too
      if (lead.assignedTo) {
        await notifyAssigned(lead, lead.assignedTo, undefined, session.userId, session.name);
      }
    });

    // ✅ Keep GlobalIndustry registry in sync
    try {
      const GlobalIndustry = (await import("@/lib/GlobalIndustry")).default;
      const { normalizeIndustry } = await import("@/lib/industry");
      const rawIndustry = (payload.industry || "").trim();
      if (rawIndustry) {
        await GlobalIndustry.updateOne(
          { normalized: normalizeIndustry(rawIndustry) },
          {
            $inc: { usageCount: 1 },
            $setOnInsert: {
              name: rawIndustry,
              normalized: normalizeIndustry(rawIndustry),
              createdBy: session.name,
              createdById: session.userId,
            },
          },
          { upsert: true }
        );
      }
    } catch (e) {
      console.error("GlobalIndustry sync (POST) failed:", e);
    }

    // ── Email every admin (after the response, so saving a lead doesn't wait for the mail server)
    after(async () => {
      try {
        const admins = await User.find({ role: "admin" }).lean();
        for (const admin of admins) {
          if (!admin.email) continue;
          const tpl = leadCreatedByDeveloperEmail(admin.name, session.name, lead);
          await sendMail({ to: admin.email, subject: tpl.subject, html: tpl.html });
        }
      } catch (mailErr) {
        console.error("Admin notify email failed:", mailErr);
      }
    });

    return NextResponse.json({ success: true, inquiry: lead });
  } catch (err: any) {
    console.error("POST /api/admin/inquiries error:", err);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}

// ─────────────────────────────────────────────────────────────
// PATCH — update lead fields, notes, assignment, chat messages,
//         read receipts, attachments, bulk-assign industry,
//         notify stakeholders on chat, and broadcast via SSE
// ─────────────────────────────────────────────────────────────
export async function PATCH(req: Request) {
  try {
    const session = await getSession();
    if (!session)
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );

    await connectDB();
    const { id, updates } = await req.json();

    if (!id)
      return NextResponse.json(
        { success: false, error: "Lead id required" },
        { status: 400 }
      );

    // ─────────────────────────────────────────────────────────
    // ✅ BULK ASSIGN INDUSTRY (unchanged)
    // ─────────────────────────────────────────────────────────
    if (id === "__bulk_industry__") {
      const { ids, industry, force } = updates as {
        ids: string[];
        industry: string;
        force?: boolean;
      };

      if (!Array.isArray(ids) || !industry?.trim()) {
        return NextResponse.json(
          { success: false, error: "ids and industry required" },
          { status: 400 }
        );
      }

      if (!force) {
        const { similar } = await findIndustryConflict(industry.trim(), {
          allowExact: true,
        });
        if (similar.length > 0) {
          return NextResponse.json(
            {
              success: false,
              needsConfirmation: true,
              error: `Similar industries already exist: ${similar
                .slice(0, 3)
                .join(", ")}. Add anyway?`,
              similar,
            },
            { status: 409 }
          );
        }
      }

      const leads = await Inquiry.find({ _id: { $in: ids } }).select(
        "_id createdById assignedTo"
      );
      const allowed = leads.filter((l: any) => {
        if (session.role === "admin") return true;
        return (
          l.createdById === session.userId || l.assignedTo === session.name
        );
      });
      const allowedIds = allowed.map((l) => l._id.toString());

      if (allowedIds.length === 0) {
        return NextResponse.json(
          { success: false, error: "No permitted leads" },
          { status: 403 }
        );
      }

      const now = new Date();
      const cleanIndustry = industry.trim();

      await Inquiry.updateMany(
        { _id: { $in: allowedIds } },
        {
          $set: { industry: cleanIndustry },
          $push: {
            auditLogs: {
              action: "Industry",
              details: `Bulk-assigned industry "${cleanIndustry}" to ${allowedIds.length} lead(s)`,
              performedBy: session.name,
              timestamp: now,
            },
          },
        }
      );

      try {
        const GlobalIndustry = (await import("@/lib/GlobalIndustry")).default;
        const { normalizeIndustry } = await import("@/lib/industry");
        await GlobalIndustry.updateOne(
          { normalized: normalizeIndustry(cleanIndustry) },
          {
            $inc: { usageCount: allowedIds.length },
            $setOnInsert: {
              name: cleanIndustry,
              normalized: normalizeIndustry(cleanIndustry),
              createdBy: session.name,
              createdById: session.userId,
            },
          },
          { upsert: true }
        );
      } catch (e) {
        console.error("GlobalIndustry sync (bulk) failed:", e);
      }

      return NextResponse.json({
        success: true,
        updated: allowedIds.length,
        skipped: ids.length - allowedIds.length,
      });
    }

    // ─────────────────────────────────────────────────────────
    // BULK ASSIGN (admin only): give several leads to one person,
    // or pass assignedTo "" to unassign them.
    // ─────────────────────────────────────────────────────────
    if (id === "__bulk_assign__") {
      if (session.role !== "admin")
        return NextResponse.json(
          { success: false, error: "Only an admin can assign leads" },
          { status: 403 }
        );

      const ids: string[] = Array.isArray(updates?.ids)
        ? updates.ids.filter((v: any) => typeof v === "string").slice(0, 500)
        : [];
      const assignee = String(updates?.assignedTo ?? "").trim();
      let assigneeId = "";
      if (!ids.length)
        return NextResponse.json(
          { success: false, error: "Pick at least one lead" },
          { status: 400 }
        );

      if (assignee) {
        const exists = await User.exists({ name: assignee });
        if (exists) assigneeId = String(exists._id);
        if (!exists)
          return NextResponse.json(
            { success: false, error: `No user named "${assignee}"` },
            { status: 400 }
          );
      }

      // Leads the assignee created themselves go straight to their dashboard
      const createdByAssignee = [{ createdBy: assignee }, { createdById: assigneeId }];

      // Only touch leads whose assignee actually changes
      const res = await Inquiry.updateMany(
        {
          _id: { $in: ids },
          assignedTo: { $ne: assignee },
          // other leads that already have a status are handled below
          ...(assignee ? { $or: [{ status: "Select" }, ...createdByAssignee] } : {}),
        },
        {
          $set: { assignedTo: assignee, pendingFor: "" },
          $push: {
            auditLogs: {
              action: "Update",
              details: assignee ? `Assigned To: → "${assignee}"` : "Assigned To: cleared (unassigned)",
              performedBy: session.name,
              timestamp: new Date(),
            },
          },
        }
      );

      // A lead that already has a status keeps it, but shows in the new
      // assignee's Fresh Leads until they update the status (pendingFor).
      let resetCount = 0;
      if (assignee) {
        const reset = await Inquiry.updateMany(
          {
            _id: { $in: ids },
            assignedTo: { $ne: assignee },
            status: { $ne: "Select" },
            createdBy: { $ne: assignee },
            createdById: { $ne: assigneeId },
          },
          {
            $set: { assignedTo: assignee, pendingFor: assignee },
            $push: {
              auditLogs: {
                action: "Update",
                details: `Assigned To: → "${assignee}" · in their Fresh Leads until they update the status`,
                performedBy: session.name,
                timestamp: new Date(),
              },
            },
          }
        );
        resetCount = reset.modifiedCount || 0;
      }

      const changed = (res.modifiedCount || 0) + resetCount;
      if (assignee && changed > 0) {
        after(() => notifyBulkAssigned(changed, assignee, session.userId, session.name));
      }

      return NextResponse.json({ success: true, updated: changed });
    }

    // ─────────────────────────────────────────────────────────
    // SINGLE-LEAD PATCH
    // ─────────────────────────────────────────────────────────
    const inquiry = await Inquiry.findById(id);
    if (!inquiry)
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );

    const previousStatus = inquiry.status;
    const previousAssignee = inquiry.assignedTo;
    const previousPendingFor = ((inquiry as any).pendingFor as string) || "";
    // Server-managed: never taken from the client (the edit form sends the whole lead)
    delete updates.pendingFor;

    // ── PERMISSIONS ────────────────────────────────────────────
    if (session.role !== "admin") {
      const createdById = (inquiry as any).createdById as string | undefined;
      const ownsIt =
        createdById === session.userId ||
        (inquiry as any).createdBy === session.name;
      const assigned = inquiry.assignedTo === session.name;

      // The creator and the current assignee can both edit the lead
      if (!ownsIt && !assigned) {
        return NextResponse.json(
          { success: false, error: "Forbidden" },
          { status: 403 }
        );
      }
    }

    // ── ASSIGNMENT: only an admin can (re)assign a lead
    if (updates.assignedTo !== undefined) {
      const nextAssignee = String(updates.assignedTo || "").trim();
      if (nextAssignee === (inquiry.assignedTo || "")) {
        delete updates.assignedTo; // unchanged (e.g. the edit form sends the whole lead)
      } else if (session.role !== "admin") {
        return NextResponse.json(
          { success: false, error: "Only an admin can assign leads" },
          { status: 403 }
        );
      } else {
        const assigneeUser = nextAssignee ? await User.exists({ name: nextAssignee }) : null;
        if (nextAssignee && !assigneeUser) {
          return NextResponse.json(
            { success: false, error: `No user named "${nextAssignee}"` },
            { status: 400 }
          );
        }
        updates.assignedTo = nextAssignee;
        // Reassigned to someone: the lead keeps its status but shows in their
        // Fresh Leads until they update the status themselves. A lead still
        // on "Select" is fresh anyway, so it needs no marker.
        // A lead the assignee created themselves goes straight to their dashboard.
        const nextStatus = updates.status ?? previousStatus;
        const createdByAssignee =
          (inquiry as any).createdBy === nextAssignee ||
          (!!assigneeUser && (inquiry as any).createdById === String(assigneeUser._id));
        updates.pendingFor =
          nextAssignee && nextStatus !== "Select" && !createdByAssignee ? nextAssignee : "";
      }
    }

    // The new assignee updated the status: it leaves their Fresh Leads and
    // moves to their dashboard.
    if (
      updates.pendingFor === undefined &&
      previousPendingFor &&
      previousPendingFor === session.name &&
      updates.status !== undefined &&
      updates.status !== previousStatus
    ) {
      updates.pendingFor = "";
    }

    // ✅ NEW — validate sourceName if provided
    if (updates.sourceName !== undefined) {
      try {
        updates.sourceName = normalizeSourceName(updates.sourceName);
      } catch (msg: any) {
        return NextResponse.json(
          { success: false, error: msg },
          { status: 400 }
        );
      }
    }

    // ✅ NEW — validate sourceLink if provided
    if (updates.sourceLink !== undefined) {
      try {
        updates.sourceLink = normalizeSourceLink(updates.sourceLink);
      } catch (msg: any) {
        return NextResponse.json(
          { success: false, error: msg },
          { status: 400 }
        );
      }
    }

    // ✅ FIX — validate & normalize scheduledFollowUp (TZ-safe, absolute instant)
    if (updates.scheduledFollowUp !== undefined) {
      try {
        updates.scheduledFollowUp = normalizeScheduledFollowUp(
          updates.scheduledFollowUp,
          session.name,
          session.userId
        );
      } catch (msg: any) {
        return NextResponse.json(
          { success: false, error: msg },
          { status: 400 }
        );
      }
    }

    // ✅ NEW — industry accuracy guard
    if (updates.industry !== undefined && !updates.forceIndustry) {
      const { similar } = await findIndustryConflict(
        (updates.industry || "").trim(),
        { allowExact: true }
      );
      if (similar.length > 0) {
        return NextResponse.json(
          {
            success: false,
            needsConfirmation: true,
            error: `Similar industries exist: ${similar
              .slice(0, 3)
              .join(", ")}. Add anyway?`,
            similar,
          },
          { status: 409 }
        );
      }
    }
    if (updates.forceIndustry !== undefined) {
      delete updates.forceIndustry;
    }

    // ── Close a follow-up (done / cancelled) ───────────────────
    // Only touches scheduledFollowUp.status: no date validation (the meeting
    // is usually in the past by now) and no change to the lead's status.
    const followUpStatus = updates.followUpStatus;
    delete updates.followUpStatus;
    if (followUpStatus !== undefined) {
      if (!["pending", "completed", "cancelled"].includes(followUpStatus)) {
        return NextResponse.json(
          { success: false, error: "followUpStatus must be 'pending', 'completed' or 'cancelled'" },
          { status: 400 }
        );
      }
      if (!inquiry.scheduledFollowUp?.date) {
        return NextResponse.json(
          { success: false, error: "This lead has no scheduled follow-up." },
          { status: 400 }
        );
      }
    }

    // ── Extract custom payloads BEFORE diffing / $set
    const newMessage: string | undefined = updates.newMessage;
    const markRead: boolean = !!updates.markRead;
    delete updates.newMessage;
    delete updates.markRead;

    // ── Delete immutable/system fields
    delete updates._id;
    delete updates.createdBy;
    delete updates.createdById;
    delete updates.consultantId;
    delete updates.auditLogs;
    delete updates.messages;
    delete updates.diary; // written only by /api/admin/inquiries/diary
    delete updates.decisionMaker;
    delete updates.createdAt;
    delete updates.updatedAt;
    delete updates.__v;

    // ── Normalize leadCreatedAt
    if (updates.leadCreatedAt !== undefined) {
      const parsed = updates.leadCreatedAt
        ? new Date(updates.leadCreatedAt)
        : null;
      updates.leadCreatedAt =
        parsed && !isNaN(parsed.getTime()) ? parsed : new Date();
    }

    // ── Build human-readable field diffs
    const fieldDiffs = buildFieldDiffs(inquiry.toObject(), updates);

    // ── Notes handled separately
    const notesChanged =
      updates.notes !== undefined &&
      (updates.notes || "").trim() !== (inquiry.notes || "").trim();
    const nextNotes = updates.notes;
    delete updates.notes;

    // ── Attachments
    let attachmentMsg: string | null = null;
    const attachmentRemovals: string[] = [];

    if (
      updates.attachments !== undefined &&
      Array.isArray(updates.attachments)
    ) {
      attachmentMsg = diffAttachments(
        (inquiry.attachments as any[]) || [],
        updates.attachments
      );

      if (attachmentMsg === null) {
        delete updates.attachments;
      } else {
        const newIds = new Set(
          updates.attachments
            .map((a: any) => a?.publicId)
            .filter((v: any): v is string => typeof v === "string" && !!v)
        );
        for (const a of (inquiry.attachments as any[]) || []) {
          if (a?.publicId && !newIds.has(a.publicId)) {
            attachmentRemovals.push(a.publicId);
          }
        }
      }
    }

    // ── Build update query
    const updateQuery: any = { $set: { ...updates } };

    if (notesChanged) {
      updateQuery.$set.notes = nextNotes;
    }

    if (followUpStatus !== undefined) {
      updateQuery.$set["scheduledFollowUp.status"] = followUpStatus;
    }

    // ── Append new chat message
    let sentChatText: string | null = null;
    if (newMessage && newMessage.trim().length > 0) {
      const text = newMessage.trim().slice(0, 4000);
      sentChatText = text;
      updateQuery.$push = updateQuery.$push || {};
      updateQuery.$push.messages = {
        text,
        sender: session.name,
        senderRole: session.role,
        timestamp: new Date(),
        readBy: [session.name],
      };
    }

    // ── Append audit log entries
    const auditEntries: any[] = [];

    if (fieldDiffs.length > 0) {
      auditEntries.push({
        action: "Update",
        details: fieldDiffs.join(" · "),
        performedBy: session.name,
        timestamp: new Date(),
      });
    }

    if (notesChanged) {
      auditEntries.push({
        action: "Note",
        details: (nextNotes || "").trim().slice(0, 500) || "(cleared)",
        performedBy: session.name,
        timestamp: new Date(),
      });
    }

    if (attachmentMsg) {
      auditEntries.push({
        action: "Attachments",
        details: attachmentMsg,
        performedBy: session.name,
        timestamp: new Date(),
      });
    }

    // ✅ FIX — audit when a schedule is (re)set (format from the instant)
    if (
      updates.scheduledFollowUp !== undefined &&
      updates.scheduledFollowUp !== null
    ) {
      const s = updates.scheduledFollowUp as {
        date: Date;
        time?: string;
        note?: string;
      };
      auditEntries.push({
        action: "Schedule",
        details:
          `Follow-up scheduled for ${s.date.toLocaleString()}` +
          (s.time ? ` at ${s.time}` : "") +
          (s.note ? ` · "${s.note}"` : ""),
        performedBy: session.name,
        timestamp: new Date(),
      });
    }

    if (followUpStatus !== undefined) {
      auditEntries.push({
        action: "Schedule",
        details: followUpStatus === "pending" ? "Follow-up reopened" : `Follow-up marked ${followUpStatus}`,
        performedBy: session.name,
        timestamp: new Date(),
      });
    }

    if (auditEntries.length > 0) {
      updateQuery.$push = updateQuery.$push || {};
      updateQuery.$push.auditLogs = { $each: auditEntries };
    }

    // ── Cloudinary cleanup
    if (attachmentRemovals.length > 0) {
      cloudinary.v2.config({
        cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      });
      Promise.allSettled(
        attachmentRemovals.map((pid) =>
          cloudinary.v2.uploader.destroy(pid, { resource_type: "raw" })
        )
      ).catch((e) => console.error("Cloudinary cleanup failed:", e));
    }

    // ── Read receipts
    if (markRead) {
      inquiry.messages.forEach((msg: any, idx: number) => {
        if (msg.sender !== session.name && !msg.readBy?.includes(session.name)) {
          updateQuery.$set[`messages.${idx}.readBy`] = [
            ...(msg.readBy || []),
            session.name,
          ];
        }
      });
    }

    const oldIndustry = (inquiry as any).industry as string | undefined;

    const updated = await Inquiry.findByIdAndUpdate(id, updateQuery, {
      new: true,
    }).lean();

    if (!updated)
      return NextResponse.json(
        { success: false, error: "Update failed" },
        { status: 500 }
      );

    const updatedStatus = updated.status;
    if (updatedStatus && updatedStatus !== previousStatus) {
      after(() =>
        notifyStatusChanged(
          updated,
          updatedStatus,
          session.userId,
          session.name,
          session.role
        )
      );
    }

    const updatedAssignee = updated.assignedTo || "";
    if (updatedAssignee !== (previousAssignee || "")) {
      after(() =>
        notifyAssigned(
          updated,
          updatedAssignee,
          previousAssignee || undefined,
          session.userId,
          session.name
        )
      );
    }

    if (sentChatText) {
      const leadDoc = updated as any;
      const chatText = sentChatText;
      after(() =>
        notifyStakeholders(leadDoc, session.userId, {
          title: `Message on ${leadDoc.fullName || "lead"}`,
          body: `${session.name}: ${chatText.slice(0, 100)}`,
          url: `/sol-ad-dash?tab=dashboard&lead=${leadDoc._id}`,
          tag: `chat-${leadDoc._id}`,
        })
      );
    }

    if (notesChanged) {
      const leadDoc = updated as any;
      after(() =>
        notifyStakeholders(leadDoc, session.userId, {
          title: "Note updated",
          body: `${session.name} · ${leadDoc.fullName || leadDoc.companyName || "lead"}`,
          url: `/sol-ad-dash?tab=dashboard&lead=${leadDoc._id}`,
          tag: `note-${leadDoc._id}`,
        })
      );
    }

    // Meeting booked, rescheduled, finished or cancelled
    const meetingNews =
      followUpStatus === "completed" ? "Meeting done"
      : followUpStatus === "cancelled" ? "Meeting cancelled"
      : followUpStatus === "pending" ? "Meeting reopened"
      : updates.scheduledFollowUp ? "Meeting scheduled"
      : updates.scheduledFollowUp === null && inquiry.scheduledFollowUp?.date ? "Meeting removed"
      : null;
    if (meetingNews) {
      const leadDoc = updated as any;
      after(() =>
        notifyStakeholders(leadDoc, session.userId, {
          title: meetingNews,
          body: `${session.name} · ${leadDoc.fullName || leadDoc.companyName || "lead"}`,
          url: `/sol-ad-dash?tab=dashboard&lead=${leadDoc._id}`,
          tag: `meeting-${leadDoc._id}`,
        })
      );
    }

    // ✅ GlobalIndustry sync (unchanged)
    try {
      const newIndustry = (updated as any).industry as string | undefined;
      if (oldIndustry !== newIndustry) {
        const GlobalIndustry = (await import("@/lib/GlobalIndustry")).default;
        const { normalizeIndustry } = await import("@/lib/industry");

        if (oldIndustry && oldIndustry.trim()) {
          await GlobalIndustry.updateOne(
            { normalized: normalizeIndustry(oldIndustry) },
            { $inc: { usageCount: -1 } }
          );
        }

        if (newIndustry && newIndustry.trim()) {
          const raw = newIndustry.trim();
          await GlobalIndustry.updateOne(
            { normalized: normalizeIndustry(raw) },
            {
              $inc: { usageCount: 1 },
              $setOnInsert: {
                name: raw,
                normalized: normalizeIndustry(raw),
                createdBy: session.name,
                createdById: session.userId,
              },
            },
            { upsert: true }
          );
        }
      }
    } catch (e) {
      console.error("GlobalIndustry sync (PATCH) failed:", e);
    }

    // ── Assignment email (after the response, so the admin isn't kept waiting)
    if (updatedAssignee && updatedAssignee !== (previousAssignee || "")) {
      const leadDoc = updated as any;
      after(async () => {
        try {
          const assignedUser = await User.findOne({ name: updatedAssignee })
            .select("name email")
            .lean();
          if (assignedUser?.email) {
            const tpl = leadAssignedEmail(assignedUser.name, leadDoc);
            await sendMail({ to: assignedUser.email, subject: tpl.subject, html: tpl.html });
          }
        } catch (mailErr) {
          console.error("Assign email failed:", mailErr);
        }
      });
    }

    return NextResponse.json({ success: true, inquiry: updated });
  } catch (err: any) {
    console.error("PATCH /api/admin/inquiries error:", err);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}

// ─────────────────────────────────────────────────────────────
// DELETE — remove a lead (admin only) + broadcast deletion
// ─────────────────────────────────────────────────────────────
export async function DELETE(req: Request) {
  try {
    const session = await getSession();
    if (!session)
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );

    if (session.role !== "admin")
      return NextResponse.json(
        { success: false, error: "Admin only" },
        { status: 403 }
      );

    const { searchParams } = new URL(req.url);
    const id = searchParams.get("id");
    if (!id)
      return NextResponse.json(
        { success: false, error: "Lead id required" },
        { status: 400 }
      );

    await connectDB();
    const deleted = await Inquiry.findByIdAndDelete(id);
    if (!deleted)
      return NextResponse.json(
        { success: false, error: "Not found" },
        { status: 404 }
      );

    if (
      Array.isArray((deleted as any).attachments) &&
      (deleted as any).attachments.length > 0
    ) {
      cloudinary.v2.config({
        cloud_name: process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME,
        api_key: process.env.CLOUDINARY_API_KEY,
        api_secret: process.env.CLOUDINARY_API_SECRET,
      });
      Promise.allSettled(
        (deleted as any).attachments
          .map((a: any) => a?.publicId)
          .filter((v: any): v is string => typeof v === "string" && !!v)
          .map((pid: string) =>
            cloudinary.v2.uploader.destroy(pid, { resource_type: "raw" })
          )
      ).catch((e) => console.error("Cloudinary delete cleanup failed:", e));
    }

    return NextResponse.json({ success: true });
  } catch (err: any) {
    console.error("DELETE /api/admin/inquiries error:", err);
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}
