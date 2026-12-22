import { useEffect, useRef, useState } from "react";
import { useSettings } from "../context/SettingsContext";
import { cleanCompanyId, safeHttps } from "../lib/trust";
import { toast } from "sonner";
import {
  Building2,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Instagram,
  Mail,
  MapPin,
  Phone,
  Send,
  ShieldCheck,
  UserCheck,
} from "lucide-react";

const MCA_MASTER_DATA_URL =
  "https://www.mca.gov.in/content/mca/global/en/mca/master-data/MDS.html";
const GST_SEARCH_URL = "https://services.gst.gov.in/services/searchtp";

const DEFAULT_DESK_PROFILES = [
  {
    name: "Operations & Founder Desk",
    role: "BRVS Education Pvt Ltd · Surat HQ",
    detail: "Corporate compliance, operations & institutional inquiries",
    initials: "FO",
  },
  {
    name: "Risk & Evaluation Desk",
    role: "Rule Compliance & Funded Accounts",
    detail: "Drawdown walkthroughs, account upgrades & daily limit reviews",
    initials: "RE",
  },
  {
    name: "Payouts & KYC Desk",
    role: "INR Bank Settlements",
    detail: "UPI, IMPS & NEFT disbursements within 24 hours of approval",
    initials: "PK",
  },
];

