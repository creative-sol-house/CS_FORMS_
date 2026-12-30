import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import Inquiry from "@/lib/Inquiry";
import { verifySession } from "@/lib/auth";
import { waitingOn } from "@/lib/types";
import { listLeads } from "@/lib/lead-list";

async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  if (!token) return null;
  return verifySession(token);
}

// Admin ("Unassigned Leads"): every lead with no assignee, any status, plus
// assigned leads the assignee hasn't started yet (shown under "Waiting").
const ADMIN_QUERY = {
  $or: [
    { assignedTo: { $in: ["", null] } },
    { status: "Select" },
    // reassigned and not started, unless the assignee created it
    { pendingFor: { $nin: ["", null] }, $expr: { $ne: ["$pendingFor", "$createdBy"] } },
  ],
};

// Developer (Fresh Leads): "Select" leads, plus leads an admin reassigned to
// them that they haven't updated the status of yet (they keep their status).
// A lead they created themselves goes to their dashboard instead.
const freshForDeveloper = (name: string, userId: string) => ({
  $or: [
    { status: "Select" },
    { pendingFor: name, createdBy: { $ne: name }, createdById: { $ne: userId } },
  ],
});

// ─────────────────────────────────────────────────────────────
// GET — Fresh Leads / Unassigned Leads
//       Admin: see ADMIN_QUERY
//       Developer: only assigned-to-me OR created-by-me fresh leads
//       Supports ?focus=<id> for a single-lead lookup
//       Supports ?industry=<name> to filter by industry
// ─────────────────────────────────────────────────────────────
export async function GET(req: Request) {
  try {
    const session = await getSession();
    if (!session)
      return NextResponse.json(
        { success: false, error: "Unauthorized" },
        { status: 401 }
      );

    await connectDB();

    const url = new URL(req.url);

    // ── Single-lead fast lookup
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

      // Only return it if it belongs on this list
      const o = one as any;
      const waiting = waitingOn(o, session.role === "admin" ? null : session);
      const belongs =
        session.role === "admin"
          ? !o.assignedTo || o.status === "Select" || !!waiting
          : o.status === "Select" || waiting === session.name;
      if (!belongs) {
        return NextResponse.json({ success: true, inquiries: [] });
      }

      return NextResponse.json({ success: true, inquiries: [one] });
    }

    // ── Role-based visibility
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

    const statusQuery =
      session.role === "admin" ? ADMIN_QUERY : freshForDeveloper(session.name, session.userId);

    const industry = url.searchParams.get("industry")?.trim();
    const query =
      industry && industry !== "all"
        ? { $and: [baseQuery, statusQuery, { industry }] }
        : { $and: [baseQuery, statusQuery] };

    const list = await listLeads(query, url.searchParams.get("since"));
    return NextResponse.json({ success: true, ...list });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}