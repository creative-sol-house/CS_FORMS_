import { NextResponse } from "next/server";
import { sendDueReminders } from "@/lib/reminders";

// For hosts without an always-running server: an outside scheduler calls this every minute
export async function GET(req: Request) {
  const given = req.headers.get("authorization"); // read first, so this never runs at build time
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set on the server." }, { status: 503 });
  if (given !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    return NextResponse.json({ ok: true, reminded: await sendDueReminders() });
  } catch (err) {
    console.error("[reminders] failed:", err);
    return NextResponse.json({ error: "Reminder check failed." }, { status: 500 });
  }
}