function getInitials(name) {
  const parts = String(name || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "IF";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export default function CompanyVerificationCard({ compact = false }) {
  const { settings } = useSettings();
  const trust = settings.trust || {};
  const company = trust.company || {};
  const contact = settings.contact || {};

  const legalName = company.legal_name || "BRVS Education Pvt Ltd";
  const cin = cleanCompanyId(company.cin);
  const gst = cleanCompanyId(company.gst);
  const pan = cleanCompanyId(company.pan);
  const address =
    company.address ||
    contact.address ||
    "Unique Square, Causeway, Katargam, Surat, Gujarat, India";
  const phone = company.phone || contact.phone || "";
  const supportEmail = company.email || contact.email || "support@indifunded.in";
  const igUrl = safeHttps(company.instagram);
  const tgUrl = safeHttps(company.telegram);
  const officePhoto = safeHttps(company.office_photo_url);

  const mapQuery = encodeURIComponent(address);
  const mapEmbedUrl = `https://maps.google.com/maps?q=${mapQuery}&t=&z=15&ie=UTF8&iwloc=&output=embed`;
  const mapDirectUrl = `https://www.google.com/maps/search/?api=1&query=${mapQuery}`;

  const configuredTeam = (trust.support_team || []).filter(
    (member) => member && member.name,
  );

  const [copiedKey, setCopiedKey] = useState("");
  const [loadMap, setLoadMap] = useState(false);
  const mapWrapRef = useRef(null);

  useEffect(() => {
    if (loadMap || typeof IntersectionObserver === "undefined") return undefined;
    const el = mapWrapRef.current;
    if (!el) return undefined;
    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          setLoadMap(true);
          io.disconnect();
        }
      },
      { rootMargin: "200px 0px", threshold: 0 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [loadMap]);

  const handleCopy = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(key);
      toast.success(`${key} copied to clipboard`);
      setTimeout(() => setCopiedKey(""), 2200);
    } catch {
      toast.error("Could not copy automatically. Please select and copy.");
    }
  };

  const regItems = [
    {
      label: "CIN (Ministry of Corporate Affairs)",
      short: "CIN",
      value: cin,
      fallback: "Search 'BRVS Education Pvt Ltd' on MCA Master Data",
      verifyLabel: "Check on MCA.gov.in",
      verifyUrl: MCA_MASTER_DATA_URL,
    },
    {
      label: "GSTIN (Goods & Services Tax)",
      short: "GSTIN",
      value: gst,
      fallback: "Verify active GST status on the Government portal",
      verifyLabel: "Check on GST.gov.in",
      verifyUrl: GST_SEARCH_URL,
    },
    ...(pan
      ? [
          {
            label: "Corporate PAN",
            short: "PAN",
            value: pan,
            fallback: "",
            verifyLabel: "",
            verifyUrl: "",
          },
        ]
      : []),
  ];

  return (
    <section
      id="verify-company"
      data-reveal="fade"
      className="border border-[var(--border-hi)] bg-[var(--bg-1)] rounded-2xl p-6 md:p-8"
      aria-labelledby="verify-company-heading"
      data-testid="company-verification-card"
    >
      {/* Header row */}
      <div className="pb-6 border-b border-[var(--border)]">
        <div className="max-w-2xl">
          <div className="text-xs font-mono uppercase tracking-widest text-[var(--accent)]">
            Independent Company Verification · MCA &amp; GST
          </div>
          <h2
            id="verify-company-heading"
            className="font-display text-2xl md:text-3xl mt-1.5"
          >
            Verify Our Company Before You Pay a Single Rupee
          </h2>
          <p className="text-sm text-[var(--muted)] mt-2 leading-relaxed">
            IndiFunded is operated by{" "}
            <strong className="text-[var(--text)]">{legalName}</strong> from our
            physical headquarters in Surat, Gujarat. Check our government
            registrations directly on the official MCA and GST portals.
          </p>
        </div>
      </div>

      {/* Main 2-column grid: Left = Legal IDs + Contact, Right = Surat Office Map & Photo */}
      <div className="grid lg:grid-cols-12 gap-6 mt-6">
        {/* Left column */}
        <div className="lg:col-span-7 flex flex-col justify-between gap-5">
          {/* Corporate entity & registration cards */}
          <div data-reveal data-stagger className="space-y-3">
            <div className="anim-card flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-[var(--border)] bg-[var(--bg-2)]">
              <div className="flex items-center gap-2.5 min-w-0">
                <Building2 size={18} className="text-[var(--accent)] shrink-0" />
                <div className="min-w-0">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
                    Registered Legal Entity
                  </div>
                  <div className="font-display text-base md:text-lg truncate">
                    {legalName}
                  </div>
                </div>
              </div>
              <span className="text-xs font-mono text-[var(--emerald)] inline-flex items-center gap-1 shrink-0">
                <ShieldCheck size={14} /> Registered India Pvt Ltd
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-3">
              {regItems.map((item) => (
                <div
                  key={item.short}
                  className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] flex flex-col justify-between gap-3"
                >
                  <div>
                    <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
                      {item.label}
                    </div>
                    {item.value ? (
                      <div className="mt-1.5 flex items-center justify-between gap-2">
                        <span className="font-mono tabular-nums text-sm font-semibold tracking-tight break-all">
                          {item.value}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleCopy(item.short, item.value)}
                          className="p-1.5 rounded-lg border border-[var(--border-hi)] hover:border-[var(--accent)] text-[var(--muted)] hover:text-[var(--text)] transition-colors shrink-0 cursor-pointer"
                          title={`Copy ${item.short}`}
                          aria-label={`Copy ${item.short}`}
                        >
                          {copiedKey === item.short ? (
                            <CheckCircle2 size={14} className="text-[var(--emerald)]" />
                          ) : (
                            <Copy size={14} />
                          )}
                        </button>
                      </div>
                    ) : (
                      <p className="text-xs text-[var(--muted)] mt-1.5 leading-relaxed">
                        {item.fallback}
                      </p>
                    )}
                  </div>

                  {item.verifyUrl && (
                    <a
                      href={item.verifyUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-xs font-mono text-[var(--accent)] hover:underline inline-flex items-center gap-1.5 pt-2 border-t border-[var(--border)]"
                    >
                      {item.verifyLabel}
                      <ExternalLink size={12} />
                    </a>
                  )}
                </div>
              ))}
            </div>
          </div>

          {/* Direct Office Contact Strip */}
          <div className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] space-y-3">
            <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
              Surat Headquarters &amp; Verified Channels
            </div>
            <div className="flex items-start justify-between gap-3 text-sm">
              <div className="flex items-start gap-2 text-[var(--text)]">
                <MapPin size={16} className="text-[var(--accent)] mt-0.5 shrink-0" />
                <span className="leading-relaxed">{address}</span>
              </div>
              <button
                type="button"
                onClick={() => handleCopy("Office address", address)}
                className="text-xs font-mono text-[var(--muted)] hover:text-[var(--text)] shrink-0 inline-flex items-center gap-1 cursor-pointer"
              >
                <Copy size={12} /> Copy
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 border-t border-[var(--border)] text-xs text-[var(--muted)]">
              <span className="inline-flex items-center gap-1.5">
                <Clock size={13} className="text-[var(--accent)]" />
                Mon–Sat · 9:30 AM – 6:30 PM IST
              </span>
              {phone && (
                <a
                  href={`tel:${phone.replace(/\s/g, "")}`}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--text)] font-mono tabular-nums"
                >
                  <Phone size={13} className="text-[var(--accent)]" />
                  {phone}
                </a>
              )}
              {supportEmail && (
                <a
                  href={`mailto:${supportEmail}`}
                  className="inline-flex items-center gap-1.5 hover:text-[var(--text)]"
                >
                  <Mail size={13} className="text-[var(--accent)]" />
                  {supportEmail}
                </a>
              )}
              {igUrl && (
                <a
                  href={igUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[var(--text)]"
                >
                  <Instagram size={13} className="text-[var(--accent)]" />
                  Instagram
                </a>
              )}
              {tgUrl && (
                <a
                  href={tgUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 hover:text-[var(--text)]"
                >
                  <Send size={13} className="text-[var(--accent)]" />
                  Telegram
                </a>
              )}
            </div>
          </div>
        </div>

        {/* Right column: Live Interactive Surat Office Map + optional Office Photo */}
        <div className="lg:col-span-5 flex flex-col gap-3">
          <div className="rounded-xl overflow-hidden border border-[var(--border-hi)] bg-[var(--bg-2)] flex flex-col h-full min-h-[270px]">
            <div className="px-4 py-2.5 border-b border-[var(--border)] flex items-center justify-between gap-2 text-xs">
              <span className="font-mono text-[var(--text)] inline-flex items-center gap-1.5">
                <MapPin size={13} className="text-[var(--accent)]" />
                Surat Office Location
              </span>
              <a
                href={mapDirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="font-mono text-[var(--accent)] hover:underline inline-flex items-center gap-1"
              >
                Open Maps <ExternalLink size={11} />
              </a>
            </div>
            <div ref={mapWrapRef} className="relative flex-1 min-h-[225px] bg-[var(--bg-2)]">
              {loadMap ? (
                <iframe
                  title={`${legalName} Surat Office Map`}
                  src={mapEmbedUrl}
                  className="w-full h-full min-h-[225px] border-0"
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                />
              ) : (
                <div className="w-full h-full min-h-[225px] flex flex-col items-center justify-center gap-3 p-6 text-center">
                  <MapPin size={22} className="text-[var(--accent)]" />
                  <p className="text-xs text-[var(--muted)] max-w-[240px]">
                    {address}
                  </p>
                  <button
                    type="button"
                    onClick={() => setLoadMap(true)}
                    className="rounded-full px-4 py-1.5 text-xs font-mono border border-[var(--border-hi)] hover:border-[var(--accent)] text-[var(--text)] transition-colors cursor-pointer"
                  >
                    Load interactive map
                  </button>
                </div>
              )}
            </div>
            {officePhoto && (
              <div className="border-t border-[var(--border)] p-3 flex items-center gap-3">
                <img
                  src={officePhoto}
                  alt={`${legalName} Surat office`}
                  className="w-20 h-14 object-cover rounded-lg border border-[var(--border)] shrink-0"
                  loading="lazy"
                />
                <div className="text-xs text-[var(--muted)] leading-snug">
                  <strong className="text-[var(--text)] block">
                    Surat Corporate Office
                  </strong>
                  Registered Indian headquarters operated by {legalName}.
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Founder & Support Desk Profiles */}
      {!compact && (
        <div className="mt-6 pt-6 border-t border-[var(--border)]">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--muted-2)]">
                Real People Behind IndiFunded
              </div>
              <h3 className="font-display text-lg mt-0.5">
                Leadership &amp; Trader Support Desk
              </h3>
            </div>
            <span className="text-xs text-[var(--muted)] inline-flex items-center gap-1.5">
              <UserCheck size={14} className="text-[var(--emerald)]" />
              Surat HQ · Direct Support
            </span>
          </div>

          <div className="grid md:grid-cols-3 gap-3">
            {configuredTeam.length > 0
              ? configuredTeam.map((person, idx) => (
                  <div
                    key={idx}
                    className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] flex items-start gap-3"
                  >
                    <div
                      className="w-10 h-10 rounded-full border border-[var(--border-hi)] bg-[var(--bg-1)] grid place-items-center font-mono text-xs font-semibold text-[var(--accent)] shrink-0"
                      aria-hidden="true"
                    >
                      {getInitials(person.name)}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-[var(--text)] truncate">
                        {person.name}
                      </div>
                      {person.role && (
                        <div className="text-xs text-[var(--accent)] mt-0.5">
                          {person.role}
                        </div>
                      )}
                      {person.contact && (
                        <div className="text-xs text-[var(--muted)] mt-1 break-words">
                          {person.contact}
                        </div>
                      )}
                    </div>
                  </div>
                ))
              : DEFAULT_DESK_PROFILES.map((desk) => (
                  <div
                    key={desk.name}
                    className="p-4 rounded-xl border border-[var(--border)] bg-[var(--bg-2)] flex items-start gap-3"
                  >
                    <div
                      className="w-10 h-10 rounded-full border border-[var(--border-hi)] bg-[var(--bg-1)] grid place-items-center font-mono text-xs font-semibold text-[var(--accent)] shrink-0"
                      aria-hidden="true"
                    >
                      {desk.initials}
                    </div>
                    <div className="min-w-0">
                      <div className="font-medium text-sm text-[var(--text)]">
                        {desk.name}
                      </div>
                      <div className="text-xs text-[var(--accent)] mt-0.5">
                        {desk.role}
                      </div>
                      <p className="text-xs text-[var(--muted)] mt-1 leading-relaxed">
                        {desk.detail}
                      </p>
                    </div>
                  </div>
                ))}
          </div>
        </div>
      )}
    </section>
  );
}
