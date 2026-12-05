import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import Inquiry from "@/lib/Inquiry";
import { verifySession } from "@/lib/auth";

async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  if (!token) return null;
  return verifySession(token);
}

// ─────────────────────────────────────────────────────────────
// GET — list leads whose status is exactly "Select"
//       Admin: all "Select" leads
//       Developer: only assigned-to-me OR created-by-me "Select" leads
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

      // Only return it if it's actually a "Select" lead
      if ((one as any).status !== "Select") {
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

    // ── Status must be exactly "Select"
    const statusQuery = { status: "Select" };

    // ── Optional industry filter
    const industry = url.searchParams.get("industry")?.trim();
    const query =
      industry && industry !== "all"
        ? { $and: [baseQuery, statusQuery, { industry }] }
        : { $and: [baseQuery, statusQuery] };

    const inquiries = await Inquiry.find(query)
      .sort({ createdAt: -1 })
      .lean();

    return NextResponse.json({ success: true, inquiries });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}