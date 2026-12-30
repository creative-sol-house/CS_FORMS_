import mongoose, { Schema, Document, Model } from "mongoose";
import {
  InquiryData,
  SubmissionLocation,
  AuditLog,
  FollowUp,
  LeadAttachment,
  LeadSourceName,
  ALL_SERVICES,
  DECISION_MAKER_TYPES,
} from "./types";

export interface IInquiry extends Omit<InquiryData, "scheduledFollowUp">, Document {
  assignedTo?: string;
  pendingFor?: string;
  status: string;
  notes: string;
  diary?: Array<{ _id: mongoose.Types.ObjectId; text: string; maker?: string; author: string; authorId: string; at: Date; editedAt?: Date }>;
  decisionMaker?: string;
  messages: Array<{ text: string; sender: string; timestamp: Date; readBy: string[] }>;
  communicationMode?: string;
  onsiteAddress?: string;
  auditLogs: AuditLog[];
  submissionLocation?: SubmissionLocation;
  followUps?: FollowUp[];
  attachments?: LeadAttachment[];
  // ✅ NEW
  sourceName?: string;

  sourceLink?: string;
  scheduledFollowUp?: {
    date: Date;
    time: string;
    note?: string;
    createdBy?: string;
    createdById?: string;
    createdAt?: Date;
      status?: "pending" | "completed" | "cancelled"; 

  };
}
// ✅ NEW SUB-SCHEMA — social links
const SocialLinkSchema = new Schema(
  {
    name: { type: String, trim: true },
    url: { type: String, trim: true },
  },
  { _id: false }
);

const SubmissionLocationSchema = new Schema<SubmissionLocation>(
  {
    ip: String,
    city: String,
    region: String,
    country: String,
    latitude: String,
    longitude: String,
    userAgent: String,
    referer: String,
  },
  { _id: false }
);

const MessageSchema = new Schema(
  {
    text: { type: String, required: true, trim: true, maxlength: 4000 },
    sender: { type: String, required: true, trim: true },
    senderRole: { type: String, enum: ["admin", "business_developer"] },
    timestamp: { type: Date, default: Date.now },
    readBy: [{ type: String, trim: true }],
  },
  { _id: true }
);

// One dated note in the lead's diary
const DiaryEntrySchema = new Schema({
  text: { type: String, required: true, trim: true, maxlength: 4000 },
  maker: { type: String, trim: true }, // decision maker type, the note's heading
  author: { type: String, required: true, trim: true },
  authorId: { type: String, required: true, trim: true },
  at: { type: Date, default: Date.now },
  editedAt: { type: Date },
});

// ✅ NEW SUB-SCHEMA — next scheduled call
const ScheduledFollowUpSchema = new Schema(
  {
    date: { type: Date, required: true },
    time: { type: String, required: true, trim: true }, // "HH:mm"
    note: { type: String, trim: true, default: "" },
    createdBy: { type: String, trim: true },
    createdById: { type: String, trim: true }, // who set the meeting: gets the 10-minute reminder
    createdAt: { type: Date, default: Date.now },
      status: { type: String, enum: ["pending", "completed", "cancelled"], default: "pending" },

  },
  { _id: true }
);

