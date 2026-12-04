export type ClientType = "Individual" | "Business";

export type ServiceCategory =
  | "Automation Software"
  | "Web Development"
  | "Logo Design"
  | "Digital Marketing";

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

export interface AuditLog {
  action: string;
  details?: string;
  performedBy: string;
  timestamp: string;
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
  status: LeadStatus;
  notes: string;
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