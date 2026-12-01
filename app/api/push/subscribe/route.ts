import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifySession } from "@/lib/auth";
import { connectDB } from "@/lib/mongodb";
import PushSubscription from "@/lib/PushSubscription";

export async function POST(req: Request) {
  const cookieStore = await cookies();
  const token = cookieStore.get("session")?.value;

  if (!token) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const session = verifySession(token);
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const sub = await req.json();
  await connectDB();

  // upsert by endpoint: if another user logs in on the same device, ownership moves
  await PushSubscription.findOneAndUpdate(
    { endpoint: sub.endpoint },
    {
      userId: session.userId,
      endpoint: sub.endpoint,
      keys: sub.keys,
      userAgent: req.headers.get("user-agent") || "",
    },
    { upsert: true, new: true }
  );

  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request) {
  const { endpoint } = await req.json();
  await connectDB();
  await PushSubscription.deleteOne({ endpoint });
  return NextResponse.json({ ok: true });
}