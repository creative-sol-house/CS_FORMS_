import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/mongodb";
import { verifySession } from "@/lib/auth";
import PushSubscription from "@/lib/PushSubscription";
import { pushConfigError, sendToDevices } from "@/lib/notify";

// Sends a notification to the signed-in user's own devices and says what happened
export async function POST() {
  const token = (await cookies()).get("session")?.value;
  const session = token ? verifySession(token) : null;
  if (!session) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });

  try {
    const problem = pushConfigError();
    if (problem) return NextResponse.json({ error: problem }, { status: 500 });

    await connectDB();
    const subs = await PushSubscription.find({ userId: String(session.userId) });
    if (!subs.length) {
      return NextResponse.json({ error: "No device is saved for your account. Reload the page and try again." });
    }

    const { sent, failed } = await sendToDevices(subs, {
      title: "Test notification",
      body: "Notifications are reaching this device.",
      url: "/sol-ad-dash",
      tag: "push-test",
    });

    if (sent) return NextResponse.json({ message: `Sent to ${sent} of ${subs.length} device(s).` });

    const code = failed[0];
    return NextResponse.json({
      error:
        code === 401 || code === 403
          ? "The push service rejected the server keys. Check that the VAPID public and private keys are a matching pair."
          : code === 404 || code === 410
            ? "This device's registration had expired. Reload the page and try again."
            : `The push service could not be reached${code ? ` (error ${code})` : ""}.`,
    });
  } catch (err: any) {
    console.error("[push] test route error:", err);
    return NextResponse.json({ error: "The test failed on the server." }, { status: 500 });
  }
}