const InquirySchema = new Schema<IInquiry>(
  {
    serviceCategory: {
      type: String,
      enum: [...ALL_SERVICES],
    },
    fullName: { type: String, trim: true },
    email: { type: String, trim: true, lowercase: true },
    phone: { type: String, required: true, trim: true },
    clientType: { type: String, required: true, enum: ["Individual", "Business"] },
    consultantName: { type: String, required: true, trim: true },
    consultantId: { type: String, trim: true },

    // ✅ NEW FIELDS
    country: { type: String, trim: true },
    industry: { type: String, trim: true, default: "", index: true },
    isInternationalClient: { type: Boolean, default: false, index: true },
    clientRegion: {
      type: String,
      enum: ["Local", "International"],
      default: "Local",
      index: true,
    },
    companyWebsite: { type: String, trim: true },
    socialLinks: { type: [SocialLinkSchema], default: [] },
    location: { type: String, trim: true },
    jobTitle: { type: String, trim: true },
    clientRequirements: { type: String, trim: true },
    briefDescription: { type: String, trim: true },
    createdBy: { type: String, trim: true },
    createdById: { type: String, trim: true },

    // ✅ NEW — how the lead entered the system
    source: {
      type: String,
      enum: ["form", "manual", "import"],
      default: "manual",
      index: true,
    },

  // lib/Inquiry.ts
sourceName: { type: String, trim: true, default: "Website Form" },
    sourceLink: {
      type: String,
      trim: true,
      default: "",
    },

    companyName: { type: String, trim: true },
    designation: { type: String, trim: true },
    requirementType: { type: String, enum: ["Commodity", "Service"] },
    projectTitle: { type: String, trim: true },
    projectGoals: { type: String, trim: true },
    targetAudience: { type: String, trim: true },
    existingWebsite: { type: String, trim: true },
    additionalNotes: { type: String, trim: true },
    commodityType: { type: String, trim: true },
    commodityName: { type: String, trim: true },
    commodityFeatures: [{ type: String, trim: true }],
    commodityDelivery: { type: String, trim: true },
    commodityRefs: { type: String, trim: true },
    serviceType: { type: String, trim: true },
    projectDescription: { type: String, trim: true },
    serviceFeatures: [{ type: String, trim: true }],
    timeline: { type: String, trim: true },
    serviceRefs: { type: String, trim: true },
    logoMessage: { type: String, trim: true },
    likedLogos: { type: String, trim: true },
    logoType: { type: String, trim: true },
    colorPreferences: { type: String, trim: true },
    tagline: { type: String, trim: true },
    competitorBranding: { type: String, trim: true },
    audienceDetail: { type: String, trim: true },
    businessDescription: { type: String, trim: true },
    usp: { type: String, trim: true },
    businessKeywords: { type: String, trim: true },
    referenceWebsites: { type: String, trim: true },
    pagesNeeded: { type: String, trim: true },
    featuresNeeded: { type: String, trim: true },
    websiteGoal: { type: String, trim: true },
    launchDate: { type: String, trim: true },
    additionalSuggestions: { type: String, trim: true },
    brandName: { type: String, trim: true },
    natureOfBusiness: { type: String, trim: true },
    businessActivities: { type: String, trim: true },
    majorClients: { type: String, trim: true },
    countryWiseMarket: { type: String, trim: true },
    targetAudienceFull: { type: String, trim: true },
    businessKeywords50: { type: String, trim: true },
    totalProducts: { type: String, trim: true },
    topRatedProducts: { type: String, trim: true },
    topProductKeywords: { type: String, trim: true },
    importantPageOrProduct: { type: String, trim: true },
    socialMediaCredentials: { type: String, trim: true },
    sampleBanners: { type: String, trim: true },
    sampleBlogs: { type: String, trim: true },
    sampleCopywriting: { type: String, trim: true },
    gscDetails: { type: String, trim: true },
    dynamicUrlRecs: { type: String, trim: true },
    existingSearchSubmissions: { type: String, trim: true },
    relevantLink: { type: String, trim: true },
    communityEngagements: { type: String, trim: true },
    serpPositioning: { type: String, trim: true },
    competitorNamesUrls: { type: String, trim: true },
    preferredContactMethod: { type: String, trim: true },
    preferredContactTime: { type: String, trim: true },
    agreeToTerms: { type: Boolean, required: true, default: false },
    subscribeUpdates: { type: Boolean, default: false },

    assignedTo: { type: String, trim: true, default: "" },
    // Name of the assignee who hasn't updated the status since an admin
    // reassigned this lead to them. Shows in their Fresh Leads until then.
    pendingFor: { type: String, trim: true, default: "" },

    // ✅ UPDATED — added "Select" and "Reached Out", default is "Select"
  status: {
  type: String,
  enum: [
    "Select",          // ✅ must be here
    "Reached Out",     // ✅ must be here
    "Interested",
    "Pending",
    "Call Back",
    "Approved",
    "Not Interested",
  ],
  default: "Select",
},

    // Written before the diary existed; new notes go in `diary`
    notes: { type: String, default: "" },
    diary: { type: [DiaryEntrySchema], default: [] },
    decisionMaker: { type: String, enum: ["", ...DECISION_MAKER_TYPES], default: "" },

    messages: { type: [MessageSchema], default: [] },

    communicationMode: {
      type: String,
      enum: ["Call", "WhatsApp Msg", "WhatsApp Call", "Text Msg", "Email", "Zoom Meeting", "Onsite Meeting"],
    },
    onsiteAddress: { type: String, default: "" },
    auditLogs: [
      {
        action: { type: String, required: true },
        details: { type: String },
        performedBy: { type: String, required: true },
        timestamp: { type: Date, default: Date.now },
        ref: { type: String }, // diary entry this line belongs to
      },
    ],
    submissionLocation: { type: SubmissionLocationSchema, default: {} },

    // ✅ NEW — next scheduled call
    scheduledFollowUp: { type: ScheduledFollowUpSchema, default: null },

    attachments: [
      {
        url: String,
        publicId: String,
        fileName: String,
        fileType: String,
        fileSize: Number,
        uploadedBy: String,
        uploadedAt: Date,
      },
    ],
    leadCreatedAt: { type: Date, default: Date.now },
    followUps: [
      {
        date: Date,
        note: String,
        type: { type: String, enum: ["Call", "Meeting", "Email", "Other"], default: "Call" },
        loggedBy: String,
        loggedAt: { type: Date, default: Date.now },
      },
    ],
  },
  { timestamps: true }
);

// Keeps the every-minute reminder check cheap
InquirySchema.index({ "scheduledFollowUp.date": 1 });


if (process.env.NODE_ENV !== "production") {
  delete (mongoose.models as any).Inquiry;
}

const Inquiry: Model<IInquiry> =
  mongoose.models.Inquiry || mongoose.model<IInquiry>("Inquiry", InquirySchema);

export default Inquiry;