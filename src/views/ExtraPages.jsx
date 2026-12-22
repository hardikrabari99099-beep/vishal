import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "@/lib/router-compat";
import { api, formatApiError, setLocalSession } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { useSEO } from "../lib/useSEO";
import HowItWorksSection from "../components/HowItWorks";
import {
  ShieldCheck,
  Search,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Building2,
  Users,
  Wallet,
  Award,
  Star,
  QrCode,
  Camera,
  Upload,
  VideoOff,
  Loader2,
} from "lucide-react";
import { PayoutProofs, SuccessStories } from "../components/TrustSection";
import CompanyVerificationCard from "../components/CompanyVerificationCard";
import AgreementPreview from "../components/AgreementPreview";
import PayoutSpeedTracker from "../components/PayoutSpeedTracker";
import { findPayoutProof, findCredential, formatAmount } from "../lib/trust";
import { getReviewMedia } from "../lib/review-media";
import { buildVerificationUrl, parseQrVerificationInput } from "../lib/qr-url";
import {
  getPolicyDocument,
  POLICY_LINKS,
  TRADING_GUIDES,
} from "../lib/policies-data";

const LazyQRCodeSVG = lazy(() =>
  import("qrcode.react").then((m) => ({ default: m.QRCodeSVG })),
);

const Shell = ({ chip, title, sub, compact = false, children }) => (
  <div
    className={`container-xl ${
      compact ? "pt-8 md:pt-11 pb-12 md:pb-16" : "pt-12 md:pt-16 pb-16 md:pb-24"
    }`}
  >
    <div className="chip mb-4">{chip}</div>
    <h1 className="font-display text-3xl sm:text-4xl md:text-6xl max-w-3xl">
      {title}
    </h1>
    {sub && (
      <p
        className={`text-[var(--muted)] ${
          compact ? "mt-3 md:mt-4" : "mt-4 md:mt-6"
        } max-w-2xl text-sm md:text-base`}
      >
        {sub}
      </p>
    )}
    <div className={compact ? "mt-5 md:mt-6" : "mt-10"}>{children}</div>
  </div>
);

export function HowItWorksPage() {
  const { settings } = useSettings();
  const hiw = settings.how_it_works || {};
  useSEO({
    title: "How Funded Trading Accounts Work in India | IndiFunded",
    description:
      "See how IndiFunded works in 4 steps: purchase an INR challenge, trade NIFTY & BANK NIFTY options or Instant Funding, pass targets, and request 24h UPI payouts.",
    path: "/how-it-works",
  });
  return (
    <Shell
      compact
      chip={hiw.chip || "How it works"}
      title={hiw.title || "From challenge to funded trader in four steps"}
      sub={
        hiw.subtitle ||
        "Buy a challenge, prove your skill, get funded and withdraw your profit share."
      }
    >
      <HowItWorksSection hideHeader />
      <div className="flex flex-wrap gap-3 mt-5">
        <Link
          to="/challenges"
          className="btn-amber rounded-full px-6 py-3 inline-flex items-center gap-2"
        >
          {hiw.cta_primary || "See challenges"} <ArrowRight size={16} />
        </Link>
        <Link
          to="/rules"
          className="rounded-full px-6 py-3 border border-[var(--border-hi)]"
        >
          {hiw.cta_secondary || "Trading rules"}
        </Link>
      </div>
    </Shell>
  );
}

export function TrustCenter() {
  const { settings } = useSettings();
  const t = settings.trust || {};
  const labels = t.labels || {};
  useSEO({
    title: "Trust Center & Company Verification | IndiFunded",
    description:
      "Inspect BRVS Education Pvt Ltd company details, support channels, and verifiable payout certificate records at the IndiFunded Trust & Transparency Center.",
    path: "/trust",
  });
  return (
    <Shell
      chip={labels.page_chip || "Trust Center"}
      title={t.heading || "Trust & Transparency"}
      sub={t.subtitle}
    >
      <div className="mt-4">
        <CompanyVerificationCard />
      </div>
      <div className="mt-10">
        <PayoutSpeedTracker />
      </div>
      <div className="mt-10">
        <AgreementPreview />
      </div>
      <div className="flex flex-wrap gap-3 mt-8 text-sm">
        <Link
          to="/verify-payout"
          className="btn-amber rounded-full px-5 py-2.5 inline-flex items-center gap-2"
        >
          <ShieldCheck size={16} /> {labels.verify_cta || "Verify a payout"}
        </Link>
        <Link
          to="/payouts"
          className="rounded-full px-5 py-2.5 border border-[var(--border-hi)]"
        >
          {labels.payout_records_cta || "Payout records"}
        </Link>
      </div>
      {t.stories_enabled !== false &&
        settings.home_sections?.success_stories !== false &&
        (t.stories || []).length > 0 && (
          <>
            <h2 className="font-display text-3xl mt-14 mb-6">
              {labels.stories_heading || "Trader success stories"}
            </h2>
            <SuccessStories stories={t.stories} labels={labels} />
          </>
        )}
    </Shell>
  );
}

