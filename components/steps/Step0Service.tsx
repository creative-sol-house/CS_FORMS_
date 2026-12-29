"use client";
import { InquiryData, ServiceCategory, isSimpleService } from "@/lib/types";

type Props = {
  data: InquiryData;
  update: (p: Partial<InquiryData>) => void;
  next: () => void;
};

const OPTIONS: {
  value: ServiceCategory;
  label: string;
  description: string;
  icon: React.ReactNode;
}[] = [
  {
    value: "Automation Software",
    label: "Automation Software",
    description: "Custom Software To Automate Your Business Workflows",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 002.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 001.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 00-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 00-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 00-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 00-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 001.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
      </svg>
    ),
  },
  {
    value: "Web Development",
    label: "Web Development",
    description: "Websites, Web Apps, And E-Commerce Solutions",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M10 20l4-16m4 4l4 4-4 4M6 16l-4-4 4-4" />
      </svg>
    ),
  },
  {
    value: "Logo Design",
    label: "Logo Design",
    description: "Brand Identity And Visual Design Services",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
      </svg>
    ),
  },
  {
    value: "Digital Marketing",
    label: "Digital Marketing",
    description: "SEO, Social Media, And Online Marketing Campaigns",
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d="M11 3.055A9.001 9.001 0 1020.945 13H11V3.055z" />
        <path strokeLinecap="round" strokeLinejoin="round" d="M20.488 9H15V3.512A9.025 9.025 0 0120.488 9z" />
      </svg>
    ),
  },
  ...([
    ["Mobile App Development", "iOS And Android Apps Tailored To Your Business", "M12 18h.01M8 21h8a2 2 0 002-2V5a2 2 0 00-2-2H8a2 2 0 00-2 2v14a2 2 0 002 2z"],
    ["Software Development", "Custom Software To Streamline Your Operations", "M9.75 17L9 20l-1 1h8l-1-1-.75-3M3 13h18M5 17h14a2 2 0 002-2V5a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"],
    ["UI/UX Design", "Intuitive Interfaces And Digital Experiences", "M4 5a1 1 0 011-1h14a1 1 0 011 1v2a1 1 0 01-1 1H5a1 1 0 01-1-1V5zM4 13a1 1 0 011-1h6a1 1 0 011 1v6a1 1 0 01-1 1H5a1 1 0 01-1-1v-6zM16 13a1 1 0 011-1h2a1 1 0 011 1v6a1 1 0 01-1 1h-2a1 1 0 01-1-1v-6z"],
    ["Social Media Marketing", "Grow Engagement And Your Brand Online", "M7 8h10M7 12h4m1 8l-4-4H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-3l-4 4z"],
    ["Search Engine Optimization", "Better Rankings And More Organic Traffic", "M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"],
    ["Content Writing", "Blogs, Web Pages And Brand Copy", "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"],
    ["Data Entry", "Accurate And Timely Data Handling", "M4 7v10c0 2.21 3.582 4 8 4s8-1.79 8-4V7M4 7c0 2.21 3.582 4 8 4s8-1.79 8-4M4 7c0-2.21 3.582-4 8-4s8 1.79 8 4"],
    ["Voice Over Services", "Professional Voiceovers For Any Project", "M19 11a7 7 0 01-7 7m0 0a7 7 0 01-7-7m7 7v4m0 0H8m4 0h4m-4-8a3 3 0 01-3-3V5a3 3 0 116 0v6a3 3 0 01-3 3z"],
    ["Virtual Assistance", "Admin Support To Save You Time", "M18 9v3m0 0v3m0-3h3m-3 0h-3m-2-5a4 4 0 11-8 0 4 4 0 018 0zM3 20a6 6 0 0112 0v1H3v-1z"],
    ["Business Solutions", "Improve Processes And Drive Growth", "M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"],
    ["Hosting", "Reliable Hosting Plans With Great Uptime", "M5 12h14M5 12a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v4a2 2 0 01-2 2M5 12a2 2 0 00-2 2v4a2 2 0 002 2h14a2 2 0 002-2v-4a2 2 0 00-2-2m-2-4h.01M17 16h.01"],
    ["Production Houses", "Film, TV, And Video Production Services", "M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"],
    ["Other", "Something Else? Tell Us About It", "M8.228 9c.549-1.165 2.03-2 3.772-2 2.21 0 4 1.343 4 3 0 1.4-1.278 2.575-3.006 2.907-.542.104-.994.54-.994 1.093m0 3h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"],
  ] as const).map(([value, description, d]) => ({
    value,
    label: value,
    description,
    icon: (
      <svg className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
        <path strokeLinecap="round" strokeLinejoin="round" d={d} />
      </svg>
    ),
  })),
];

