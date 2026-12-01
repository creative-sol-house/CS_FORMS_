import * as webpush from "web-push";
import { connectDB } from "@/lib/mongodb";
import PushSubscription from "@/lib/PushSubscription";
import User from "@/lib/User"; // your user model

webpush.setVapidDetails(
  process.env.VAPID_SUBJECT!,
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY!,
  process.env.VAPID_PRIVATE_KEY!
);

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
      { username: { $in: vals } },
    ],
  }).select("_id").lean();
  return users.map((u: any) => String(u._id));
}

export async function sendToUsers(
  userIds: Array<string | undefined | null>,
  actorId: string,
  payload: PushPayload
) {
  await connectDB();
  const resolved = await resolveUserIds(userIds);
  const targets = resolved.filter((id) => id !== actorId);
  console.log("[push] targets:", targets, "actor:", actorId);
  if (!targets.length) return;

  const subs = await PushSubscription.find({ userId: { $in: targets } });
  console.log("[push] subscriptions found:", subs.length);

  await Promise.allSettled(
    subs.map(async (s) => {
      try {
        await webpush.sendNotification(
          { endpoint: s.endpoint, keys: s.keys },
          JSON.stringify(payload)
        );
        console.log("[push] sent OK");
      } catch (err: any) {
        console.error("[push] failed:", err.statusCode, err.body);
        if (err.statusCode === 404 || err.statusCode === 410) {
          await PushSubscription.deleteOne({ _id: s._id });
        }
      }
    })
  );
}

/* ---------- Rule helpers: one per row of your table ---------- */

type LeadLike = { _id: any; fullName?: string; companyName?: string; createdById?: string; assignedTo?: string };
const leadName = (l: LeadLike) => l.fullName || l.companyName || "a lead";
const leadUrl = (l: LeadLike) => `/leads/${l._id}`;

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
    ? [lead.createdById, lead.assignedTo]       // admin changed -> creator + assignee
    : await adminIds();                          // dev changed -> admins
  await sendToUsers(recipients, actorId, {
    title: "Status updated",
    body: `${actorName} set ${leadName(lead)} to "${status}"`,
    url: leadUrl(lead),
    tag: `status-${lead._id}`,
  });
}

// chat, note, follow-up: same audience (creator + assignee + admins)
export async function notifyStakeholders(lead: LeadLike, actorId: string, payload: PushPayload) {
  await sendToUsers([lead.createdById, lead.assignedTo, ...(await adminIds())], actorId, payload);
}

export async function notifyAssigned(lead: LeadLike, newAssignee: string, oldAssignee: string | undefined, actorId: string, actorName: string) {
  await sendToUsers([newAssignee], actorId, {
    title: "Lead assigned to you",
    body: `${actorName} assigned ${leadName(lead)} to you`,
    url: leadUrl(lead),
  });
  if (oldAssignee && oldAssignee !== newAssignee) {
    await sendToUsers([oldAssignee], actorId, {
      title: "Lead reassigned",
      body: `${leadName(lead)} was reassigned to someone else`,
      url: leadUrl(lead),
    });
  }
}