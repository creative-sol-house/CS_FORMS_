import mongoose, { Schema, Model } from "mongoose";
import { connectDB } from "@/lib/mongodb";
import Inquiry from "@/lib/Inquiry";
import { pushConfigError, sendToUsers } from "@/lib/notify";

const LEAD_TIME_MS = 10 * 60 * 1000;

// One record per meeting time, so a reminder is sent once. Rescheduling makes a new key.
const MeetingReminderSchema = new Schema({
  _id: { type: String },
  createdAt: { type: Date, default: Date.now, expires: 7 * 86400 },
});
const MeetingReminder: Model<any> =
  mongoose.models.MeetingReminder || mongoose.model("MeetingReminder", MeetingReminderSchema);

const clock = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};

/** Notifies whoever scheduled each meeting starting within the next 10 minutes. Safe to call often. */
export async function sendDueReminders(): Promise<number> {
  // Don't mark anything as sent if this server can't send
  const problem = pushConfigError();
  if (problem) {
    console.error("[reminders]", problem);
    return 0;
  }

  await connectDB();
  const now = Date.now();
  const due: any[] = await Inquiry.find({
    "scheduledFollowUp.date": { $gt: new Date(now), $lte: new Date(now + LEAD_TIME_MS) },
    "scheduledFollowUp.status": { $nin: ["completed", "cancelled"] },
    status: { $ne: "Approved" },
  }).lean();

  let reminded = 0;
  for (const lead of due) {
    const meeting = lead.scheduledFollowUp;
    const start = new Date(meeting.date).getTime();
    try {
      await MeetingReminder.create({ _id: `${lead._id}:${start}` });
    } catch (err: any) {
      if (err?.code === 11000) continue; // already sent
      throw err;
    }

    const minutes = Math.max(1, Math.round((start - now) / 60000));
    const name = lead.fullName || lead.companyName || "a lead";
    // The person who scheduled the meeting. Older meetings saved before we stored that
    // fall back to the lead's owner and assignee, so nobody misses one.
    const scheduler = meeting.createdById || meeting.createdBy;
    await sendToUsers(
      scheduler ? [scheduler] : [lead.assignedTo, lead.createdById, lead.createdBy],
      "", // nobody is excluded: this is a reminder, not someone's action
      {
        title: `Meeting in ${minutes} minute${minutes === 1 ? "" : "s"}`,
        body: [name, meeting.time && clock(meeting.time), meeting.note].filter(Boolean).join(" · ").slice(0, 160),
        url: `/sol-ad-dash?tab=dashboard&lead=${lead._id}`,
        tag: `reminder-${lead._id}`,
      },
      Math.ceil((start - now) / 1000) // useless once the meeting has started
    );
    reminded++;
  }
  return reminded;
}
