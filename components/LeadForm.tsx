"use client";
import { useMemo, useRef, useState, useEffect } from "react";
import { draftKey,
  InquiryData,
  ServiceCategory,
  ClientType,
  RequirementType,
  CommunicationMode,
  LeadAttachment,
  SocialLink,
  LeadSourceName,
  ScheduledFollowUp,
  isSimpleService,
} from "@/lib/types";
import FileUpload from "@/components/FileUpload";
import IndustrySelect from "./IndustrySelect";

// Deep-ish equality — handles strings, arrays, objects, dates
function isEqual(a: any, b: any): boolean {
  if (a === b) return true;
  if (a == null || b == null) return a == null && b == null;
  if (typeof a !== typeof b) return false;
  if (typeof a !== "object") return a === b;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) {
    if (a.length !== b.length) return false;
    return a.every((v, i) => isEqual(v, b[i]));
  }
  const ka = Object.keys(a).sort();
  const kb = Object.keys(b).sort();
  if (ka.length !== kb.length || ka.join("|") !== kb.join("|")) return false;
  return ka.every((k) => isEqual(a[k], b[k]));
}

const SERVICES: { value: ServiceCategory; label: string; desc: string }[] = [
  { value: "Automation Software", label: "Automation Software", desc: "Bots, integrations, workflow automation" },
  { value: "Web Development",     label: "Web Development",     desc: "Websites, web apps, e-commerce" },
  { value: "Logo Design",         label: "Logo Design",         desc: "Branding, logo, visual identity" },
  { value: "Digital Marketing",   label: "Digital Marketing",   desc: "SEO, ads, social, content" },
  // Simple services: common steps + optional project details only
  { value: "Mobile App Development",     label: "Mobile App Development",     desc: "iOS and Android apps" },
  { value: "Software Development",       label: "Software Development",       desc: "Custom business software" },
  { value: "UI/UX Design",               label: "UI/UX Design",               desc: "Interfaces and user experience" },
  { value: "Social Media Marketing",     label: "Social Media Marketing",     desc: "Campaigns and engagement" },
  { value: "Search Engine Optimization", label: "Search Engine Optimization", desc: "Rankings and organic traffic" },
  { value: "Content Writing",            label: "Content Writing",            desc: "Blogs, web pages, copy" },
  { value: "Data Entry",                 label: "Data Entry",                 desc: "Accurate data handling" },
  { value: "Voice Over Services",        label: "Voice Over Services",        desc: "Ads, videos, e-learning" },
  { value: "Virtual Assistance",         label: "Virtual Assistance",         desc: "Admin and operations support" },
  { value: "Business Solutions",         label: "Business Solutions",         desc: "Process and growth strategy" },
  { value: "Hosting",                    label: "Hosting",                    desc: "Hosting plans and support" },
  { value: "Production Houses",          label: "Production Houses",          desc: "Film, TV and video production" },
  { value: "Other",                      label: "Other",                      desc: "Anything else — describe it" },
];

const CONTACT_METHODS: CommunicationMode[] = [
  "Call", "WhatsApp Msg", "WhatsApp Call", "Text Msg", "Email", "Zoom Meeting", "Onsite Meeting",
];

const SOCIAL_PLATFORMS = [
  "Facebook", "Instagram", "LinkedIn", "Twitter / X", "YouTube", "TikTok", "WhatsApp", "Telegram", "Pinterest", "Snapchat", "Threads", "Reddit", "Other",
];

const COUNTRIES = [
  "Afghanistan", "Albania", "Algeria", "Andorra", "Angola", "Antigua and Barbuda",
  "Argentina", "Armenia", "Australia", "Austria", "Azerbaijan", "Bahamas", "Bahrain",
  "Bangladesh", "Barbados", "Belarus", "Belgium", "Belize", "Benin", "Bhutan",
  "Bolivia", "Bosnia and Herzegovina", "Botswana", "Brazil", "Brunei", "Bulgaria",
  "Burkina Faso", "Burundi", "Cabo Verde", "Cambodia", "Cameroon", "Canada",
  "Central African Republic", "Chad", "Chile", "China", "Colombia", "Comoros",
  "Congo (Congo-Brazzaville)", "Costa Rica", "Croatia", "Cuba", "Cyprus",
  "Czechia (Czech Republic)", "Democratic Republic of the Congo", "Denmark",
  "Djibouti", "Dominica", "Dominican Republic", "Ecuador", "Egypt", "El Salvador",
  "Equatorial Guinea", "Eritrea", "Estonia", "Eswatini", "Ethiopia", "Fiji",
  "Finland", "France", "Gabon", "Gambia", "Georgia", "Germany", "Ghana", "Greece",
  "Grenada", "Guatemala", "Guinea", "Guinea-Bissau", "Guyana", "Haiti", "Honduras",
  "Hungary", "Iceland", "India", "Indonesia", "Iran", "Iraq", "Ireland", "Israel",
  "Italy", "Ivory Coast", "Jamaica", "Japan", "Jordan", "Kazakhstan", "Kenya",
  "Kiribati", "Kuwait", "Kyrgyzstan", "Laos", "Latvia", "Lebanon", "Lesotho",
  "Liberia", "Libya", "Liechtenstein", "Lithuania", "Luxembourg", "Madagascar",
  "Malawi", "Malaysia", "Maldives", "Mali", "Malta", "Marshall Islands",
  "Mauritania", "Mauritius", "Mexico", "Micronesia", "Moldova", "Monaco",
  "Mongolia", "Montenegro", "Morocco", "Mozambique", "Myanmar", "Namibia",
  "Nauru", "Nepal", "Netherlands", "New Zealand", "Nicaragua", "Niger", "Nigeria",
  "North Korea", "North Macedonia", "Norway", "Oman", "Pakistan", "Palau",
  "Palestine", "Panama", "Papua New Guinea", "Paraguay", "Peru", "Philippines",
  "Poland", "Portugal", "Qatar", "Romania", "Russia", "Rwanda", "Saint Kitts and Nevis",
  "Saint Lucia", "Saint Vincent and the Grenadines", "Samoa", "San Marino",
  "Sao Tome and Principe", "Saudi Arabia", "Senegal", "Serbia", "Seychelles",
  "Sierra Leone", "Singapore", "Slovakia", "Slovenia", "Solomon Islands", "Somalia",
  "South Africa", "South Korea", "South Sudan", "Spain", "Sri Lanka", "Sudan",
  "Suriname", "Sweden", "Switzerland", "Syria", "Taiwan", "Tajikistan", "Tanzania",
  "Thailand", "Timor-Leste", "Togo", "Tonga", "Trinidad and Tobago", "Tunisia",
  "Turkey", "Turkmenistan", "Tuvalu", "Uganda", "Ukraine", "United Arab Emirates",
  "United Kingdom", "United States", "Uruguay", "Uzbekistan", "Vanuatu", "Vatican City",
  "Venezuela", "Vietnam", "Yemen", "Zambia", "Zimbabwe",
];

interface Props {
  consultantName: string;
  consultantId: string;
  lockedService?: ServiceCategory;
  leadId?: string;
  initialData?: Partial<InquiryData>;
  onClose: () => void;
  onSaved: (lead: any) => void;
}