export function VerifyPayout() {
  const { settings } = useSettings();
  const [searchParams, setSearchParams] = useSearchParams();
  useSEO({
    title: "Verify Trader Payout & QR Certificate | IndiFunded",
    description:
      "Verify any published IndiFunded payout certificate online using Payout ID, Certificate Code, or QR scan for full payout transparency.",
    path: "/verify-payout",
  });
  const initialCode = (
    searchParams.get("code") ||
    searchParams.get("q") ||
    ""
  ).trim();

  const [mode, setMode] = useState("manual"); // "manual" | "upload" | "camera"
  const [q, setQ] = useState(initialCode);
  const [res, setRes] = useState(undefined);
  const [proof, setProof] = useState(null);
  const [busy, setBusy] = useState(false);
  const [qrStatus, setQrStatus] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [cameraActive, setCameraActive] = useState(false);

  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const runLookup = async (rawTerm) => {
    const { query } = parseQrVerificationInput(rawTerm);
    const lookup = (query || String(rawTerm || "")).trim();
    if (!lookup) return;
    setQ(lookup);
    setBusy(true);
    const hit = findPayoutProof(settings.trust?.payout_proofs, lookup);
    setProof(hit);
    try {
      const r = await api.get("/public/verify-payout", {
        params: { q: lookup },
      });
      setRes(r.data);
    } catch {
      setRes([]);
    } finally {
      setBusy(false);
    }
  };

  // Auto-verify if user lands via QR URL (?code=IF-CERT-... or ?q=...)
  useEffect(() => {
    if (initialCode) {
      runLookup(initialCode);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialCode]);

  useEffect(() => {
    return () => stopCamera();
  }, []);

  useEffect(() => {
    if (mode !== "camera") {
      stopCamera();
      return;
    }
    let cancelled = false;
    let timer = null;

    const start = async () => {
      setCameraError("");
      setQrStatus("Starting camera…");
      if (!navigator?.mediaDevices?.getUserMedia) {
        setCameraError(
          "Camera access is not supported in this browser. Upload a QR/Certificate image instead.",
        );
        setQrStatus("");
        return;
      }
      try {
        const [{ decodeQrFromVideoFrame }, stream] = await Promise.all([
          import("../lib/payout-cert-qr"),
          navigator.mediaDevices.getUserMedia({
            video: { facingMode: "environment" },
          }),
        ]);
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        setCameraActive(true);
        setQrStatus(
          "Point your camera at the QR code on the payout certificate…",
        );
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        timer = setInterval(() => {
          if (cancelled || !videoRef.current || !canvasRef.current) return;
          const decoded = decodeQrFromVideoFrame(
            videoRef.current,
            canvasRef.current,
          );
          if (decoded) {
            stopCamera();
            setQrStatus(`QR detected — verifying…`);
            const { query } = parseQrVerificationInput(decoded);
            if (query) {
              setSearchParams({ code: query }, { replace: true });
              runLookup(query);
              toast.success("QR code scanned");
            } else {
              setQrStatus("Scanned QR does not contain a valid payout code.");
            }
          }
        }, 250);
      } catch (err) {
        setCameraError(
          err?.name === "NotAllowedError"
            ? "Camera permission denied. You can upload the certificate or QR image instead."
            : "Could not start camera in this view. Try uploading the certificate or QR image instead.",
        );
        setQrStatus("");
      }
    };

    start();
    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  const go = async (e) => {
    e.preventDefault();
    await runLookup(q);
  };

  const onQrImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setBusy(true);
    setQrStatus("Scanning image for QR code…");
    try {
      const { decodeQrFromFile } = await import("../lib/payout-cert-qr");
      const decoded = await decodeQrFromFile(file);
      if (!decoded) {
        setQrStatus(
          "No readable QR code found in this image. Try a clearer image or enter the ID manually.",
        );
        toast.error("No QR code found in image");
        setBusy(false);
        return;
      }
      const { query } = parseQrVerificationInput(decoded);
      if (!query) {
        setQrStatus("QR detected, but no verification code was found inside.");
        setBusy(false);
        return;
      }
      setQrStatus(`Verified code from QR: ${query}`);
      setSearchParams({ code: query }, { replace: true });
      await runLookup(query);
      toast.success("QR code read from image");
    } catch {
      setQrStatus("Could not read image file.");
      toast.error("Failed to read QR image");
      setBusy(false);
    } finally {
      e.target.value = "";
    }
  };

  const nothing = res !== undefined && !proof && !(res && res.length);

  return (
    <Shell
      chip="Verification · Verify by QR"
      title="Verify a payout"
      sub="Check any IndiFunded payout by entering its Certificate/Payout ID, scanning the certificate QR with your camera, or uploading the certificate image."
    >
      {/* Interactive mode switcher */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-white/[0.04] border border-[var(--border)] mb-6">
        <button
          type="button"
          onClick={() => setMode("manual")}
          className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors ${
            mode === "manual"
              ? "bg-[var(--accent)] text-black"
              : "text-[var(--muted)] hover:text-white"
          }`}
          data-testid="verify-tab-manual"
        >
          <Search size={15} /> Enter ID / Name
        </button>
        <button
          type="button"
          onClick={() => setMode("upload")}
          className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors ${
            mode === "upload"
              ? "bg-[var(--accent)] text-black"
              : "text-[var(--muted)] hover:text-white"
          }`}
          data-testid="verify-tab-upload"
        >
          <Upload size={15} /> Verify by QR Image
        </button>
        <button
          type="button"
          onClick={() => setMode("camera")}
          className={`px-4 py-2 rounded-lg text-sm font-medium inline-flex items-center gap-2 transition-colors ${
            mode === "camera"
              ? "bg-[var(--accent)] text-black"
              : "text-[var(--muted)] hover:text-white"
          }`}
          data-testid="verify-tab-camera"
        >
          <Camera size={15} /> Scan QR Camera
        </button>
      </div>

      {mode === "manual" && (
        <form onSubmit={go} className="flex flex-wrap gap-2 max-w-xl">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Certificate ID (IF-CERT-...), Payout ID (PO-1001), or Trader Name"
            maxLength={120}
            aria-label="Certificate or Payout ID"
            className="flex-1 min-w-[220px] rounded-full bg-transparent border border-[var(--border-hi)] px-5 py-3 text-sm"
            data-testid="verify-payout-input"
          />
          <button
            disabled={busy}
            className="btn-amber rounded-full px-6 py-3 inline-flex items-center gap-2"
            data-testid="verify-payout-submit"
          >
            {busy ? (
              <Loader2 size={16} className="animate-spin" />
            ) : (
              <Search size={16} />
            )}{" "}
            Check
          </button>
        </form>
      )}

      {mode === "upload" && (
        <div className="glass-card p-6 max-w-xl">
          <div className="flex items-start gap-4">
            <div className="w-11 h-11 rounded-xl bg-[rgba(245,182,56,0.12)] text-[var(--accent)] grid place-items-center shrink-0">
              <QrCode size={22} />
            </div>
            <div className="flex-1">
              <div className="font-display text-lg">
                Upload Payout Certificate or QR Screenshot
              </div>
              <p className="text-xs text-[var(--muted)] mt-1">
                Upload the full payout certificate image or cropped QR code —
                our scanner reads the embedded QR automatically and verifies the
                payout record.
              </p>
              <label
                className="btn-amber rounded-full px-5 py-2.5 text-sm inline-flex items-center gap-2 cursor-pointer mt-4"
                data-testid="verify-qr-upload-input-label"
              >
                {busy ? (
                  <Loader2 size={15} className="animate-spin" />
                ) : (
                  <Upload size={15} />
                )}
                {busy ? "Scanning QR…" : "Choose Certificate / QR Image"}
                <input
                  type="file"
                  accept="image/*"
                  onChange={onQrImageUpload}
                  className="hidden"
                  data-testid="verify-qr-file-input"
                />
              </label>
              {qrStatus && (
                <div className="text-xs text-[var(--muted)] mt-3 font-mono">
                  {qrStatus}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {mode === "camera" && (
        <div className="glass-card p-6 max-w-xl">
          {cameraError ? (
            <div className="flex items-start gap-3 text-sm">
              <VideoOff
                className="text-[var(--rose)] shrink-0 mt-0.5"
                size={20}
              />
              <div>
                <div className="text-white font-medium">Camera unavailable</div>
                <p className="text-xs text-[var(--muted)] mt-1">
                  {cameraError}
                </p>
                <button
                  type="button"
                  onClick={() => setMode("upload")}
                  className="btn-amber rounded-full px-4 py-2 text-xs mt-3 inline-flex items-center gap-1.5"
                >
                  <Upload size={13} /> Upload Certificate / QR Image
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="relative rounded-xl overflow-hidden border border-[var(--border-hi)] bg-black aspect-video max-h-72">
                <video
                  ref={videoRef}
                  playsInline
                  muted
                  suppressHydrationWarning
                  className="w-full h-full object-cover"
                />
                {cameraActive && (
                  <div className="pointer-events-none absolute inset-0 grid place-items-center">
                    <div className="w-40 h-40 rounded-xl border-2 border-[var(--accent)] shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]" />
                  </div>
                )}
              </div>
              <canvas ref={canvasRef} className="hidden" />
              <div className="flex items-center justify-between text-xs text-[var(--muted)]">
                <span>{qrStatus}</span>
                <button
                  type="button"
                  onClick={() => {
                    stopCamera();
                    setMode("manual");
                  }}
                  className="text-[var(--rose)] hover:underline"
                >
                  Stop camera
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {nothing && (
        <div
          className="glass-card p-5 mt-6 flex gap-2 items-center max-w-xl"
          data-testid="verify-not-found"
        >
          <XCircle className="text-[var(--rose)] shrink-0" /> No verified payout
          found for <span className="font-mono text-white">{q}</span>.
        </div>
      )}
      {proof && (
        <div className="mt-6 max-w-xl">
          <PayoutProofs proofs={[proof]} />
        </div>
      )}
      {res && res.length > 0 && (
        <div className="grid md:grid-cols-2 gap-5 mt-8">
          {res.map((c) => {
            const code = c.certificate_code || c.payout_id || c.id;
            const qrUrl = c.verification_url || buildVerificationUrl(code);
            return (
              <div
                key={c.id}
                className="glass-card overflow-hidden flex flex-col"
                data-testid={`verify-result-${c.id}`}
              >
                {c.image_url && (
                  <div className="bg-black/40 border-b border-[var(--border)] p-3">
                    <img
                      src={c.image_url}
                      alt={`Verified payout certificate for ${c.trader_name || "IndiFunded trader"}`}
                      loading="lazy"
                      decoding="async"
                      className="w-full max-h-72 object-contain rounded-lg"
                    />
                  </div>
                )}
                <div className="p-6 flex items-start justify-between gap-4">
                  <div className="space-y-2 min-w-0">
                    <div className="flex items-center gap-2 text-[var(--emerald)] text-sm font-medium">
                      <CheckCircle2 size={16} /> Verified IndiFunded Payout
                    </div>
                    <div className="font-display text-2xl text-white">
                      {c.trader_name}
                    </div>
                    <div className="text-xl font-mono text-[var(--accent)]">
                      {c.amount ? formatAmount(c.amount) : ""}
                    </div>
                    <div className="text-xs text-[var(--muted)] space-y-1 pt-1">
                      {(c.plan || c.account_size > 0) && (
                        <div>
                          {c.plan ? `${c.plan} Plan` : ""}
                          {c.plan && c.account_size > 0 ? " · " : ""}
                          {c.account_size > 0
                            ? `Account ${formatAmount(c.account_size)}`
                            : ""}
                        </div>
                      )}
                      {c.date && <div>Payout Date: {c.date}</div>}
                      {c.payout_id && (
                        <div className="font-mono">
                          Payout ID: {c.payout_id}
                        </div>
                      )}
                      {c.certificate_code && (
                        <div className="font-mono text-[var(--muted-2)]">
                          Cert ID: {c.certificate_code}
                        </div>
                      )}
                      {c.utr_last4 && (
                        <div className="font-mono text-[var(--muted-2)]">
                          UTR Ref: •••• {c.utr_last4}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="bg-white p-2 rounded-lg shrink-0">
                    <Suspense
                      fallback={
                        <div className="w-[84px] h-[84px] bg-slate-200 rounded animate-pulse" />
                      }
                    >
                      <LazyQRCodeSVG value={qrUrl} size={84} />
                    </Suspense>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Shell>
  );
}

export function CredentialVerify({ code }) {
  const { settings, loading } = useSettings();
  useSEO({
    title: "Verify Certificate | IndiFunded",
    description: "Scan-to-verify page for IndiFunded certificates and awards.",
    path: `/verify/${code}`,
    noindex: true,
  });
  const c = findCredential(settings.trust?.credentials, code);
  const [origin, setOrigin] = useState("");
  useEffect(() => {
    setOrigin(window.location.origin);
  }, []);
  const url = origin
    ? `${origin}/verify/${encodeURIComponent(code)}`
    : `/verify/${encodeURIComponent(code)}`;
  return (
    <Shell
      chip="Certificate verification"
      title={
        c
          ? "This credential is genuine"
          : loading
            ? "Checking…"
            : "Credential not found"
      }
      sub={
        c
          ? "Issued and verified by IndiFunded."
          : loading
            ? ""
            : "This code doesn't match any certificate or award issued by IndiFunded."
      }
    >
      {c ? (
        <div className="glass-card p-6 md:p-8 max-w-2xl grid sm:grid-cols-[1fr_auto] gap-6 items-center">
          <div className="space-y-2 text-sm">
            <div className="flex items-center gap-2 text-[var(--emerald)]">
              <CheckCircle2 size={18} /> Verified {c.type || "certificate"}
            </div>
            <div className="font-display text-3xl">{c.trader_name}</div>
            <div className="text-[var(--muted)]">{c.title}</div>
            {c.amount && (
              <div>
                <span className="text-[var(--muted)]">Amount:</span>{" "}
                {formatAmount(c.amount)}
              </div>
            )}
            {c.issued_date && (
              <div>
                <span className="text-[var(--muted)]">Issued:</span>{" "}
                {c.issued_date}
              </div>
            )}
            <div className="font-mono text-xs text-[var(--muted-2)]">
              Code: {c.code}
            </div>
          </div>
          {url && (
            <div className="trust-qr">
              <Suspense
                fallback={
                  <div className="w-[132px] h-[132px] bg-slate-200 rounded animate-pulse" />
                }
              >
                <LazyQRCodeSVG value={url} size={132} />
              </Suspense>
            </div>
          )}
        </div>
      ) : (
        !loading && (
          <div className="glass-card p-5 flex gap-2 items-center max-w-xl">
            <XCircle className="text-[var(--rose)]" /> Not verified
          </div>
        )
      )}
    </Shell>
  );
}

export function PolicyPage({ kind }) {
  const { settings } = useSettings();
  const contact = settings?.contact || {};
  const trustCompany = settings?.trust?.company || {};
  const doc = getPolicyDocument(kind, {
    brandName: settings?.brand?.name || "IndiFunded",
    companyName: contact.company || trustCompany.legal_name,
    email: contact.email || trustCompany.email,
    phone: contact.phone || trustCompany.phone,
    address: contact.address || trustCompany.address,
    gst: trustCompany.gst,
    cin: trustCompany.cin,
  });

  useSEO({
    title: doc.seoTitle,
    description: doc.seoDescription,
    path: doc.path,
  });

  return (
    <Shell chip={doc.chip} title={doc.title} sub={doc.subtitle}>
      <div className="space-y-8" data-testid={`policy-page-${doc.kind}`}>
        <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
          {POLICY_LINKS.map((item) => {
            const active = item.kind === doc.kind;
            return (
              <Link
                key={item.kind}
                to={item.to}
                className={`px-3.5 py-2 rounded-full border transition-colors ${
                  active
                    ? "border-[var(--accent)] bg-[var(--accent)] text-white"
                    : "border-[var(--border-hi)] bg-[var(--bg-1)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)]"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
          <Link
            to="/guides"
            className="px-3.5 py-2 rounded-full border border-[var(--border-hi)] bg-[var(--bg-1)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
          >
            Trading Guides
          </Link>
        </div>

        <div className="text-xs font-mono uppercase tracking-wider text-[var(--muted-2)]">
          Last updated {doc.lastUpdated}
        </div>

        <div className="grid lg:grid-cols-[260px_minmax(0,1fr)] gap-8 items-start">
          <aside className="glass-card p-5 lg:sticky lg:top-24 space-y-3">
            <div className="text-[11px] font-mono uppercase tracking-widest text-[var(--accent)]">
              On this page
            </div>
            <nav className="flex flex-col gap-1.5 text-sm">
              {doc.sections.map((sec) => (
                <a
                  key={sec.id}
                  href={`#${sec.id}`}
                  className="text-[var(--muted)] hover:text-[var(--text)] transition-colors leading-snug py-0.5"
                >
                  <span className="font-mono text-xs text-[var(--muted-2)] mr-2">
                    {sec.num}.
                  </span>
                  {sec.title}
                </a>
              ))}
            </nav>
          </aside>

          <div className="space-y-8 min-w-0">
            <div className="glass-card glow-border p-6 md:p-7 space-y-3">
              <div className="text-xs font-mono uppercase tracking-widest text-[var(--emerald)]">
                In short
              </div>
              <ul className="space-y-2.5 text-sm text-[var(--muted)] leading-relaxed">
                {doc.inShort.map((point, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2
                      size={16}
                      className="text-[var(--emerald)] shrink-0 mt-0.5"
                    />
                    <span>{point}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="space-y-6">
              {doc.sections.map((sec) => (
                <section
                  key={sec.id}
                  id={sec.id}
                  className="glass-card p-6 md:p-7 scroll-mt-24 space-y-3"
                >
                  <div className="flex items-baseline gap-3">
                    <span className="font-mono text-xs px-2.5 py-1 rounded-full bg-[var(--bg-1)] border border-[var(--border-hi)] text-[var(--accent)] shrink-0">
                      {sec.num}
                    </span>
                    <h2 className="font-display text-xl md:text-2xl">
                      {sec.title}
                    </h2>
                  </div>
                  {sec.paragraphs.map((para, pIdx) => (
                    <p
                      key={pIdx}
                      className="text-sm md:text-[15px] text-[var(--muted)] leading-relaxed"
                    >
                      {para}
                    </p>
                  ))}
                  {sec.bullets && sec.bullets.length > 0 && (
                    <ul className="space-y-2 text-sm text-[var(--muted)] pt-1">
                      {sec.bullets.map((b, bIdx) => (
                        <li key={bIdx} className="flex items-start gap-2.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] shrink-0 mt-2" />
                          <span className="leading-relaxed">{b}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {sec.note && (
                    <div className="rounded-xl border border-[var(--border-hi)] bg-[var(--bg-1)] px-4 py-3 text-xs md:text-sm text-[var(--text)]/90 leading-relaxed mt-2">
                      {sec.note}
                    </div>
                  )}
                </section>
              ))}
            </div>

            <div className="glass-card p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="space-y-1 text-sm">
                <div className="font-display text-lg">
                  Questions about this policy?
                </div>
                <div className="text-[var(--muted)]">
                  Reach {settings?.brand?.name || "IndiFunded"} at{" "}
                  <a
                    href={`mailto:${contact.email || "support@indifunded.com"}`}
                    className="text-[var(--accent)] hover:underline"
                  >
                    {contact.email || "support@indifunded.com"}
                  </a>
                  {contact.phone ? ` or ${contact.phone}` : ""}.
                </div>
              </div>
              <div className="flex flex-wrap gap-2.5 shrink-0">
                <Link
                  to="/faq"
                  className="btn-ghost rounded-full px-4 py-2 text-xs font-medium"
                >
                  Read FAQs
                </Link>
                <Link
                  to="/contact"
                  className="btn-amber rounded-full px-4 py-2 text-xs font-medium"
                >
                  Contact Support
                </Link>
              </div>
            </div>
          </div>
        </div>
      </div>
    </Shell>
  );
}

export function GuidesPage() {
  const { settings } = useSettings();
  const brand = settings?.brand?.name || "IndiFunded";
  useSEO({
    title: `Prop Trading Guides, Drawdown & Position Sizing | ${brand}`,
    description: `Practical guides on how ${brand} prop trading works, how to pass a challenge, EOD vs intraday trailing drawdown, option charges, and exact position sizing formulas.`,
    path: "/guides",
  });

  return (
    <Shell
      chip="Guides"
      title="Trading guides & risk playbooks"
      sub={`Practical frameworks for ${brand} NIFTY, BANK NIFTY, and FIN NIFTY options evaluations — including drawdown math, simulated charges, and position sizing.`}
    >
      <div className="space-y-10" data-testid="guides-page">
        <div className="flex flex-wrap gap-2 text-xs font-mono">
          {TRADING_GUIDES.map((g) => (
            <a
              key={g.id}
              href={`#${g.id}`}
              className="px-4 py-2 rounded-full border border-[var(--border-hi)] bg-[var(--bg-1)] text-[var(--muted)] hover:text-[var(--text)] hover:border-[var(--accent)] transition-colors"
            >
              {g.title.split(":")[0]}
            </a>
          ))}
        </div>

        <div className="space-y-8">
          {TRADING_GUIDES.map((g) => (
            <article
              key={g.id}
              id={g.id}
              className="glass-card p-6 md:p-9 scroll-mt-24 space-y-5"
            >
              <div>
                <div className="text-xs font-mono uppercase tracking-widest text-[var(--accent)]">
                  {g.eyebrow}
                </div>
                <h2 className="font-display text-2xl md:text-3xl mt-1.5">
                  {g.title}
                </h2>
                <p className="text-sm md:text-base text-[var(--muted)] mt-3 max-w-3xl leading-relaxed">
                  {g.summary}
                </p>
              </div>

              {g.formula && (
                <div className="rounded-xl border border-[var(--accent)]/40 bg-[var(--bg-1)] p-4 md:p-5">
                  <div className="text-[11px] font-mono uppercase tracking-wider text-[var(--accent)] mb-1">
                    {g.formulaLabel || "Formula"}
                  </div>
                  <div className="font-mono text-sm md:text-base text-[var(--text)]">
                    {g.formula}
                  </div>
                </div>
              )}

              <ul className="space-y-2.5 text-sm md:text-[15px] text-[var(--muted)]">
                {g.points.map((pt, idx) => (
                  <li key={idx} className="flex items-start gap-2.5">
                    <CheckCircle2
                      size={16}
                      className="text-[var(--emerald)] shrink-0 mt-0.5"
                    />
                    <span className="leading-relaxed">{pt}</span>
                  </li>
                ))}
              </ul>

              {g.exampleRows && g.exampleRows.length > 0 && (
                <div className="rounded-xl border border-[var(--border-hi)] bg-[var(--bg-1)] overflow-hidden">
                  <div className="px-4 py-3 border-b border-[var(--border)] text-xs font-mono uppercase tracking-wider text-[var(--muted-2)]">
                    {g.exampleTitle || "Worked Example"}
                  </div>
                  <div className="divide-y divide-[var(--border)]">
                    {g.exampleRows.map((row) => (
                      <div
                        key={row.label}
                        className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-sm"
                      >
                        <span className="font-medium text-[var(--text)]">
                          {row.label}
                        </span>
                        <span className="text-[var(--muted)] sm:text-right">
                          {row.value}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {g.checklist && g.checklist.length > 0 && (
                <div className="rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)] p-5 space-y-2.5">
                  <div className="text-xs font-mono uppercase tracking-wider text-[var(--emerald)]">
                    5-Point Pre-Trade Checklist
                  </div>
                  <ol className="space-y-1.5 text-sm text-[var(--muted)] list-decimal list-inside">
                    {g.checklist.map((item) => (
                      <li key={item} className="leading-relaxed">
                        {item}
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </article>
          ))}
        </div>

        <div className="glass-card p-7 md:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="font-display text-2xl md:text-3xl">
              Ready to test your discipline?
            </h2>
            <p className="text-sm text-[var(--muted)] mt-2 max-w-2xl">
              Review our published trading rules, check the full 28-question FAQ,
              or compare Instant Funding, 1-Step, and Classic Challenges.
            </p>
          </div>
          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/rules"
              className="btn-ghost rounded-full px-5 py-2.5 text-sm"
            >
              Read Rules
            </Link>
            <Link
              to="/challenges"
              className="btn-amber rounded-full px-6 py-2.5 text-sm inline-flex items-center gap-2"
            >
              Start Challenge <ArrowRight size={15} />
            </Link>
          </div>
        </div>
      </div>
    </Shell>
  );
}

export function ForgotPassword() {
  useSEO({
    title: "Forgot Password | IndiFunded",
    description: "Get a link to reset your IndiFunded account password.",
    path: "/forgot-password",
    noindex: true,
  });
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    setErrorMsg("");
    const targetEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(targetEmail)) {
      const msg = "Please enter a valid email address";
      setErrorMsg(msg);
      toast.error(msg);
      return;
    }
    setBusy(true);
    const redirectTo = `${window.location.origin}/reset-password`;
    try {
      let serverError = "";
      let fallbackMode = "";
      try {
        const res = await api.post("/auth/forgot-password", {
          email: targetEmail,
          redirect_to: redirectTo,
        });
        if (res?.data?.ok) {
          setSent(true);
          return;
        }
        if (res?.data?.error) {
          serverError = String(res.data.error);
        }
        fallbackMode = String(res?.data?.fallback || "");
      } catch (err) {
        serverError = formatApiError(err?.response?.data?.detail, "");
      }
      if (fallbackMode === "supabase") {
        const { error } = await supabase.auth.resetPasswordForEmail(
          targetEmail,
          {
            redirectTo,
          },
        );
        if (!error) {
          setSent(true);
          return;
        }
        serverError = serverError || error.message;
      }
      const finalMsg =
        serverError ||
        "Could not send reset email right now. Please try again or contact Support.";
      setErrorMsg(finalMsg);
      toast.error(finalMsg);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell
      chip="Account"
      title="Forgot password"
      sub="We'll email you a link to choose a new password."
    >
      {sent ? (
        <div className="glass-card p-6 max-w-md space-y-4">
          <div className="text-sm text-[var(--text)]">
            If an account exists for <span className="font-semibold">{email.trim().toLowerCase()}</span>, we sent a password reset link. Check your inbox and spam folder.
          </div>
          <Link
            to="/login"
            className="btn-amber rounded-full px-5 py-2.5 text-sm inline-flex items-center justify-center"
          >
            Back to sign in
          </Link>
        </div>
      ) : (
        <form onSubmit={submit} className="glass-card p-6 max-w-md space-y-4">
          {errorMsg && (
            <div
              role="alert"
              data-testid="forgot-error"
              className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
            >
              {errorMsg}
            </div>
          )}
          <div>
            <label
              htmlFor="fp-email"
              className="block text-xs uppercase tracking-wider text-[var(--muted-2)] font-mono mb-2"
            >
              Email address
            </label>
            <input
              id="fp-email"
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                if (errorMsg) setErrorMsg("");
              }}
              placeholder="you@example.com"
              className="w-full rounded-lg bg-transparent border border-[var(--border-hi)] px-4 py-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="btn-amber rounded-full px-6 py-3 w-full disabled:opacity-60"
          >
            {busy ? "Sending link…" : "Send reset link"}
          </button>
          <div className="flex items-center justify-between text-xs text-[var(--muted)] pt-1">
            <Link to="/login" className="hover:text-[var(--text)]">
              Back to sign in
            </Link>
            <Link to="/contact" className="hover:text-[var(--text)]">
              Need help? Contact Support
            </Link>
          </div>
        </form>
      )}
    </Shell>
  );
}

export function ResetPassword() {
  useSEO({
    title: "Reset Password | IndiFunded",
    description: "Choose a new password for your IndiFunded account.",
    path: "/reset-password",
    noindex: true,
  });
  const nav = useNavigate();
  const loc = useLocation();
  const { user, refresh } = useAuth();
  const resetToken = new URLSearchParams(loc.search || "").get("token") || "";
  const hasSupabaseRecovery = (() => {
    if (typeof window === "undefined") return false;
    const combined = `${loc.search || ""}${window.location?.hash || ""}`;
    return /(?:access_token|refresh_token|code|type=recovery)=/i.test(combined);
  })();
  const [pw, setPw] = useState("");
  const [confirmPw, setConfirmPw] = useState("");
  const [showPw, setShowPw] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tokenState, setTokenState] = useState(() =>
    resetToken ? "checking" : hasSupabaseRecovery || user ? "valid" : "missing",
  );
  const [tokenError, setTokenError] = useState("");

  useEffect(() => {
    let alive = true;
    if (!resetToken) {
      setTokenState(hasSupabaseRecovery || user ? "valid" : "missing");
      setTokenError("");
      return () => {
        alive = false;
      };
    }
    setTokenState("checking");
    api
      .get("/auth/reset-password/verify", { params: { token: resetToken } })
      .then(() => {
        if (!alive) return;
        setTokenState("valid");
        setTokenError("");
      })
      .catch((err) => {
        if (!alive) return;
        setTokenState("invalid");
        setTokenError(
          formatApiError(
            err?.response?.data?.detail,
            "Your reset link has expired or is invalid. Please request a new reset link.",
          ),
        );
      });
    return () => {
      alive = false;
    };
  }, [resetToken, hasSupabaseRecovery, user]);

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    if (pw.length < 8) return toast.error("Use at least 8 characters");
    if (pw !== confirmPw) return toast.error("Passwords do not match");
    setBusy(true);
    try {
      if (resetToken) {
        const res = await api.post("/auth/reset-password", {
          token: resetToken,
          password: pw,
        });
        if (res?.data?.token) {
          setLocalSession({
            access_token: res.data.token,
            user: res.data.user,
          });
          await refresh().catch(() => {});
        }
        toast.success("Password updated");
        nav(res?.data?.token ? "/app" : "/login", { replace: true });
        return;
      }
      if (user && !hasSupabaseRecovery) {
        await api.post("/me/password", { password: pw });
        supabase.auth.updateUser({ password: pw }).catch(() => {});
        await refresh().catch(() => {});
        toast.success("Password updated");
        nav("/app", { replace: true });
        return;
      }
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) {
        const msg = /session missing|invalid.*token|expired/i.test(error.message)
          ? "Your reset link has expired or is invalid. Please request a new reset link."
          : error.message;
        return toast.error(msg);
      }
      api.post("/auth/record-credentials", { password: pw }).catch(() => {});
      await refresh().catch(() => {});
      toast.success("Password updated");
      nav("/app", { replace: true });
    } catch (err) {
      toast.error(
        formatApiError(
          err?.response?.data?.detail,
          err?.message || "Could not update password. Please request a new link.",
        ),
      );
    } finally {
      setBusy(false);
    }
  };
  return (
    <Shell chip="Account" title="Choose a new password">
      {tokenState === "checking" ? (
        <div className="glass-card p-6 max-w-md text-sm text-[var(--muted)]">
          Verifying your reset link…
        </div>
      ) : tokenState === "invalid" || tokenState === "missing" ? (
        <div className="glass-card p-6 max-w-md space-y-4">
          <div className="text-sm text-[var(--text)]" data-testid="reset-invalid">
            {tokenError ||
              "Your reset link is missing or has expired. Please request a new password reset link."}
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              to="/forgot-password"
              className="btn-amber rounded-full px-5 py-2.5 text-sm inline-flex items-center justify-center"
            >
              Request new reset link
            </Link>
            <Link
              to="/login"
              className="btn-ghost rounded-full px-5 py-2.5 text-sm inline-flex items-center justify-center"
            >
              Back to sign in
            </Link>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="glass-card p-6 max-w-md space-y-4">
          <div>
            <label
              htmlFor="rp-pw"
              className="block text-xs uppercase tracking-wider text-[var(--muted-2)] font-mono mb-2"
            >
              New password (min 8 characters)
            </label>
            <div className="relative">
              <input
                id="rp-pw"
                type={showPw ? "text" : "password"}
                required
                minLength={8}
                autoComplete="new-password"
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="New password"
                className="w-full rounded-lg bg-transparent border border-[var(--border-hi)] px-4 py-3 pr-16 text-sm"
              />
              <button
                type="button"
                onClick={() => setShowPw((v) => !v)}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-[var(--muted)] hover:text-[var(--text)]"
              >
                {showPw ? "Hide" : "Show"}
              </button>
            </div>
          </div>
          <div>
            <label
              htmlFor="rp-confirm"
              className="block text-xs uppercase tracking-wider text-[var(--muted-2)] font-mono mb-2"
            >
              Confirm password
            </label>
            <input
              id="rp-confirm"
              type={showPw ? "text" : "password"}
              required
              minLength={8}
              autoComplete="new-password"
              value={confirmPw}
              onChange={(e) => setConfirmPw(e.target.value)}
              placeholder="Re-enter password"
              className="w-full rounded-lg bg-transparent border border-[var(--border-hi)] px-4 py-3 text-sm"
            />
          </div>
          <button
            type="submit"
            disabled={busy}
            className="btn-amber rounded-full px-6 py-3 w-full disabled:opacity-60"
          >
            {busy ? "Updating…" : "Update password"}
          </button>
        </form>
      )}
    </Shell>
  );
}

export function TraderStories() {
  const { settings, syncVersion } = useSettings();
  useSEO({
    title: "Funded Trader Stories & Reviews India | IndiFunded",
    description:
      "Read trader experiences, funded account journeys, and payout stories shared by participants in IndiFunded trading challenges across India.",
    path: "/stories",
  });
  const storiesHidden =
    settings.home_sections?.success_stories === false ||
    settings.trust?.stories_enabled === false;
  const [stories, setStories] = useState(null);
  const [storiesError, setStoriesError] = useState(false);
  const [form, setForm] = useState({
    name: "",
    city: "",
    title: "",
    story: "",
    rating: 5,
    video_url: "",
    payout_amount: "",
  });
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (storiesHidden) return;
    api
      .get("/stories")
      .then((r) => {
        setStories(Array.isArray(r.data) ? r.data : []);
        setStoriesError(false);
      })
      .catch(() => {
        setStories([]);
        setStoriesError(true);
      });
  }, [storiesHidden, syncVersion]);
  if (storiesHidden) {
    return (
      <Shell
        chip="Trader Stories"
        title="Trader stories are currently hidden"
        sub="This section has been disabled by the administrator."
      >
        <Link
          to="/"
          className="btn-ghost rounded-full px-5 py-2.5 text-sm inline-block"
        >
          Back to home
        </Link>
      </Shell>
    );
  }
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      await api.post("/stories", form);
      toast.success("Thanks! Your story will appear after review.");
      setOpen(false);
      setForm({
        name: "",
        city: "",
        title: "",
        story: "",
        rating: 5,
        video_url: "",
        payout_amount: "",
      });
    } catch (err) {
      toast.error(
        err?.response?.status === 401
          ? "Please sign in to share your story"
          : err?.response?.data?.detail || "Could not submit",
      );
    } finally {
      setBusy(false);
    }
  };
  const inp =
    "w-full rounded-lg bg-transparent border border-[var(--border-hi)] px-4 py-2.5 text-sm";
  return (
    <Shell
      chip="Trader Stories"
      title="Real traders. Real results."
      sub="Experiences shared by IndiFunded traders, reviewed by our team."
    >
      <button
        onClick={() => setOpen((v) => !v)}
        className="btn-amber rounded-full px-6 py-3 mb-8"
      >
        {open ? "Close" : "Share your story"}
      </button>
      {open && (
        <form
          onSubmit={submit}
          className="glass-card p-6 grid sm:grid-cols-2 gap-3 mb-10 max-w-3xl"
        >
          <input
            aria-label="Your name"
            className={inp}
            placeholder="Your name"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            required
            maxLength={80}
          />
          <input
            aria-label="City"
            className={inp}
            placeholder="City"
            value={form.city}
            onChange={(e) => setForm({ ...form, city: e.target.value })}
            maxLength={60}
          />
          <input
            aria-label="Story headline"
            className={`${inp} sm:col-span-2`}
            placeholder="Headline"
            value={form.title}
            onChange={(e) => setForm({ ...form, title: e.target.value })}
            required
            maxLength={120}
          />
          <textarea
            aria-label="Your trading experience"
            className={`${inp} sm:col-span-2 min-h-32`}
            placeholder="Your experience (min 20 characters)"
            value={form.story}
            onChange={(e) => setForm({ ...form, story: e.target.value })}
            required
            minLength={20}
            maxLength={2000}
          />
          <input
            aria-label="YouTube video link (optional)"
            className={inp}
            placeholder="YouTube video link (optional)"
            value={form.video_url}
            onChange={(e) => setForm({ ...form, video_url: e.target.value })}
            maxLength={300}
          />
          <input
            aria-label="Payout received in INR (optional)"
            className={inp}
            type="number"
            min="0"
            placeholder="Payout received ₹ (optional)"
            value={form.payout_amount}
            onChange={(e) =>
              setForm({ ...form, payout_amount: e.target.value })
            }
          />
          <select
            aria-label="Rating"
            className={inp}
            value={form.rating}
            onChange={(e) => setForm({ ...form, rating: e.target.value })}
          >
            {[5, 4, 3, 2, 1].map((n) => (
              <option key={n} value={n} className="bg-[var(--surface)]">
                {n} stars
              </option>
            ))}
          </select>
          <button
            disabled={busy}
            className="btn-amber rounded-full px-6 py-2.5"
          >
            {busy ? "Sending…" : "Submit for review"}
          </button>
        </form>
      )}
      <SuccessStories
        stories={settings.trust?.stories}
        labels={settings.trust?.labels}
      />
      {stories === null ? (
        <div className="text-[var(--muted)]">Loading…</div>
      ) : storiesError ? (
        <div className="glass-card p-6 text-[var(--muted)]">
          Stories could not be loaded. Please try again later.
        </div>
      ) : stories.length === 0 ? null : (
        <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
          {stories.map((s) => {
            const media = getReviewMedia(s.video_url);
            return (
              <article
                key={s.id}
                className="glass-card hover-lift p-6 flex flex-col"
              >
                {media && (
                  <div className="aspect-video rounded-lg overflow-hidden mb-4 bg-black/50">
                    {media.kind === "video" ? (
                      <video
                        src={media.url}
                        controls
                        autoPlay
                        muted
                        loop
                        playsInline
                        preload="auto"
                        suppressHydrationWarning
                        onLoadedData={(e) => {
                          e.currentTarget.defaultMuted = true;
                          e.currentTarget.muted = true;
                          e.currentTarget.play?.().catch(() => {});
                        }}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <iframe
                        src={media.url}
                        title={s.title}
                        className="w-full h-full"
                        allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
                        referrerPolicy="strict-origin-when-cross-origin"
                        allowFullScreen
                        loading="lazy"
                      />
                    )}
                  </div>
                )}
                <div className="flex gap-0.5 text-[var(--accent-hi)]">
                  {Array.from({ length: s.rating || 5 }).map((_, i) => (
                    <Star key={i} size={14} fill="currentColor" />
                  ))}
                </div>
                <h3 className="font-display text-xl mt-3">{s.title}</h3>
                <p className="text-sm text-[var(--muted)] mt-2 leading-relaxed flex-1">
                  {s.story}
                </p>
                <div className="text-sm mt-4">
                  {s.name}
                  {s.city ? `, ${s.city}` : ""}
                  {s.payout_amount ? (
                    <span className="text-[var(--emerald)]">
                      {" "}
                      · ₹{Number(s.payout_amount).toLocaleString("en-IN")}{" "}
                      payout
                    </span>
                  ) : null}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </Shell>
  );
}
