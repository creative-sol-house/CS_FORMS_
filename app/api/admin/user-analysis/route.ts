import { NextResponse } from "next/server";
import { cookies } from "next/headers";

import { connectDB } from "@/lib/mongodb";
import User from "@/lib/User";
import Inquiry from "@/lib/Inquiry";
import { verifySession } from "@/lib/auth";

/**
 * Team analytics source data (admin only).
 *
 * Two queries in total (users + leads), instead of two lead queries per user.
 * Leads come back with only the fields the analytics need: no chat text, no long form answers. The panel works out every number from
 * this, so changing a filter never costs another server call. To open a lead
 * the panel fetches the full record with /api/admin/inquiries?focus=<id>.
 */
const LEAD_FIELDS = [
  "_id", "fullName", "companyName", "clientType", "email", "phone",
  "status", "serviceCategory", "industry", "sourceName", "clientRegion", "country",
  "createdAt", "updatedAt", "leadCreatedAt",
  "createdBy", "createdById", "consultantName", "assignedTo",
  "scheduledFollowUp.date", "scheduledFollowUp.status",
  "followUps.type", "followUps.loggedBy", "followUps.date",
  "auditLogs.action", "auditLogs.details", "auditLogs.performedBy", "auditLogs.timestamp",
  "messages.sender", "messages.timestamp",
].join(" ");

export async function GET() {
  // Keep cookies() outside the try/catch: Next.js handles its own prerender signal.
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  const session = token ? verifySession(token) : null;

  if (!session || session.role !== "admin") {
    return NextResponse.json({ success: false, error: "Admin only" }, { status: 403 });
  }

  try {
    await connectDB();

    const [users, leads] = await Promise.all([
      User.find().select("name email phone role profilePicture createdAt").sort({ name: 1 }).lean(),
      Inquiry.find({}).select(LEAD_FIELDS).sort({ createdAt: -1 }).maxTimeMS(15_000).lean(),
    ]);

    return NextResponse.json({
      success: true,
      users: users.map((u: any) => ({
        _id: String(u._id),
        name: u.name,
        email: u.email,
        phone: u.phone || "",
        role: u.role,
        profilePicture: u.profilePicture || "",
        createdAt: u.createdAt,
      })),
      leads: leads.map((l: any) => ({ ...l, _id: String(l._id) })),
      generatedAt: new Date().toISOString(),
    });
  } catch (err: any) {
    console.error("User Analysis error:", err);
    return NextResponse.json(
      { success: false, error: err.message || "Internal server error" },
      { status: 500 }
    );
  }
}
