export type ClientType = "Individual" | "Business";

/** Services that have their own detailed questions step. */
export const DETAILED_SERVICES = [
  "Automation Software",
  "Web Development",
  "Logo Design",
  "Digital Marketing",
] as const;

/** Services that only use the common steps plus a brief description. */
export const SIMPLE_SERVICES = [
  "Mobile App Development",
  "Software Development",
  "UI/UX Design",
  "Social Media Marketing",
  "Search Engine Optimization",
  "Content Writing",
  "Data Entry",
  "Voice Over Services",
  "Virtual Assistance",
  "Business Solutions",
  "Hosting",
  "Production Houses",
  "Other",
] as const;

export const ALL_SERVICES = [...DETAILED_SERVICES, ...SIMPLE_SERVICES] as const;

export type ServiceCategory = (typeof ALL_SERVICES)[number];

export const isSimpleService = (s?: string | null) =>
  !!s && (SIMPLE_SERVICES as readonly string[]).includes(s);

export type RequirementType = "Commodity" | "Service";

// ✅ UPDATED — added "Select" and "Reached Out"
export type LeadStatus =
  | "Select"
  | "Reached Out"
  | "Interested"
  | "Pending"
  | "Call Back"
  | "Approved"
  | "Not Interested";

export type CommunicationMode =
  | "Call"
  | "WhatsApp Msg"
  | "WhatsApp Call"
  | "Text Msg"
  | "Email"
  | "Zoom Meeting"
  | "Onsite Meeting";

// ✅ NEW — mandatory lead source name
export type LeadSourceName =
  | "Website Form"
  | "Facebook"
  | "Instagram"
  | "LinkedIn"
  | "WhatsApp"
  | "Referral"
  | "Cold Call"
  | "Walk-in"
  | "Email Campaign"
  | "Google Ads"
  | "Other";

/** The service whose leads record a decision maker, and the choices offered. */
export const DECISION_MAKER_SERVICE: ServiceCategory = "Production Houses";
export const DECISION_MAKER_TYPES = [
  "Owner",
  "Producer",
  "Director",
  "Production Manager",
  "Marketing Head",
  "Other",
] as const;

/** One dated note in a lead's diary. */
export interface DiaryEntry {
  _id: string;
  text: string;
  /** Decision maker type the note is about: shown as its heading */
  maker?: string;
  author: string;
  authorId: string;
  at: string;
  editedAt?: string;
}

export interface AuditLog {
  action: string;
  details?: string;
  performedBy: string;
  timestamp: string;
  /** Diary entry this line belongs to. Notes from before the diary have none. */
  ref?: string;
}

export interface SubmissionLocation {
  ip?: string;
  city?: string;
  region?: string;
  country?: string;
  latitude?: string;
  longitude?: string;
  userAgent?: string;
  referer?: string;
}

export interface IndustrySuggestion {
  name: string;
  count: number;
  exact: boolean;
}

// ✅ NEW — next scheduled call (single upcoming schedule)
export interface ScheduledFollowUp {
  status: string;
  _id?: string;
  date: string;      // ISO string — future date
  time: string;      // "HH:mm" — e.g. "14:30"
  note?: string;
  createdBy: string;
  createdAt: string;
}

/** A follow-up stays on the widget and schedule until it is completed or cancelled.
 *  Old records have no status at all, so they count as open. */
export const isOpenFollowUp = (s?: { status?: string } | null) =>
  s?.status !== "completed" && s?.status !== "cancelled";

/** True if a lead has a meeting that should still be listed. */
export const hasOpenMeeting = (l: { status?: string; scheduledFollowUp?: { date?: string; status?: string } }) =>
  !!l.scheduledFollowUp?.date && isOpenFollowUp(l.scheduledFollowUp) && l.status !== "Approved";

export type MeetingState = "open" | "done" | "cancelled" | "approved";

/** How a lead's meeting should be labelled in the calendar and records. */
export const meetingState = (l: { status?: string; scheduledFollowUp?: { status?: string } }): MeetingState =>
  l.scheduledFollowUp?.status === "cancelled" ? "cancelled"
  : l.scheduledFollowUp?.status === "completed" ? "done"
  : l.status === "Approved" ? "approved"
  : "open";

