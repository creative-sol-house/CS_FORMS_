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

// GET — leads that have scheduledFollowUp set (role-scoped)
//      ?from=ISO&to=ISO  → optional range filter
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
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");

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

    const query: any = {
      $and: [
        baseQuery,
        { "scheduledFollowUp.date": { $ne: null } },
      ],
    };

    if (from || to) {
      const range: any = {};
      if (from) range.$gte = new Date(from);
      if (to) range.$lte = new Date(to);
      query.$and.push({ "scheduledFollowUp.date": range });
    }

    const inquiries = await Inquiry.find(query)
      .sort({ "scheduledFollowUp.date": 1 })
      .lean();

    return NextResponse.json({ success: true, inquiries });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err.message },
      { status: 500 }
    );
  }
}