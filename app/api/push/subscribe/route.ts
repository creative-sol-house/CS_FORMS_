import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import { verifySession } from "@/lib/auth";
import PushSubscription from "@/lib/PushSubscription";

async function getSession() {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;
  if (!token) return null;
  return verifySession(token);
}

export async function POST(req: Request) {
  try {
    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const sub = await req.json();
    if (!sub?.endpoint || !sub?.keys?.p256dh || !sub?.keys?.auth) {
      return NextResponse.json({ error: "Invalid subscription" }, { status: 400 });
    }

    await connectDB();
    await PushSubscription.findOneAndUpdate(
      { endpoint: sub.endpoint },
      {
        userId: String(session.userId),
        endpoint: sub.endpoint,
        keys: sub.keys,
        userAgent: req.headers.get("user-agent") || "",
      },
      { upsert: true, new: true }
    );
    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("[push] subscribe route error:", e);
    return NextResponse.json({ error: e.message }, { status: 500 });
  }
}

export async function DELETE(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { endpoint } = await req.json();
  await connectDB();
  await PushSubscription.deleteOne({ endpoint, userId: String(session.userId) });
  return NextResponse.json({ ok: true });
}