export const MEETING_BADGE: Record<MeetingState, { label: string; cls: string }> = {
  open: { label: "Scheduled", cls: "bg-indigo-50 text-indigo-700 border-indigo-200" },
  done: { label: "Done", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  cancelled: { label: "Cancelled", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  approved: { label: "Approved", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
};

/** localStorage key for an unsaved lead form. */
export const draftKey = (userId: string, leadId?: string) => `lead-draft:${userId}:${leadId || "new"}`;

export interface InquiryData {
  serviceCategory?: ServiceCategory;
  fullName?: string;
  email?: string;
  phone: string;
  clientType: ClientType;
  consultantName: string;
  consultantId?: string;
  country?: string;
  industry?: string;

  // ✅ NEW — client region classification
  isInternationalClient?: boolean;
  clientRegion?: "Local" | "International";

  companyWebsite?: string;
  socialLinks?: SocialLink[];
  location?: string;
  jobTitle?: string;
  clientRequirements?: string;
  /** Short paragraph used by the simple services (Mobile App, SEO, Hosting, Other…) */
  briefDescription?: string;
  createdBy?: string;
  createdById?: string;
  companyName?: string;
  designation?: string;
  requirementType?: RequirementType;
  projectTitle?: string;
  projectGoals?: string;
  targetAudience?: string;
  existingWebsite?: string;
  additionalNotes?: string;
  commodityType?: string;
  commodityName?: string;
  commodityFeatures?: string[];
  commodityDelivery?: string;
  commodityRefs?: string;
  serviceType?: string;
  projectDescription?: string;
  serviceFeatures?: string[];
  timeline?: string;
  serviceRefs?: string;
  logoMessage?: string;
  likedLogos?: string;
  logoType?: string;
  colorPreferences?: string;
  tagline?: string;
  competitorBranding?: string;
  audienceDetail?: string;
  businessDescription?: string;
  usp?: string;
  businessKeywords?: string;
  referenceWebsites?: string;
  pagesNeeded?: string;
  featuresNeeded?: string;
  websiteGoal?: string;
  launchDate?: string;
  additionalSuggestions?: string;
  brandName?: string;
  natureOfBusiness?: string;
  businessActivities?: string;
  majorClients?: string;
  countryWiseMarket?: string;
  targetAudienceFull?: string;
  businessKeywords50?: string;
  totalProducts?: string;
  topRatedProducts?: string;
  topProductKeywords?: string;
  importantPageOrProduct?: string;
  socialMediaCredentials?: string;
  sampleBanners?: string;
  sampleBlogs?: string;
  sampleCopywriting?: string;
  gscDetails?: string;
  dynamicUrlRecs?: string;
  existingSearchSubmissions?: string;
  relevantLink?: string;
  communityEngagements?: string;
  serpPositioning?: string;
  competitorNamesUrls?: string;
  preferredContactMethod?: string;
  preferredContactTime?: string;

  agreeToTerms: boolean;
  subscribeUpdates?: boolean;
  attachments?: LeadAttachment[];
  leadCreatedAt?: string; // ISO string

  // ✅ NEW — how the lead entered the system
  source?: "form" | "manual" | "import";

  // ✅ NEW — mandatory source name + optional source link
  sourceName?: string;

  sourceLink?: string;

  // ✅ NEW — next scheduled call
  scheduledFollowUp?: ScheduledFollowUp;

  followUps?: FollowUp[];
}

export interface SocialLink {
  name: string;
  url: string;
}

export interface InquiryDoc extends InquiryData {
  _id: string;
  createdAt: string;
  updatedAt: string;
  assignedTo?: string;
  /** Assignee who hasn't updated the status since it was reassigned to them */
  pendingFor?: string;
  status: LeadStatus;
  /** Notes written before the diary existed (read-only, shown inside the diary) */
  notes: string;
  diary?: DiaryEntry[];
  decisionMaker?: string;
  messages: ChatMessage[];
  communicationMode?: CommunicationMode;
  onsiteAddress?: string;
  auditLogs: AuditLog[];
  submissionLocation?: SubmissionLocation;
  followUps?: FollowUp[];
}

export type Role = "admin" | "business_developer";

export interface UserDoc {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  profilePicture?: string;
  role: Role;
  createdAt: string;
  updatedAt: string;
  passwordRequest?: boolean;
  requestDate?: string;
  tempPassword?: string;
}

/**
 * Who still has to act on a reassigned lead (shows in their Fresh Leads), or "".
 * A lead the assignee created themselves never waits: it goes to their dashboard.
 */
export const waitingOn = (
  l: { pendingFor?: string; createdBy?: string; createdById?: string },
  me?: { userId: string; name: string } | null
): string => {
  const who = l.pendingFor || "";
  if (!who || who === l.createdBy) return "";
  if (me && who === me.name && l.createdById === me.userId) return "";
  return who;
};

export interface SessionUser {
  userId: string;
  name: string;
  email: string;
  role: Role;
  profilePicture?: string;
  passwordRequest?: boolean;
}

export interface ChatMessage {
  _id?: string;
  text: string;
  sender: string;
  senderRole?: "admin" | "business_developer";
  timestamp: string;
  readBy: string[];
}

export interface LeadAttachment {
  _id?: string;
  url: string;
  publicId: string;
  fileName: string;
  fileType: string;
  fileSize: number;
  uploadedBy: string;
  uploadedAt: string;
}

export interface FollowUp {
  _id?: string;
  date: string; // ISO String
  note: string;
  type: "Call" | "Meeting" | "Email" | "Other";
  loggedBy: string;
  loggedAt: string;
}