type Step = 0 | 1 | 2 | 3 | 4;

async function submitWithIndustryGuard(
  url: string,
  method: "POST" | "PATCH",
  body: Record<string, any>
): Promise<any> {
  const doFetch = (payload: Record<string, any>) =>
    fetch(url, {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then((r) => r.json());

  let json = await doFetch(body);

  if (!json.success && json.needsConfirmation) {
    if (typeof window !== "undefined" && window.confirm(json.error)) {
      if (method === "POST") {
        json = await doFetch({ ...body, forceIndustry: true });
      } else {
        json = await doFetch({
          ...body,
          updates: { ...body.updates, forceIndustry: true },
        });
      }
    } else {
      throw new Error("Cancelled — industry was not added.");
    }
  }

  return json;
}

// ✅ NEW: Safe helper to combine Date and Time into a single local absolute Instant
function getCombinedDateTime(dateStr: string, timeStr: string): Date | null {
  if (!dateStr || !timeStr) return null;
  
  // dateStr is "YYYY-MM-DD", timeStr is "HH:mm"
  const [year, month, day] = dateStr.split("-").map(Number);
  const [hours, minutes] = timeStr.split(":").map(Number);
  
  // Creates a Date in the user's local timezone, avoiding UTC midnight bugs
  return new Date(year, month - 1, day, hours, minutes, 0, 0);
}

const emptySchedule = (): ScheduledFollowUp => ({
  date: "",
  time: "",
  note: "",
  createdBy: "",
  createdAt: "",
  status: "pending",
});

export default function LeadForm({
  consultantName,
  consultantId,
  lockedService,
  leadId,
  initialData,
  onClose,
  onSaved,
}: Props) {
  const isEdit = Boolean(leadId);
  const startingService = lockedService ?? initialData?.serviceCategory;

  // Unsaved work is kept on this device and restored the next time the form opens
  const storageKey = draftKey(consultantId || consultantName, leadId);
  const [draft] = useState<any>(() => {
    try {
      return JSON.parse(localStorage.getItem(storageKey) || "null");
    } catch {
      return null;
    }
  });
  const [restored, setRestored] = useState(!!draft);

  const [serviceCategory, setServiceCategory] = useState<ServiceCategory | undefined>(startingService ?? draft?.serviceCategory);
  const [step, setStep] = useState<Step>(draft?.step ?? (startingService ? 1 : 0));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  const [baseData] = useState<Partial<InquiryData>>(() => ({
    clientType: "Business",
    consultantName,
    agreeToTerms: true,
    subscribeUpdates: false,
    country: "Pakistan",
    leadCreatedAt: initialData?.leadCreatedAt || new Date().toISOString(),
    socialLinks: initialData?.socialLinks || [],
    sourceName: (initialData?.sourceName as string) || "Website Form",
    sourceLink: initialData?.sourceLink || "",
    scheduledFollowUp: initialData?.scheduledFollowUp || undefined,
    ...initialData,
  }));
  // The draft holds only changed fields, so other people's newer edits are kept
  const [data, setData] = useState<Partial<InquiryData>>(() => ({ ...baseData, ...draft?.data }));

  const [industry, setIndustryState] = useState<string>(
    draft?.industry ?? ((initialData as any)?.industry || "")
  );

  // The date input works in local YYYY-MM-DD, so convert the stored instant first
  const [initialSchedule] = useState<ScheduledFollowUp>(() => {
    const s = initialData?.scheduledFollowUp;
    if (!s?.date) return emptySchedule();
    const d = new Date(s.date);
    const pad = (n: number) => String(n).padStart(2, "0");
    return { ...s, date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}` };
  });
  const [schedule, setSchedule] = useState<ScheduledFollowUp>(draft?.schedule ?? initialSchedule);
  const scheduleChanged =
    schedule.date !== initialSchedule.date ||
    schedule.time !== initialSchedule.time ||
    (schedule.note || "") !== (initialSchedule.note || "");

  const [attachments, setAttachments] = useState<LeadAttachment[]>(
    () => draft?.attachments ?? (initialData?.attachments as LeadAttachment[] | undefined) ?? []
  );

  useEffect(() => {
    const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
    const changed = Object.fromEntries(
      Object.entries(data).filter(([k, v]) => k !== "scheduledFollowUp" && differs(v, (baseData as any)[k]))
    );
    const next: Record<string, unknown> = {};
    if (Object.keys(changed).length) next.data = changed;
    if (industry !== ((initialData as any)?.industry || "")) next.industry = industry;
    if (differs(schedule, initialSchedule)) next.schedule = schedule;
    if (differs(attachments, initialData?.attachments ?? [])) next.attachments = attachments;
    try {
      if (Object.keys(next).length) {
        localStorage.setItem(storageKey, JSON.stringify({ ...next, serviceCategory, step }));
      } else {
        localStorage.removeItem(storageKey);
      }
    } catch {} // storage full or blocked: the form still works, just without a draft
  }, [data, industry, schedule, attachments, serviceCategory, step, baseData, initialSchedule, initialData, storageKey]);

  const clearDraft = () => {
    try {
      localStorage.removeItem(storageKey);
    } catch {}
  };

  const discardDraft = () => {
    clearDraft();
    setData(baseData);
    setIndustryState((initialData as any)?.industry || "");
    setSchedule(initialSchedule);
    setAttachments((initialData?.attachments as LeadAttachment[] | undefined) ?? []);
    setServiceCategory(startingService);
    setStep(startingService ? 1 : 0);
    setRestored(false);
  };

  const set = <K extends keyof InquiryData>(k: K, v: InquiryData[K]) =>
    setData((d) => ({ ...d, [k]: v }));

  const setIndustry = (v: string) => {
    setIndustryState(v);
    setData((d) => ({ ...d, industry: v } as Partial<InquiryData>));
  };

  const setScheduleField = <K extends keyof ScheduledFollowUp>(
    k: K,
    v: ScheduledFollowUp[K]
  ) => {
    setSchedule((s) => {
      const next = { ...s, [k]: v };
      setData((d) => ({ ...d, scheduledFollowUp: next } as Partial<InquiryData>));
      return next;
    });
  };

  const stepErrors = useMemo(() => {
    const e: Record<string, string> = {};
    if (step >= 1) {
      if (!data.companyName?.trim()) e.companyName = "Required";
      if (data.email?.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(data.email)) {
        e.email = "Invalid email";
      }
      if (!data.phone?.trim()) e.phone = "Required";
      else if (!/^[+\d][\d\s\-()]{5,}$/.test(data.phone)) e.phone = "Invalid phone";
      if (!data.country?.trim()) e.country = "Required";
      if (!data.sourceName?.trim()) e.sourceName = "Required";
      if (data.sourceLink?.trim() && !/^https?:\/\/.+/i.test(data.sourceLink.trim())) {
        e.sourceLink = "Must start with http:// or https://";
      }
    }
    
    // ✅ FIX: Properly combine Date + Time before validating
    if (scheduleChanged && (schedule.date || schedule.time || schedule.note)) {
      if (!schedule.date) {
        e["schedule.date"] = "Date is required";
      } else if (!schedule.time) {
        e["schedule.time"] = "Time is required";
      } else {
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(schedule.time)) {
          e["schedule.time"] = "Use HH:mm (24h)";
        } else {
          const combined = getCombinedDateTime(
            schedule.date.split("T")[0], 
            schedule.time
          );
          if (!combined) {
            e["schedule.date"] = "Invalid date/time";
          } else if (combined.getTime() <= Date.now()) {
            e["schedule.date"] = "Must be in the future";
          }
        }
      }
    }
    return e;
  }, [data, step, schedule, scheduleChanged]);
  
  const canAdvance = Object.keys(stepErrors).length === 0;

  const submit = async () => {
    setErr("");
    if (!navigator.onLine) {
      setErr("You're offline. Your draft is saved on this device; press save again once you're back online.");
      return;
    }
    setSaving(true);
    try {
      const LOCAL_COUNTRY = "Pakistan";
      const isInternationalClient =
        !!data.country &&
        data.country.trim() !== "" &&
        data.country.trim() !== LOCAL_COUNTRY;

      // ✅ FIX: Build the exact absolute instant to send to the server
      const hasSchedule = !!schedule.date && !!schedule.time;
      const schedulePayload = hasSchedule
        ? {
            date: getCombinedDateTime(
              schedule.date.split("T")[0], 
              schedule.time
            )!.toISOString(),
            time: schedule.time,
            note: schedule.note || "",
          }
        : undefined;

      if (isEdit && initialData) {
        const updates: Record<string, any> = {};

        const fieldsToCheck = Object.keys(data).filter(
          (k) =>
            ![
              "_id", "__v", "createdAt", "updatedAt", "auditLogs",
              "messages", "attachments", "submissionLocation", "followUps",
              "createdBy", "createdById", "consultantId", "consultantName",
              "status", "notes", "diary", "decisionMaker", "assignedTo", "leadCreatedAt",
              "isInternationalClient", "clientRegion",
              "scheduledFollowUp", // handled separately below
            ].includes(k)
        );

        for (const key of fieldsToCheck) {
          const next = (data as any)[key];
          const prev = (initialData as any)[key];
          if (!isEqual(next, prev)) {
            updates[key] = next;
          }
        }

        if (
          industry.trim() !== "" &&
          industry.trim() !== ((initialData as any)?.industry || "").trim()
        ) {
          updates.industry = industry.trim();
        }

        // ✅ FIX: Correctly diff the schedule
        if (schedulePayload) {
          const changed = scheduleChanged;
          if (changed) {
            updates.scheduledFollowUp = schedulePayload;
          }
        } else if (
          initialData.scheduledFollowUp &&
          !schedule.date &&
          !schedule.time
        ) {
          // User cleared the schedule → send null
          updates.scheduledFollowUp = null;
        }

        if (serviceCategory && serviceCategory !== initialData.serviceCategory) {
          updates.serviceCategory = serviceCategory;
        }

        if (updates.country !== undefined) {
          updates.isInternationalClient = isInternationalClient;
          updates.clientRegion = isInternationalClient ? "International" : "Local";
        }

        if (
          data.leadCreatedAt &&
          initialData.leadCreatedAt &&
          data.leadCreatedAt !== initialData.leadCreatedAt
        ) {
          updates.leadCreatedAt = data.leadCreatedAt;
        }

        const prevIds = (initialData.attachments || [])
          .map((a: any) => a?.publicId)
          .filter(Boolean)
          .sort()
          .join("|");
        const nextIds = (attachments || [])
          .map((a: any) => a?.publicId)
          .filter(Boolean)
          .sort()
          .join("|");
        if (prevIds !== nextIds) {
          updates.attachments = attachments;
        }

        if (Object.keys(updates).length === 0) {
          clearDraft();
          onClose();
          return;
        }

        const json = await submitWithIndustryGuard(
          "/api/admin/inquiries",
          "PATCH",
          { id: leadId, updates }
        );

        if (!json.success) throw new Error(json.error || "Failed to save lead");
        clearDraft();
        onSaved(json.inquiry);
        onClose();
        return;
      }

      // Create mode
      const body: Record<string, any> = {
        ...data,
        industry: industry.trim(),
        country: data.country?.trim() || "",
        attachments,
        serviceCategory,
        isInternationalClient,
        clientRegion: isInternationalClient ? "International" : "Local",
        consultantName,
        consultantId,
        createdBy: consultantName,
        createdById: consultantId,
        sourceName: data.sourceName,
        sourceLink: (data.sourceLink || "").trim(),
      };
      
      if (schedulePayload) body.scheduledFollowUp = schedulePayload;

      const json = await submitWithIndustryGuard(
        "/api/admin/inquiries",
        "POST",
        body
      );

      if (!json.success) throw new Error(json.error || "Failed to save lead");
      clearDraft();
      onSaved(json.inquiry);
      onClose();
    } catch (e: any) {
      // fetch throws TypeError when the network fails
      setErr(
        e instanceof TypeError
          ? "Couldn't reach the server. Your draft is saved on this device. Check the leads list before saving again."
          : e.message
      );
    } finally {
      setSaving(false);
    }
  };

  // Simple services skip the attachments step (3):
  // Service → Client → Project details (optional) → Review. Attachments move into Review.
  const isSimple = isSimpleService(serviceCategory);
  const totalSteps = (isSimple ? 4 : 5) - (startingService ? 1 : 0);
  const visibleStep = (isSimple && step >= 3 ? 3 : step) + 1 - (startingService ? 1 : 0);
  const goNext = () => setStep((s) => (isSimple && s >= 2 ? 4 : s + 1) as Step);
  const goBack = () => setStep((s) => (isSimple && s >= 3 ? 2 : s - 1) as Step);

  const progress = useMemo(() => {
    return Math.round((Math.max(visibleStep, 1) / totalSteps) * 100);
  }, [visibleStep, totalSteps]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-6" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-stone-950/60 backdrop-blur-sm" aria-hidden="true" />

      <div className="relative w-full sm:max-w-3xl bg-white sm:rounded-2xl rounded-t-2xl shadow-2xl overflow-hidden flex flex-col max-h-[95vh] sm:max-h-[94vh] ring-1 ring-stone-900/5">
        {/* Header */}
        <div className="relative bg-linear-to-br from-indigo-600 via-indigo-600 to-violet-600 px-4 sm:px-6 pt-5 sm:pt-6 pb-4 sm:pb-5 text-white shrink-0">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[10px] sm:text-[11px] font-bold uppercase tracking-widest text-indigo-200">
                {isEdit ? "Edit Lead" : "New Lead"} · Step {Math.max(visibleStep, 1)} of {totalSteps}
              </p>
              <h2 className="text-lg sm:text-2xl font-semibold mt-0.5 truncate">
                {step === 0 ? "What service is this for?" : step === 1 ? "Client details" : step === 2 ? "Project details" : step === 3 ? "Extra content" : "Review & submit"}
              </h2>
              <p className="text-xs sm:text-sm text-indigo-100 mt-1 truncate">
                {serviceCategory ? `${serviceCategory} · ${data.consultantName || consultantName}` : "Pick a category to begin."}
              </p>
            </div>
            <button onClick={onClose} aria-label="Close" className="shrink-0 rounded-full p-2 hover:bg-white/15 transition-colors">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>
          </div>
          <div className="mt-4 h-1.5 bg-white/20 rounded-full overflow-hidden">
            <div className="h-full bg-white rounded-full transition-all duration-500 ease-out" style={{ width: `${progress}%` }} />
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6">
          {restored && (
            <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs text-indigo-900">
              <span>Your unsaved draft has been restored.</span>
              <button type="button" onClick={discardDraft} className="shrink-0 font-semibold underline">Discard draft</button>
            </div>
          )}
          {step === 0 && <StepService value={serviceCategory} onChange={(s) => { setServiceCategory(s); setStep(1); }} />}
          {step === 1 && <StepClient data={data} set={set} errors={stepErrors} industry={industry} setIndustry={setIndustry} />}
          {step === 2 && serviceCategory && <StepServiceDetails service={serviceCategory} data={data} set={set} />}
          {(step === 3 || (step === 4 && isSimple)) && <StepAttachments value={attachments} onChange={setAttachments} />}
          {step === 4 && isSimple && <div className="h-6" />}
          {step === 4 && (
            <StepReview
              data={data}
              service={serviceCategory}
              consultantName={data.consultantName || consultantName}
              set={set}
              attachments={attachments}
              schedule={schedule}
              setScheduleField={setScheduleField}
              errors={stepErrors}
            />
          )}
        </div>

        {/* Footer */}
        <div className="shrink-0 border-t border-stone-200 bg-stone-50 px-4 sm:px-6 py-3 sm:py-4">
          {err && <div className="mb-3 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-lg px-3 py-2">{err}</div>}
          <div className="flex items-center justify-between gap-2">
            <button onClick={() => { if (step === 0) onClose(); else goBack(); }} className="px-3 sm:px-4 py-2 text-sm font-semibold text-stone-700 hover:text-stone-900 rounded-lg hover:bg-stone-200/60 transition-colors">
              {step === 0 ? "Cancel" : "← Back"}
            </button>
            <div className="flex items-center gap-2">
              {step < 4 && (
                <button onClick={goNext} disabled={step === 1 && !canAdvance} className="px-4 sm:px-5 py-2.5 rounded-lg bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors">
                  Continue →
                </button>
              )}
              {step === 4 && (
                <button onClick={submit} disabled={saving || !canAdvance} className="px-4 sm:px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-semibold disabled:opacity-50 transition-colors flex items-center gap-2">
                  {saving && <span className="w-3.5 h-3.5 border-2 border-white/40 border-t-white rounded-full animate-spin" />}
                  {saving ? "Saving…" : isEdit ? "Save Changes" : "Create Lead"}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Step 0 ─────────────── */
function StepService({ value, onChange }: { value?: ServiceCategory; onChange: (s: ServiceCategory) => void }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      {SERVICES.map((s) => {
        const active = value === s.value;
        return (
          <button key={s.value} onClick={() => onChange(s.value)} className={`group relative text-left p-5 rounded-xl border-2 transition-all duration-200 ${active ? "border-indigo-600 bg-indigo-50/60 shadow-sm" : "border-stone-200 hover:border-indigo-400 hover:bg-indigo-50/30"}`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="font-semibold text-stone-900 text-sm">{s.label}</p>
                <p className="text-xs text-stone-500 mt-1 leading-relaxed">{s.desc}</p>
              </div>
              <span className={`shrink-0 w-5 h-5 rounded-full border-2 flex items-center justify-center ${active ? "border-indigo-600 bg-indigo-600" : "border-stone-300 group-hover:border-indigo-400"}`}>
                {active && <svg className="w-3 h-3 text-white" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
              </span>
            </div>
          </button>
        );
      })}
    </div>
  );
}

/* ─────────────── Step 1 ─────────────── */
function StepClient({ data, set, errors, industry, setIndustry }: any) {
  return (
    <div className="space-y-5">
      <SectionHeader title="Client information" subtitle="Basic details so we can reach them." />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Full name">
          <TextInput value={data.fullName || ""} onChange={(v: string) => set("fullName", v)} placeholder="Jane Doe" autoFocus />
        </Field>
        <Field label="Client type" required>
          <Select value={data.clientType || "Business"} onChange={(v: string ) => set("clientType", v as ClientType)} options={[{ value: "Individual", label: "Individual" }, { value: "Business", label: "Business" }]} />
        </Field>
        <Field label="Email" error={errors.email}>
          <TextInput type="email" value={data.email || ""} onChange={(v: string) => set("email", v)} placeholder="jane@company.com" />
        </Field>
        <Field label="Phone" required error={errors.phone}>
          <TextInput type="tel" value={data.phone || ""} onChange={(v: string) => set("phone", v)} placeholder="+1 555 123 4567" />
        </Field>
        <Field label="Country" required error={errors.country}>
          <SearchableSelect value={data.country || ""} onChange={(v: string) => set("country", v)} options={COUNTRIES} placeholder="Search country…" />
          {data.country && data.country !== "Pakistan" && (
            <p className="mt-1 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-1 inline-flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500" /> Will be tagged as <strong>International Client</strong>
            </p>
          )}
        </Field>
        <Field label="Location (City / Region)">
          <TextInput value={data.location || ""} onChange={(v: string) => set("location", v)} placeholder="e.g. Karachi, Sindh" />
        </Field>
        <Field label="Company name required" required error={errors.companyName}>
          <TextInput value={data.companyName || ""} onChange={(v: string) => set("companyName", v)} placeholder="Acme Inc. " />
        </Field>
        <div className="sm:col-span-2">
          <IndustrySelect value={industry} onChange={(v: string) => setIndustry(v)} />
        </div>
        <Field label="Job Title">
          <TextInput value={data.jobTitle || ""} onChange={(v: string) => set("jobTitle", v)} placeholder="e.g. Marketing Manager" />
        </Field>
        <Field label="Designation">
          <TextInput value={data.designation || ""} onChange={(v: string) => set("designation", v)} placeholder="Marketing Head" />
        </Field>
        <Field label="Company Website">
          <TextInput type="url" value={data.companyWebsite || ""} onChange={(v: string) => set("companyWebsite", v)} placeholder="https://company.com" />
        </Field>
        <Field label="Lead Created" required>
          <input type="datetime-local" value={toDatetimeLocal(data.leadCreatedAt)} onChange={(e) => set("leadCreatedAt", new Date(e.target.value).toISOString())} className={`${inputBase} border-stone-300 hover:border-stone-400`} />
        </Field>
        <Field label="Lead source" required error={errors.sourceName}>
          <input list="lead-source-suggestions" value={data.sourceName || ""} onChange={(e) => set("sourceName", e.target.value)} placeholder="e.g. Facebook, Referral, Trade Show 2025…" className={`${inputBase} border-stone-300 hover:border-stone-400`} />
        </Field>
        <Field label="Source link" error={errors.sourceLink}>
          <TextInput type="url" value={data.sourceLink || ""} onChange={(v: string) => set("sourceLink", v)} placeholder="https://… (optional)" />
        </Field>
      </div>
      <div>
        <SectionHeader title="Social Links" subtitle="Add platform names and their URLs (if no website)." />
        <div className="mt-3">
          <SocialLinksInput value={data.socialLinks} onChange={(v: SocialLink[]) => set("socialLinks", v)} />
        </div>
      </div>
      <div>
        <SectionHeader title="Client Requirements" subtitle="What does the client need?" />
        <div className="mt-3">
          <Field label="Requirements description">
            <TextArea value={data.clientRequirements || ""} onChange={(v: string) => set("clientRequirements", v)} placeholder="Describe what the client is looking for…" rows={4} />
          </Field>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Step 2 ─────────────── */
function StepServiceDetails({ service, data, set }: any) {
  if (service === "Automation Software") return <AutomationFields data={data} set={set} />;
  if (service === "Web Development")     return <WebDevFields data={data} set={set} />;
  if (service === "Logo Design")         return <LogoFields data={data} set={set} />;
  if (service === "Digital Marketing")   return <MarketingFields data={data} set={set} />;
  if (isSimpleService(service))          return <SimpleProjectFields data={data} set={set} />;
  return null;
}

/** Project details for the simple services (Mobile App, SEO, Hosting, Other…) */
function SimpleProjectFields({ data, set }: any) {
  return (
    <div className="space-y-4">
      <SectionHeader title="Project details" subtitle="Help us understand the client's vision." />
      <Field label="Project title">
        <TextInput value={data.projectTitle || ""} onChange={(v: string) => set("projectTitle", v)} placeholder="e.g. Company mobile app" />
      </Field>
      <Field label="Project goals">
        <TextArea value={data.projectGoals || ""} onChange={(v: string) => set("projectGoals", v)} placeholder="What does the client want to achieve with this project?" />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label="Number Of Users">
          <TextInput value={data.targetAudience || ""} onChange={(v: string) => set("targetAudience", v.replace(/[^0-9]/g, ""))} placeholder="Enter number of users" />
        </Field>
        <Field label="Existing website">
          <TextInput value={data.existingWebsite || ""} onChange={(v: string) => set("existingWebsite", v)} placeholder="https://…" />
        </Field>
      </div>
      <Field label="Additional notes">
        <TextArea value={data.additionalNotes || ""} onChange={(v: string) => set("additionalNotes", v)} placeholder="Anything else the team should know?" />
      </Field>
    </div>
  );
}

function toDatetimeLocal(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function toDateLocal(iso?: string) {
  if (!iso) return "";
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function FeaturesInput({ value, onChange, placeholder }: any) {
  const [text, setText] = useState(() => (value || []).join(", "));
  const isFocused = useRef(false);

  useEffect(() => {
    if (!isFocused.current) {
      setText((value || []).join(", "));
    }
  }, [value]);

  return (
    <TextInput value={text} onFocus={() => { isFocused.current = true; }} onChange={(v: string) => { setText(v); onChange(v.split(",").map((s) => s.trim()).filter(Boolean)); }} onBlur={() => { isFocused.current = false; const cleaned = text.split(",").map((s: string ) => s.trim()).filter(Boolean).join(", "); setText(cleaned); onChange(text.split(",").map((s: string ) => s.trim()).filter(Boolean)); }} placeholder={placeholder} />
  );
}

function AutomationFields({ data, set }: any) {
  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title="Project overview" subtitle="What's the requirement?" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Requirement type">
            <Select value={data.requirementType || ""} onChange={(v: string ) => set("requirementType", (v || undefined) as RequirementType)} options={[{ value: "", label: "Select…" }, { value: "Commodity", label: "Commodity" }, { value: "Service", label: "Service" }]} />
          </Field>
          <Field label="Project title">
            <TextInput value={data.projectTitle || ""} onChange={(v: string) => set("projectTitle", v)} placeholder="e.g. Invoice automation bot" />
          </Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label="Project goals">
            <TextArea value={data.projectGoals || ""} onChange={(v: string) => set("projectGoals", v)} placeholder="What should this automation achieve?" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Number Of Users">
              <TextInput value={data.targetAudience || ""} onChange={(v: string) => set("targetAudience", v.replace(/[^0-9]/g, ""))} placeholder="Enter number of users" />
            </Field>
            <Field label="Existing website">
              <TextInput value={data.existingWebsite || ""} onChange={(v: string) => set("existingWebsite", v)} placeholder="https://…" />
            </Field>
          </div>
        </div>
      </div>
      {data.requirementType === "Commodity" && (
        <div>
          <SectionHeader title="Commodity details" />
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Commodity type">
              <TextInput value={data.commodityType || ""} onChange={(v: string) => set("commodityType", v)} />
            </Field>
            <Field label="Commodity name">
              <TextInput value={data.commodityName || ""} onChange={(v: string) => set("commodityName", v)} />
            </Field>
          </div>
          <div className="mt-4 space-y-4">
            <Field label="Features (comma separated)">
              <FeaturesInput value={data.commodityFeatures} onChange={(v: string[]) => set("commodityFeatures", v)} placeholder="Feature A, Feature B, Feature C" />
            </Field>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Delivery terms">
                <TextInput value={data.commodityDelivery || ""} onChange={(v: string) => set("commodityDelivery", v)} />
              </Field>
              <Field label="References">
                <TextInput value={data.commodityRefs || ""} onChange={(v: string) => set("commodityRefs", v)} />
              </Field>
            </div>
          </div>
        </div>
      )}
      {data.requirementType === "Service" && (
        <div>
          <SectionHeader title="Service details" />
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Service type">
              <TextInput value={data.serviceType || ""} onChange={(v: string) => set("serviceType", v)} />
            </Field>
            <Field label="Timeline">
              <TextInput value={data.timeline || ""} onChange={(v: string) => set("timeline", v)} placeholder="e.g. 4 weeks" />
            </Field>
          </div>
          <div className="mt-4 space-y-4">
            <Field label="Project description">
              <TextArea value={data.projectDescription || ""} onChange={(v: string) => set("projectDescription", v)} />
            </Field>
            <Field label="Service features (comma separated)">
              <FeaturesInput value={data.serviceFeatures} onChange={(v: string[]) => set("serviceFeatures", v)} />
            </Field>
            <Field label="References">
              <TextInput value={data.serviceRefs || ""} onChange={(v: string) => set("serviceRefs", v)} />
            </Field>
          </div>
        </div>
      )}
    </div>
  );
}

function WebDevFields({ data, set }: any) {
  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title="Project" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Project title">
            <TextInput value={data.projectTitle || ""} onChange={(v: string) => set("projectTitle", v)} />
          </Field>
          <Field label="Existing website">
            <TextInput value={data.existingWebsite || ""} onChange={(v: string) => set("existingWebsite", v)} placeholder="https://…" />
          </Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label="Project goals">
            <TextArea value={data.projectGoals || ""} onChange={(v: string) => set("projectGoals", v)} />
          </Field>
          <Field label="Number Of Users">
            <TextInput value={data.targetAudience || ""} onChange={(v: string) => set("targetAudience", v.replace(/[^0-9]/g, ""))} placeholder="Enter number of users" />
          </Field>
        </div>
      </div>
      <div>
        <SectionHeader title="Website details" />
        <div className="mt-4 space-y-4">
          <Field label="Pages needed">
            <TextInput value={data.pagesNeeded || ""} onChange={(v: string) => set("pagesNeeded", v)} placeholder="Home, About, Services, Contact…" />
          </Field>
          <Field label="Features needed">
            <TextInput value={data.featuresNeeded || ""} onChange={(v: string) => set("featuresNeeded", v)} placeholder="CMS, e-commerce, blog…" />
          </Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Website goal">
              <TextInput value={data.websiteGoal || ""} onChange={(v: string) => set("websiteGoal", v)} />
            </Field>
            <Field label="Launch date">
              <DateInput value={data.launchDate || ""} onChange={(v: string) => set("launchDate", v)} />
            </Field>
          </div>
          <Field label="Reference websites">
            <TextInput value={data.referenceWebsites || ""} onChange={(v: string) => set("referenceWebsites", v)} />
          </Field>
          <Field label="Additional suggestions">
            <TextArea value={data.additionalSuggestions || ""} onChange={(v: string) => set("additionalSuggestions", v)} />
          </Field>
        </div>
      </div>
    </div>
  );
}

function LogoFields({ data, set }: any) {
  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title="Brand" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Brand name"><TextInput value={data.brandName || ""} onChange={(v: string) => set("brandName", v)} /></Field>
          <Field label="Tagline"><TextInput value={data.tagline || ""} onChange={(v: string) => set("tagline", v)} /></Field>
          <Field label="Nature of business"><TextInput value={data.natureOfBusiness || ""} onChange={(v: string) => set("natureOfBusiness", v)} /></Field>
          <Field label="Logo type"><TextInput value={data.logoType || ""} onChange={(v: string) => set("logoType", v)} placeholder="Wordmark, icon, combination…" /></Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label="Business description"><TextArea value={data.businessDescription || ""} onChange={(v: string) => set("businessDescription", v)} /></Field>
          <Field label="USP"><TextInput value={data.usp || ""} onChange={(v: string) => set("usp", v)} placeholder="What makes them unique?" /></Field>
        </div>
      </div>
      <div>
        <SectionHeader title="Design preferences" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Color preferences"><TextInput value={data.colorPreferences || ""} onChange={(v: string) => set("colorPreferences", v)} placeholder="Blue, gold, minimal…" /></Field>
          <Field label="Liked logos"><TextInput value={data.likedLogos || ""} onChange={(v: string) => set("likedLogos", v)} /></Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label="Competitor branding"><TextInput value={data.competitorBranding || ""} onChange={(v: string) => set("competitorBranding", v)} /></Field>
          <Field label="Audience detail"><TextInput value={data.audienceDetail || ""} onChange={(v: string) => set("audienceDetail", v)} /></Field>
          <Field label="Logo message"><TextArea value={data.logoMessage || ""} onChange={(v: string) => set("logoMessage", v)} /></Field>
        </div>
      </div>
    </div>
  );
}

function MarketingFields({ data, set }: any) {
  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title="Business" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Brand name"><TextInput value={data.brandName || ""} onChange={(v: string) => set("brandName", v)} /></Field>
          <Field label="Nature of business"><TextInput value={data.natureOfBusiness || ""} onChange={(v: string) => set("natureOfBusiness", v)} /></Field>
        </div>
        <div className="mt-4 space-y-4">
          <Field label="Business activities"><TextArea value={data.businessActivities || ""} onChange={(v: string) => set("businessActivities", v)} /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Major clients"><TextInput value={data.majorClients || ""} onChange={(v: string) => set("majorClients", v)} /></Field>
            <Field label="Country-wise market"><TextInput value={data.countryWiseMarket || ""} onChange={(v: string) => set("countryWiseMarket", v)} /></Field>
          </div>
          <Field label="Target audience (full)"><TextArea value={data.targetAudienceFull || ""} onChange={(v: string) => set("targetAudienceFull", v)} /></Field>
          <Field label="Business keywords (up to 50)"><TextArea value={data.businessKeywords50 || ""} onChange={(v: string) => set("businessKeywords50", v)} /></Field>
        </div>
      </div>
      <div>
        <SectionHeader title="Products" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Total products"><NumberInput value={data.totalProducts || ""} onChange={(v: string) => set("totalProducts", v)} min={0} step={1} placeholder="e.g. 120" /></Field>
          <Field label="Top-rated products"><NumberInput value={data.topRatedProducts || ""} onChange={(v: string) => set("topRatedProducts", v)} min={0} step={1} /></Field>
          <Field label="Top product keywords"><TextInput value={data.topProductKeywords || ""} onChange={(v: string) => set("topProductKeywords", v)} /></Field>
          <Field label="Important page / product"><TextInput value={data.importantPageOrProduct || ""} onChange={(v: string) => set("importantPageOrProduct", v)} /></Field>
        </div>
      </div>
      <div>
        <SectionHeader title="Assets & credentials" />
        <div className="mt-4 space-y-4">
          <Field label="Social media credentials"><TextArea value={data.socialMediaCredentials || ""} onChange={(v: string) => set("socialMediaCredentials", v)} /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Sample banners"><TextInput value={data.sampleBanners || ""} onChange={(v: string) => set("sampleBanners", v)} /></Field>
            <Field label="Sample blogs"><TextInput value={data.sampleBlogs || ""} onChange={(v: string) => set("sampleBlogs", v)} /></Field>
            <Field label="Sample copywriting"><TextInput value={data.sampleCopywriting || ""} onChange={(v: string) => set("sampleCopywriting", v)} /></Field>
            <Field label="GSC details"><TextInput value={data.gscDetails || ""} onChange={(v: string) => set("gscDetails", v)} /></Field>
          </div>
        </div>
      </div>
      <div>
        <SectionHeader title="SEO & links" />
        <div className="mt-4 space-y-4">
          <Field label="Dynamic URL recommendations"><TextInput value={data.dynamicUrlRecs || ""} onChange={(v: string) => set("dynamicUrlRecs", v)} /></Field>
          <Field label="Existing search submissions"><TextInput value={data.existingSearchSubmissions || ""} onChange={(v: string) => set("existingSearchSubmissions", v)} /></Field>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Field label="Relevant links"><TextInput value={data.relevantLink || ""} onChange={(v: string) => set("relevantLink", v)} /></Field>
            <Field label="Community engagements"><TextInput value={data.communityEngagements || ""} onChange={(v: string) => set("communityEngagements", v)} /></Field>
            <Field label="SERP positioning"><TextInput value={data.serpPositioning || ""} onChange={(v: string) => set("serpPositioning", v)} /></Field>
          </div>
          <Field label="Competitor names / URLs"><TextArea value={data.competitorNamesUrls || ""} onChange={(v: string) => set("competitorNamesUrls", v)} /></Field>
        </div>
      </div>
    </div>
  );
}

/* ─────────────── Step 3 — Attachments ─────────────── */
function StepAttachments({ value, onChange }: any) {
  return (
    <div className="space-y-5">
      <SectionHeader title="Extra content" subtitle="Attach PDFs, Word docs, or spreadsheets related to this lead." />
      <FileUpload attachments={value} onChange={onChange} />
    </div>
  );
}

/* ─────────────── Step 4 — Review ─────────────── */
function StepReview({ data, service, consultantName, set, attachments, schedule, setScheduleField, errors }: any) {
  return (
    <div className="space-y-6">
      <div>
        <SectionHeader title="Contact preferences" subtitle="How should we reach them?" />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Preferred contact method">
            <Select value={data.preferredContactMethod || ""} onChange={(v: string ) => set("preferredContactMethod", v)} options={[{ value: "", label: "Select…" }, ...CONTACT_METHODS.map((m) => ({ value: m, label: m }))]} />
          </Field>
          <Field label="Preferred contact time">
            <TextInput value={data.preferredContactTime || ""} onChange={(v: string) => set("preferredContactTime", v)} placeholder="e.g. 10am–4pm IST" />
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Additional notes">
            <TextArea value={data.additionalNotes || ""} onChange={(v: string) => set("additionalNotes", v)} placeholder="Anything else the team should know?" />
          </Field>
        </div>
      </div>

      {/* ✅ FIX: Only store the bare YYYY-MM-DD in the date state so the input doesn't break */}
      <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-5">
        <SectionHeader title="Schedule next follow-up" subtitle="Optional — set a future date & time to call this lead back." />
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-3 gap-4">
          <Field label="Date" error={errors["schedule.date"]}>
            <input
              type="date"
              min={new Date().toISOString().slice(0, 10)}
              value={schedule.date ? schedule.date.split("T")[0] : ""}
              onChange={(e) => setScheduleField("date", e.target.value)}
              className={`${inputBase} border-stone-300 hover:border-stone-400`}
            />
          </Field>
          <Field label="Time (24h)" error={errors["schedule.time"]}>
            <input
              type="time"
              value={schedule.time || ""}
              onChange={(e) => setScheduleField("time", e.target.value)}
              className={`${inputBase} border-stone-300 hover:border-stone-400`}
            />
          </Field>
          <Field label="Note (optional)">
            <TextInput value={schedule.note || ""} onChange={(v: string) => setScheduleField("note", v)} placeholder="e.g. Discuss pricing" />
          </Field>
        </div>
        {(schedule.date || schedule.time) && (
          <button
            type="button"
            onClick={() => {
              setScheduleField("date", "");
              setScheduleField("time", "");
              setScheduleField("note", "");
            }}
            className="mt-3 text-xs font-semibold text-rose-600 hover:text-rose-700"
          >
            Clear schedule
          </button>
        )}
      </div>

      <div className="rounded-xl border border-stone-200 bg-stone-50/60 p-5">
        <SectionHeader title="Review" subtitle="Confirm before saving." />
        <dl className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
          <Summary label="Service" value={service || "—"} />
          <Summary label="Created by" value={consultantName} highlight />
          <Summary label="Client" value={data.fullName || "—"} />
          <Summary label="Type" value={data.clientType || "—"} />
          <Summary label="Email" value={data.email || "—"} />
          <Summary label="Phone" value={data.phone || "—"} />
          <Summary label="Country" value={data.country || "—"} />
          <Summary label="Location" value={data.location || "—"} />
          <Summary label="Company" value={data.companyName || "—"} />
          <Summary label="Industry" value={(data as any).industry || "—"} />
          <Summary label="Job Title" value={data.jobTitle || "—"} />
          <Summary label="Designation" value={data.designation || "—"} />
          <Summary label="Website" value={data.companyWebsite || "—"} />
          <Summary label="Lead source" value={data.sourceName || "—"} />
          <Summary label="Source link" value={data.sourceLink || "—"} />
          <Summary
            label="Next follow-up"
            value={
              schedule.date && schedule.time
                ? `${new Date(schedule.date).toLocaleDateString()} · ${schedule.time}` + (schedule.note ? ` · ${schedule.note}` : "")
                : "—"
            }
          />
          <div className="flex flex-col">
            <dt className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">Social Links</dt>
            <dd className="mt-0.5 text-stone-800">
              {data.socialLinks && data.socialLinks.length > 0 ? (
                <ul className="space-y-0.5">
                  {data.socialLinks.map((l: any, i: number) => (
                    <li key={i} className="text-sm"><span className="font-medium">{l.name || "—"}:</span> <span className="break-all">{l.url || "—"}</span></li>
                  ))}
                </ul>
              ) : ("—")}
            </dd>
          </div>
          <Summary label="Requirements" value={data.clientRequirements || "—"} />
          <Summary label="Attachments" value={`${attachments.length} file(s)`} />
          <Summary label="Lead Created" value={data.leadCreatedAt ? new Date(data.leadCreatedAt).toLocaleString() : "—"} />
        </dl>
      </div>
    </div>
  );
}

/* ─────────────── UI primitives ─────────────── */
function SectionHeader({ title, subtitle }: any) {
  return (
    <div>
      <h3 className="text-sm font-semibold text-stone-900">{title}</h3>
      {subtitle && <p className="text-xs text-stone-500 mt-0.5">{subtitle}</p>}
    </div>
  );
}

function Field({ label, required, error, children }: any) {
  return (
    <div>
      <label className="block text-[11px] font-semibold text-stone-700 mb-1.5">
        {label}
        {required && <span className="text-rose-500 ml-0.5">*</span>}
      </label>
      {children}
      {error && <p className="mt-1 text-[11px] text-rose-600 font-medium">{error}</p>}
    </div>
  );
}

const inputBase = "w-full px-3.5 py-2.5 text-sm text-stone-900 bg-white rounded-lg border transition-colors placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-indigo-500/30 focus:border-indigo-500";

function TextInput({ value, onChange, onBlur, onFocus, placeholder, type = "text", autoFocus }: any) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      onBlur={onBlur}
      onFocus={onFocus}
      placeholder={placeholder}
      autoFocus={autoFocus}
      className={`${inputBase} border-stone-300 hover:border-stone-400`}
    />
  );
}

function TextArea({ value, onChange, placeholder, rows = 3 }: any) {
  return (
    <textarea
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      rows={rows}
      className={`${inputBase} border-stone-300 hover:border-stone-400 resize-y min-h-20`}
    />
  );
}

function NumberInput({ value, onChange, min, max, step = 1, placeholder }: any) {
  const sanitize = (raw: string) => {
    let s = raw.replace(/[^\d.-]/g, "");
    if ((min ?? 0) >= 0) s = s.replace(/-/g, "");
    return s;
  };
  return (
    <input
      type="number"
      inputMode="decimal"
      value={value}
      onChange={(e) => onChange(sanitize(e.target.value))}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      className={`${inputBase} border-stone-300 hover:border-stone-400 tabular-nums`}
    />
  );
}

function DateInput({ value, onChange, min, max }: any) {
  return (
    <input
      type="date"
      value={value}
      min={min}
      max={max}
      onChange={(e) => onChange(e.target.value)}
      className={`${inputBase} border-stone-300 hover:border-stone-400`}
    />
  );
}

function Select({ value, onChange, options, placeholder = "Select…" }: any) {
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState<number>(-1);
  const wrapRef = useRef<HTMLDivElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const selected = options.find((o: any) => o.value === value);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    if (open) {
      const idx = options.findIndex((o: any) => o.value === value);
      setHighlight(idx >= 0 ? idx : 0);
    }
  }, [open, options, value]);

  const commit = (idx: number) => {
    const o = options[idx];
    if (!o) return;
    onChange(o.value);
    setOpen(false);
    btnRef.current?.focus();
  };

  return (
    <div ref={wrapRef} className="relative">
      <button
        ref={btnRef}
        type="button"
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`w-full px-3.5 py-2.5 text-sm text-left rounded-lg border bg-white transition-colors flex items-center justify-between gap-2 ${open ? "border-indigo-500 ring-2 ring-indigo-500/30" : "border-stone-300 hover:border-stone-400"}`}
      >
        <span className={selected ? "text-stone-900" : "text-stone-400"}>{selected?.label || placeholder}</span>
        <svg className={`w-4 h-4 text-stone-400 transition-transform duration-200 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
          <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && (
        <div
          className="absolute z-30 mt-1.5 w-full max-h-64 overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-xl ring-1 ring-black/5 animate-in fade-in slide-in-from-top-1 duration-150"
          role="listbox"
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") { e.preventDefault(); setHighlight((h) => Math.min(h + 1, options.length - 1)); }
            else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight((h) => Math.max(h - 1, 0)); }
            else if (e.key === "Enter") { e.preventDefault(); commit(highlight); }
            else if (e.key === "Escape") { setOpen(false); }
          }}
          tabIndex={-1}
        >
          {options.map((o: any, i: number) => {
            const isActive = i === highlight;
            const isSelected = o.value === value;
            return (
              <button
                key={o.value}
                type="button"
                role="option"
                aria-selected={isSelected}
                onMouseEnter={() => setHighlight(i)}
                onClick={() => commit(i)}
                className={`w-full text-left px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 transition-colors ${isActive ? "bg-indigo-50 text-indigo-900" : "text-stone-700"}`}
              >
                <span>{o.label}</span>
                {isSelected && <svg className="w-4 h-4 text-indigo-600 shrink-0" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function SearchableSelect({ value, onChange, options, placeholder = "Search…" }: any) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((o: string) => o.toLowerCase().includes(q));
  }, [options, query]);

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery("");
      }
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  useEffect(() => {
    if (open) setHighlight(0);
  }, [query, open]);

  const commit = (val: string) => {
    onChange(val);
    setOpen(false);
    setQuery("");
    inputRef.current?.blur();
  };

  return (
    <div ref={wrapRef} className="relative">
      <input
        ref={inputRef}
        value={open ? query : value}
    onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
  const val = e.target.value;
  if (!open) setOpen(true);
  setQuery(val);
  onChange(val);
}}
        onFocus={() => {
          setOpen(true);
          setQuery(value ? "" : "");
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setHighlight((h) => Math.min(h + 1, filtered.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setHighlight((h) => Math.max(h - 1, 0));
          } else if (e.key === "Enter") {
            e.preventDefault();
            if (open && filtered[highlight]) commit(filtered[highlight]);
            else if (query.trim()) commit(query.trim());
          } else if (e.key === "Escape") {
            setOpen(false);
            setQuery("");
          }
        }}
        onBlur={() => {
          setOpen(false);
          setQuery("");
        }}
        placeholder={placeholder}
        className={`${inputBase} border-stone-300 hover:border-stone-400 ${open ? "border-indigo-500 ring-2 ring-indigo-500/30" : ""}`}
      />
      <svg className={`absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-stone-400 pointer-events-none transition-transform duration-200 ${open ? "rotate-180" : ""}`} fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
      </svg>
      {open && (
        <div className="absolute z-30 mt-1.5 w-full max-h-64 overflow-y-auto rounded-xl border border-stone-200 bg-white shadow-xl ring-1 ring-black/5">
          {filtered.length === 0 ? (
            <p className="px-3.5 py-3 text-sm text-stone-400">No matches</p>
          ) : (
            filtered.map((opt: string, i: number) => {
              const isActive = i === highlight;
              const isSelected = opt === value;
              return (
                <button
                  key={opt}
                  type="button"
                  onMouseEnter={() => setHighlight(i)}
                  onClick={() => commit(opt)}
                  className={`w-full text-left px-3.5 py-2.5 text-sm flex items-center justify-between gap-2 transition-colors ${isActive ? "bg-indigo-50 text-indigo-900" : "text-stone-700"}`}
                >
                  <span>{opt}</span>
                  {isSelected && <svg className="w-4 h-4 text-indigo-600 shrink-0" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" /></svg>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function SocialLinksInput({ value, onChange }: any) {
  const links = value || [];

  const updateLink = (idx: number, patch: any) => {
    const next = links.map((l: any, i: number) => (i === idx ? { ...l, ...patch } : l));
    onChange(next);
  };

  const addLink = () => {
    onChange([...links, { name: "", url: "" }]);
  };

  const removeLink = (idx: number) => {
    onChange(links.filter((_: any, i: number) => i !== idx));
  };

  return (
    <div className="space-y-2">
      {links.length === 0 && (
        <p className="text-xs text-stone-400 italic">No social links added yet.</p>
      )}
      {links.map((link: any, idx: number) => (
        <div key={idx} className="flex items-start gap-2">
          <div className="w-40 shrink-0">
            <Select
              value={link.name}
              onChange={(v: string) => {
                if (v === "Other") {
                  updateLink(idx, { name: "" });
                } else {
                  updateLink(idx, { name: v });
                }
              }}
              options={[
                { value: "", label: "Select…" },
                ...SOCIAL_PLATFORMS.map((p) => ({ value: p, label: p })),
              ]}
            />
            {(link.name === "" || link.name === "Other") && (
              <input
                value={link.name === "Other" ? "" : link.name}
                onChange={(e) => updateLink(idx, { name: e.target.value })}
                placeholder="Custom name"
                className={`${inputBase} border-stone-300 hover:border-stone-400 mt-1.5`}
              />
            )}
          </div>
          <input
            value={link.url}
            onChange={(e) => updateLink(idx, { url: e.target.value })}
            placeholder="https://…"
            className={`${inputBase} border-stone-300 hover:border-stone-400 flex-1`}
          />
          <button
            type="button"
            onClick={() => removeLink(idx)}
            aria-label="Remove link"
            className="shrink-0 p-2.5 text-stone-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
            </svg>
          </button>
        </div>
      ))}
      <button
        type="button"
        onClick={addLink}
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-700 px-2 py-1.5 rounded-lg hover:bg-indigo-50 transition-colors"
      >
        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" /></svg>
        Add social link
      </button>
    </div>
  );
}

function Summary({ label, value, highlight }: any) {
  return (
    <div className="flex flex-col">
      <dt className="text-[11px] font-semibold text-stone-500 uppercase tracking-wider">{label}</dt>
      <dd className={`mt-0.5 ${highlight ? "font-semibold text-indigo-700" : "text-stone-800"}`}>{value}</dd>
    </div>
  );
}