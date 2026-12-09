import * as webpush from "web-push";
import { connectDB } from "@/lib/mongodb";
import PushSubscription from "@/lib/PushSubscription";
import User from "@/lib/User"; // your user model

export type PushPayload = { title: string; body: string; url: string; tag?: string };

async function adminIds(): Promise<string[]> {
  const admins = await User.find({ role: "admin" }).select("_id").lean();
  return admins.map((a: any) => String(a._id));
}

// add near the top
async function resolveUserIds(values: Array<string | undefined | null>): Promise<string[]> {
  const vals = [...new Set(values.filter(Boolean) as string[])];
  if (!vals.length) return [];
  const idLike = vals.filter((v) => /^[a-f\d]{24}$/i.test(v));
  const users = await User.find({
    $or: [
      { _id: { $in: idLike } },
      { name: { $in: vals } },
    ],
  }).select("_id").lean();
  return users.map((u: any) => String(u._id));
}

let configured = false;

/** Returns why push can't be sent, or null when the server keys are ready. */
export function pushConfigError(): string | null {
  if (configured) return null;
  const missing = ["VAPID_SUBJECT", "NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"].filter((k) => !process.env[k]);
  if (missing.length) return `Missing on the server: ${missing.join(", ")}`;
  try {
    webpush.setVapidDetails(
      process.env.VAPID_SUBJECT!,
      process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
      process.env.VAPID_PRIVATE_KEY!
    );
    configured = true;
    return null;
  } catch (err: any) {
    return `Invalid VAPID settings: ${err.message}`;
  }
}

/** Sends to each saved device and forgets the ones the push service says are gone. */
export async function sendToDevices(subs: any[], payload: PushPayload, ttl = 86400) {
  const failed: Array<number | undefined> = [];
  let sent = 0;
  await Promise.all(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys },
          JSON.stringify(payload),
          { TTL: ttl, urgency: "high", timeout: 10_000 } // deliver promptly; ttl = how long to keep it if the device is off; give up after 10s
        );
        sent++;
      } catch (err: any) {
        console.error("[push] failed:", err.statusCode, err.body || err.message);
        failed.push(err.statusCode);
        if (err.statusCode === 404 || err.statusCode === 410) {
          await PushSubscription.deleteOne({ _id: s._id });
        }
      }
    })
  );
  return { sent, failed };
}

export async function sendToUsers(
  userIds: Array<string | undefined | null>,
  actorId: string,
  payload: PushPayload,
  ttl?: number
) {
  const problem = pushConfigError();
  if (problem) return console.error("[push]", problem);

  await connectDB();
  const resolved = await resolveUserIds(userIds);
  const targets = resolved.filter((id) => id !== actorId);
  if (!targets.length) return;

  const subs = await PushSubscription.find({ userId: { $in: targets } });
  const { sent } = await sendToDevices(subs, payload, ttl);
  console.log(`[push] "${payload.title}": ${targets.length} people, ${sent}/${subs.length} devices`);
}

/* ---------- Rule helpers: one per row of your table ---------- */

type LeadLike = { _id: any; fullName?: string; companyName?: string; createdBy?: string; createdById?: string; assignedTo?: string; status?: string };
const leadName = (l: LeadLike) => l.fullName || l.companyName || "a lead";
// Fresh leads ("Select") live on their own tab, not the dashboard
const leadUrl = (l: LeadLike) => `/sol-ad-dash?tab=${l.status === "Select" ? "fresh-leads" : "dashboard"}&lead=${l._id}`;

export async function notifyLeadCreated(lead: LeadLike, actorId: string, actorName: string, fromWebsite = false) {
  await sendToUsers(await adminIds(), actorId, {
    title: "New lead",
    body: fromWebsite ? `New website inquiry from ${leadName(lead)}` : `${actorName} created lead ${leadName(lead)}`,
    url: leadUrl(lead),
    tag: `lead-${lead._id}`,
  });
}

export async function notifyStatusChanged(lead: LeadLike, status: string, actorId: string, actorName: string, actorRole: "admin" | "business_developer") {
  const recipients = actorRole === "admin"
    ? [lead.createdById, lead.createdBy, lead.assignedTo] // admin changed -> creator + assignee
    : await adminIds();                          // dev changed -> admins
  await sendToUsers(recipients, actorId, {
    title: "Status updated",
    body: status === "Select"
      ? `${actorName} moved ${leadName(lead)} to Fresh Leads`
      : `${actorName} set ${leadName(lead)} to "${status}"`,
    url: leadUrl(lead),
    tag: `status-${lead._id}`,
  });
}

// chat, note, follow-up: same audience (creator + assignee + admins)
export async function notifyStakeholders(lead: LeadLike, actorId: string, payload: PushPayload) {
  await sendToUsers([lead.createdById, lead.createdBy, lead.assignedTo, ...(await adminIds())], actorId, payload);
}

/** One push for a batch of leads the admin assigned at once. */
export async function notifyBulkAssigned(count: number, newAssignee: string, actorId: string, actorName: string) {
  if (!count || !newAssignee) return;
  await sendToUsers([newAssignee], actorId, {
    title: count === 1 ? "Lead assigned to you" : `${count} leads assigned to you`,
    body: `${actorName} assigned ${count === 1 ? "a fresh lead" : `${count} fresh leads`} to you`,
    url: "/sol-ad-dash?tab=fresh-leads",
    tag: "bulk-assign",
  });
}

export async function notifyAssigned(lead: LeadLike, newAssignee: string, oldAssignee: string | undefined, actorId: string, actorName: string) {
  await sendToUsers([newAssignee], actorId, {
    title: "Lead assigned to you",
    body: `${actorName} assigned ${leadName(lead)} to you`,
    url: leadUrl(lead),
  });
  if (oldAssignee && oldAssignee !== newAssignee) {
    await sendToUsers([oldAssignee], actorId, {
      title: newAssignee ? "Lead reassigned" : "Lead unassigned",
      body: newAssignee
        ? `${leadName(lead)} was reassigned to someone else`
        : `You are no longer assigned to ${leadName(lead)}`,
      url: leadUrl(lead),
    });
  }
}