export default function Step0Service({ data, update, next }: Props) {
  const choose = (category: ServiceCategory) => {
    const patch: Partial<InquiryData> = { serviceCategory: category };
    if (isSimpleService(category)) {
      // Simple services only use the common steps + a brief description
      patch.requirementType = undefined;
    } else if (category !== "Automation Software") {
      patch.requirementType = "Service";
    } else {
      patch.requirementType = undefined;
    }
    update(patch);
    next();
  };

  return (
    <div className="animate-[fadeIn_0.35s_ease-out] flex flex-col">
      {/* Header — compact */}
      <div className="text-center mb-4">
       

        <h2 className="text-[18px] font-bold text-purple-900 leading-tight tracking-tight">
          What Can We Help You With?
        </h2>
        <p className="text-[12px] text-purple-600 mt-1 max-w-md mx-auto">
          Select The Service That Fits Your Needs
        </p>
      </div>

      {/* Options grid — compact, fits without scroll */}
      <div className="slim-scroll grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[58vh] overflow-y-auto pr-2 -mr-2 py-0.5">
        {OPTIONS.map((opt) => {
          const active = data.serviceCategory === opt.value;
          return (
            <button
              key={opt.value}
              type="button"
              onClick={() => choose(opt.value)}
              className={`group relative overflow-hidden p-3.5 rounded-xl border-2 text-left transition-all duration-300 ease-out hover:-translate-y-0.5 ${
                active
                  ? "border-purple-800 bg-gradient-to-br from-purple-50 to-amber-50"
                  : "border-purple-900/15 bg-white/80 hover:border-purple-700/50 hover:bg-white"
              }`}
            >
              {/* Subtle corner glow on hover */}
              <div className="absolute -top-8 -right-8 w-20 h-20 rounded-full bg-amber-400/0 group-hover:bg-amber-400/10 blur-2xl transition-all duration-500 pointer-events-none" />

              {/* Icon + label inline for compactness */}
              <div className="relative flex items-center gap-3">
                <div
                  className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 transition-all duration-300 ${
                    active
                      ? "bg-purple-800 text-amber-300"
                      : "bg-purple-800/10 text-purple-800 group-hover:bg-purple-800 group-hover:text-amber-300"
                  }`}
                >
                  {opt.icon}
                </div>

                <p className="font-bold text-[13.5px] text-purple-900 leading-snug">
                  {opt.label}
                </p>
              </div>

              {/* Description */}
              <p className="relative text-[11.5px] text-purple-600 mt-2 leading-relaxed">
                {opt.description}
              </p>

              {/* Active check badge */}
              {active && (
                <span className="absolute top-2.5 right-2.5 w-5 h-5 rounded-full bg-purple-800 text-amber-300 flex items-center justify-center shadow-md shadow-purple-900/25 animate-[fadeIn_0.25s_ease-out]">
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                  </svg>
                </span>
              )}

              {/* Bottom accent line */}
              <span
                className={`absolute bottom-0 left-0 h-0.5 bg-gradient-to-r from-purple-800 to-amber-400 transition-all duration-300 ${
                  active ? "w-full" : "w-0 group-hover:w-full"
                }`}
              />
            </button>
          );
        })}
      </div>

      {/* Footer note — compact */}
      
    </div>
  );
}