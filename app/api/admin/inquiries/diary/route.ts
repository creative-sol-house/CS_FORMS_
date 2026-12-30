import { NextResponse, after } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import Inquiry from "@/lib/Inquiry";
import mongoose from "mongoose";
import { verifySession, SessionPayload } from "@/lib/auth";
import { notifyStakeholders } from "@/lib/notify";
import { DECISION_MAKER_TYPES, DECISION_MAKER_SERVICE } from "@/lib/types";
import { DIARY_MAX } from "@/lib/diary";

/**
 * Lead diary: dated notes, one entry each, plus the decision maker type.
 *
 * Kept apart from PATCH /api/admin/inquiries so a note saves with one small
 * atomic update instead of loading and returning the whole lead. Two people
 * writing at the same time can't overwrite each other.
 */
const fail = (error: string, status: number) =>
  NextResponse.json({ success: false, error }, { status });

/** Same visibility rule as the lead list: admins, the creator and the assignee. */
const visibleTo = (s: SessionPayload) =>
  s.role === "admin"
    ? {}
    : { $or: [{ assignedTo: s.name }, { createdById: s.userId }, { createdBy: s.name }] };

const isMakerType = (v: unknown) => (DECISION_MAKER_TYPES as readonly unknown[]).includes(v);

export async function PATCH(req: Request) {
  // Keep cookies() outside the try/catch: Next.js handles its own prerender signal.
  const token = (await cookies()).get("session")?.value;
  const session = token ? verifySession(token) : null;
  if (!session) return fail("Unauthorized", 401);

  try {
    const { id, action, text: rawText, maker, entryId, value } = await req.json();
    if (typeof id !== "string" || !mongoose.isValidObjectId(id)) return fail("Lead id required", 400);

    const text = typeof rawText === "string" ? rawText.trim() : "";
    if (action === "add" || action === "edit") {
      if (!text) return fail("Write something first.", 400);
      if (text.length > DIARY_MAX) return fail(`A note can be up to ${DIARY_MAX} characters.`, 400);
      if (maker && !isMakerType(maker)) return fail("Pick a decision maker type from the list.", 400);
    }

    await connectDB();

    const now = new Date();
    const lead: Record<string, unknown> = { _id: id, ...visibleTo(session) };
    const log = (a: string, details: string, ref?: string) => ({
      action: a, details, performedBy: session.name, timestamp: now, ...(ref ? { ref } : {}),
    });
    let update: Record<string, unknown>;

    if (action === "add") {
      const _id = new mongoose.Types.ObjectId();
      update = {
        $push: {
          diary: { _id, text, ...(maker ? { maker } : {}), author: session.name, authorId: session.userId, at: now },
          // Still logged as "Note", so activity history and note counts keep working
          auditLogs: log("Note", (maker ? `${maker}: ${text}` : text).slice(0, 500), String(_id)),
        },
      };
    } else if (action === "edit" || action === "delete") {
      if (typeof entryId !== "string" || !mongoose.isValidObjectId(entryId)) return fail("Note id required", 400);
      const before = await Inquiry.findOne({ ...lead, "diary._id": entryId }).select("diary").lean();
      const entry = before?.diary?.find((e) => String(e._id) === entryId);
      if (!entry) return fail("This note no longer exists.", 404);

      const mine = entry.authorId === session.userId;
      if (action === "edit" && !mine) return fail("Only the person who wrote a note can edit it.", 403);
      if (action === "delete" && !mine && session.role !== "admin")
        return fail("Only an admin or the person who wrote a note can delete it.", 403);

      lead["diary._id"] = entryId;
      const old = (entry.maker ? `${entry.maker}: ${entry.text}` : entry.text).slice(0, 500);
      update =
        action === "edit"
          ? {
              // No `maker` in the request leaves the heading as it is; "" removes it
              $set: { "diary.$.text": text, "diary.$.editedAt": now, ...(maker ? { "diary.$.maker": maker } : {}) },
              ...(maker === "" ? { $unset: { "diary.$.maker": 1 } } : {}),
              $push: { auditLogs: log("Note edited", `Was: ${old}`, entryId) },
            }
          : {
              $pull: { diary: { _id: new mongoose.Types.ObjectId(entryId) } },
              $push: { auditLogs: log("Note deleted", old, entryId) },
            };
    } else if (action === "decisionMaker") {
      if (value !== "" && !isMakerType(value))
        return fail("Pick a decision maker type from the list.", 400);
      lead.serviceCategory = DECISION_MAKER_SERVICE;
      update = {
        $set: { decisionMaker: value },
        $push: { auditLogs: log("Update", value ? `Decision Maker: → "${value}"` : "Decision Maker: cleared") },
      };
    } else {
      return fail("Unknown action", 400);
    }

    const updated = await Inquiry.findOneAndUpdate(lead, update, { new: true })
      .select("diary decisionMaker auditLogs updatedAt fullName companyName createdBy createdById assignedTo")
      .maxTimeMS(10_000)
      .lean();
    if (!updated) return fail("Lead not found, or you don't have access to it.", 404);

    if (action === "add") {
      after(() =>
        notifyStakeholders(updated, session.userId, {
          title: "New note",
          body: `${session.name} · ${updated.fullName || updated.companyName || "lead"}`,
          url: `/sol-ad-dash?tab=dashboard&lead=${updated._id}`,
          tag: `note-${updated._id}`,
        })
      );
    }

    return NextResponse.json({
      success: true,
      patch: {
        diary: updated.diary || [],
        decisionMaker: updated.decisionMaker || "",
        auditLogs: updated.auditLogs,
        updatedAt: (updated as { updatedAt?: Date }).updatedAt,
      },
    });
  } catch (err) {
    console.error("PATCH /api/admin/inquiries/diary error:", err);
    return fail("Couldn't save. Please try again.", 500);
  }
}
