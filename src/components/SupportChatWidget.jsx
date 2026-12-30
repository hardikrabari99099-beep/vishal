import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  ArrowRight,
  CheckCircle2,
  MessageCircle,
  PhoneCall,
  UserRound,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { api, formatApiError } from "../lib/api";
import { useAuth } from "../context/AuthContext";
import { useSettings } from "../context/SettingsContext";

const STORAGE_KEY = "if_support_chat_session_v2";
const SUPPORT_WHATSAPP_URL =
  "https://wa.me/919726136003?text=Hi%20IndiFunded%20Team%2C%20I%E2%80%99m%20interested%20in%20your%20funded%20trading%20program.%20I%E2%80%99d%20like%20to%20know%20more%20about%20the%20plans%2C%20rules%20and%20how%20to%20get%20started.";

function formatClockTime(date = new Date()) {
  try {
    return date
      .toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      })
      .toLowerCase();
  } catch {
    return "";
  }
}

function getInitials(name, email) {
  const cleanName = String(name || "").trim();
  if (cleanName) {
    const parts = cleanName.split(/\s+/).filter(Boolean);
    if (parts.length >= 2) {
      return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    }
    return cleanName.slice(0, 2).toUpperCase();
  }
  const cleanEmail = String(email || "").trim();
  if (cleanEmail) return cleanEmail.slice(0, 2).toUpperCase();
  return "YO";
}

function isValidEmail(val) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(val || "").trim());
}

export default function SupportChatWidget() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const brandName = settings?.brand?.name || "IndiFunded";

  const [open, setOpen] = useState(false);
  const [started, setStarted] = useState(false);
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [showCallPrompt, setShowCallPrompt] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [handoffLoading, setHandoffLoading] = useState(false);
  const [mode, setMode] = useState("ai"); // "ai" | "team"
  const [handoffType, setHandoffType] = useState(null); // null | "person" | "call"
  const [ticketId, setTicketId] = useState("");
  const [formError, setFormError] = useState("");
  const [hydrated, setHydrated] = useState(false);
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  const listEndRef = useRef(null);
  const inputRef = useRef(null);

  // Restore saved chat session from localStorage
  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const saved = JSON.parse(raw);
        if (saved && typeof saved === "object") {
          if (saved.email) setEmail(String(saved.email));
          if (saved.name) setName(String(saved.name));
          if (saved.phone) setPhone(String(saved.phone));
          if (saved.started && Array.isArray(saved.messages)) {
            setStarted(true);
            setMessages(saved.messages.slice(-40));
            setMode(saved.mode === "team" ? "team" : "ai");
            setHandoffType(
              saved.handoffType === "call" || saved.handoffType === "person"
                ? saved.handoffType
                : null,
            );
            setTicketId(String(saved.ticketId || ""));
          }
        }
      }
    } catch {
      // ignore storage errors
    } finally {
      setHydrated(true);
    }
  }, []);

  // Pre-fill signed-in trader info (skip admin accounts so owner Gmail is never shown in widget)
  useEffect(() => {
    if (!hydrated || !user || user.role === "admin") return;
    setEmail((prev) => prev || user.email || "");
    setName((prev) => prev || user.name || "");
    setPhone((prev) => prev || user.phone || "");
  }, [hydrated, user]);

  // Persist active session
  useEffect(() => {
    if (!hydrated || typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          started,
          email,
          name,
          phone,
          messages: messages.slice(-40),
          mode,
          handoffType,
          ticketId,
        }),
      );
    } catch {
      // ignore storage quota errors
    }
  }, [
    hydrated,
    started,
    email,
    name,
    phone,
    messages,
    mode,
    handoffType,
    ticketId,
  ]);

  // Auto-scroll to latest message
  useEffect(() => {
    if (!open) return;
    listEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, messages, sending, handoffLoading, showCallPrompt]);

  // Focus input when opened
  useEffect(() => {
    if (open && started) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [open, started]);

  // Close on Escape
  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const onKey = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  const handleStartChat = (e) => {
    e.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setFormError("Please enter a valid email address.");
      return;
    }
    setFormError("");
    setEmail(cleanEmail);
    setStarted(true);
    setMode("ai");
    setHandoffType(null);
    setTicketId("");
    setShowCallPrompt(false);
    setMessages([
      {
        id: `m-welcome-${Date.now()}`,
        role: "assistant",
        text: `Hi! Ask me anything about ${brandName} rules, Terms & Conditions, refunds, privacy, payouts, FAQs, or plans — in English or Hindi.`,
        time: formatClockTime(),
      },
    ]);
  };

  const handleNewChat = () => {
    setStarted(false);
    setMessages([]);
    setMode("ai");
    setHandoffType(null);
    setTicketId("");
    setShowCallPrompt(false);
    setInput("");
    setFormError("");
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    const text = input.trim();
    if (!text || sending || handoffLoading) return;

    const userMsg = {
      id: `m-user-${Date.now()}`,
      role: "user",
      text,
      time: formatClockTime(),
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput("");
    setSending(true);

    try {
      if (mode === "team") {
        const { data } = await api.post(
          "/support-chat/message",
          {
            email: email.trim().toLowerCase(),
            name: name.trim(),
            phone: phone.trim(),
            message: text,
            mode,
            request_type: handoffType || "person",
            ticket_id: ticketId || undefined,
            page_url: typeof window !== "undefined" ? window.location.href : "",
            history: messages.slice(-8).map((m) => ({
              role: m.role,
              text: m.text,
              time: m.time,
            })),
          },
          { timeout: 30000 },
        );
        if (data?.ticket_id) setTicketId(data.ticket_id);
        setMessages((prev) => [
          ...prev,
          {
            id: `m-team-${Date.now()}`,
            role: "assistant",
            text: "Thanks — I've added your message to our support team's inbox. We'll follow up by email soon.",
            time: formatClockTime(),
          },
        ]);
      } else {
        const aiMsgId = `m-ai-${Date.now()}`;
        const aiTime = formatClockTime();
        const controller = new AbortController();
        const abortTimer = setTimeout(() => controller.abort(), 25000);
        let resp;
        try {
          resp = await fetch("/api/support-chat/message", {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Accept: "text/event-stream",
            },
            body: JSON.stringify({
              email: email.trim().toLowerCase(),
              name: name.trim(),
              phone: phone.trim(),
              message: text,
              mode: "ai",
              stream: true,
              request_type: handoffType || "person",
              ticket_id: ticketId || undefined,
              page_url:
                typeof window !== "undefined" ? window.location.href : "",
              history: messages.slice(-8).map((m) => ({
                role: m.role,
                text: m.text,
                time: m.time,
              })),
            }),
            signal: controller.signal,
          });
        } catch (fetchErr) {
          clearTimeout(abortTimer);
          if (fetchErr?.name === "AbortError") {
            const timeoutErr = new Error("timeout");
            timeoutErr.code = "ECONNABORTED";
            throw timeoutErr;
          }
          throw fetchErr;
        }

        const ctype = String(resp.headers.get("content-type") || "");
        if (!resp.ok) {
          clearTimeout(abortTimer);
          let detail = "";
          try {
            const errJson = await resp.json();
            detail = String(errJson?.detail || "");
          } catch {
            // ignore non-json error body
          }
          const httpErr = new Error(detail || "Request failed");
          httpErr.response = { data: { detail } };
          throw httpErr;
        }

        if (ctype.includes("text/event-stream") && resp.body?.getReader) {
          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";
          let acc = "";
          let inserted = false;
          let streamErr = "";
          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const chunks = buffer.split("\n\n");
              buffer = chunks.pop() || "";
              for (const chunk of chunks) {
                const line = chunk
                  .split("\n")
                  .find((l) => l.startsWith("data:"));
                if (!line) continue;
                let payload = null;
                try {
                  payload = JSON.parse(line.slice(5).trim());
                } catch {
                  continue;
                }
                if (payload?.type === "delta" && payload.text) {
                  acc += payload.text;
                  if (!inserted) {
                    inserted = true;
                    setSending(false);
                    setMessages((prev) => [
                      ...prev,
                      {
                        id: aiMsgId,
                        role: "assistant",
                        text: acc,
                        time: aiTime,
                      },
                    ]);
                  } else {
                    const snapshot = acc;
                    setMessages((prev) =>
                      prev.map((m) =>
                        m.id === aiMsgId ? { ...m, text: snapshot } : m,
                      ),
                    );
                  }
                } else if (payload?.type === "error") {
                  streamErr = String(payload.detail || "");
                }
              }
            }
          } finally {
            clearTimeout(abortTimer);
          }

          if (!inserted) {
            if (streamErr) {
              const sErr = new Error(streamErr);
              sErr.response = { data: { detail: streamErr } };
              throw sErr;
            }
            setMessages((prev) => [
              ...prev,
              {
                id: aiMsgId,
                role: "assistant",
                text: "I couldn't generate an answer right now. Click 'Talk to a person' below to reach our team directly.",
                time: aiTime,
              },
            ]);
          }
        } else {
          clearTimeout(abortTimer);
          const data = await resp.json();
          setMessages((prev) => [
            ...prev,
            {
              id: aiMsgId,
              role: "assistant",
              text:
                data?.reply ||
                "I couldn't generate an answer right now. Click 'Talk to a person' below to reach our team directly.",
              time: aiTime,
            },
          ]);
        }
      }
    } catch (err) {
      const isTimeout = err?.code === "ECONNABORTED";
      const detail = formatApiError(
        err?.response?.data?.detail,
        isTimeout
          ? "Response took too long. Please try again or click 'Talk to a person' below."
          : "Could not reach our assistant right now. Click 'Talk to a person' below to reach our team directly.",
      );
      setMessages((prev) => [
        ...prev,
        {
          id: `m-err-${Date.now()}`,
          role: "assistant",
          text: detail,
          time: formatClockTime(),
        },
      ]);
    } finally {
      setSending(false);
    }
  };

  const triggerHandoff = async (type, phoneOverride) => {
    if (handoffLoading || sending) return;
    setHandoffLoading(true);
    setShowCallPrompt(false);

    const usedPhone = String(phoneOverride ?? phone ?? "").trim();
    try {
      const { data } = await api.post("/support-chat/handoff", {
        type,
        email: email.trim().toLowerCase(),
        name: name.trim(),
        phone: usedPhone,
        ticket_id: ticketId || undefined,
        page_url: typeof window !== "undefined" ? window.location.href : "",
        messages: messages.slice(-25).map((m) => ({
          role: m.role,
          text: m.text,
          time: m.time,
        })),
      });

      setMode("team");
      setHandoffType(type);
      if (data?.ticket_id) setTicketId(data.ticket_id);

      const confirmationText =
        data?.reply_message ||
        (type === "call"
          ? "I've passed this to our support team. A person will reply here and follow up with you by email, usually within one business day. You asked for a call, so someone from the team will get in touch to arrange it."
          : "I've passed this to our support team. A person will reply here and follow up with you by email, usually within one business day.");

      setMessages((prev) => [
        ...prev,
        {
          id: `m-handoff-${Date.now()}`,
          role: "assistant",
          text: confirmationText,
          time: formatClockTime(),
        },
      ]);
      toast.success(
        type === "call"
          ? "Call request sent to our support team."
          : "Connected to our support team — notification sent.",
      );
    } catch (err) {
      toast.error(
        formatApiError(
          err?.response?.data?.detail,
          "Could not send request to support right now. Please try again.",
        ),
      );
    } finally {
      setHandoffLoading(false);
    }
  };

  const initials = getInitials(name, email);

  const widgetContent = (
    <div className="support-chat-root" data-testid="support-chat-widget">
      {open ? (
        <div className="support-chat-panel rounded-2xl border border-[var(--border-hi)] bg-[var(--bg-1)] text-[var(--text)] shadow-2xl flex flex-col overflow-hidden animate-fade-in">
          {/* Header */}
          <div className="px-4 py-3.5 border-b border-[var(--border)] bg-[var(--bg-2)] flex items-start justify-between gap-3 shrink-0">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="h-2 w-2 rounded-full bg-[var(--emerald)] shrink-0" />
                <h2 className="text-sm font-semibold text-[var(--text)] truncate">
                  {brandName} Support
                </h2>
              </div>
              <p className="text-[11px] text-[var(--muted)] mt-0.5 truncate">
                {mode === "team"
                  ? "With our team · we'll reply here and by email"
                  : "AI assistant · a person can take over anytime"}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close chat"
              className="p-1.5 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface)] transition-colors shrink-0"
            >
              <X size={16} />
            </button>
          </div>

          {!started ? (
            /* Pre-chat onboarding form */
            <form
              onSubmit={handleStartChat}
              className="flex-1 flex flex-col justify-between p-5 overflow-y-auto"
            >
              <div className="space-y-4">
                <p className="text-[13px] leading-relaxed text-[var(--muted)]">
                  Ask about challenges, rules, pricing, payouts or the platform.
                  Our AI assistant answers right away, and hands you to a person
                  when it can&apos;t.
                </p>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-chat-email"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Your email
                  </label>
                  <input
                    id="support-chat-email"
                    type="email"
                    required
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      if (formError) setFormError("");
                    }}
                    className="w-full rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--muted-2)] focus:outline-none focus:border-[var(--accent-hi)] focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="support-chat-name"
                    className="block text-xs font-medium text-[var(--text)]"
                  >
                    Name{" "}
                    <span className="font-normal text-[var(--muted-2)]">
                      (optional)
                    </span>
                  </label>
                  <input
                    id="support-chat-name"
                    type="text"
                    autoComplete="name"
                    placeholder="Your name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)] px-3.5 py-2.5 text-sm text-[var(--text)] placeholder:text-[var(--muted-2)] focus:outline-none focus:border-[var(--accent-hi)] focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                </div>

                {formError && (
                  <p className="text-xs text-[var(--rose)]">{formError}</p>
                )}

                <p className="text-xs leading-relaxed text-[var(--muted-2)]">
                  If the team needs to follow up, we&apos;ll reply to this
                  address.
                </p>
              </div>

              <div className="mt-5 space-y-2.5">
                <button
                  type="submit"
                  className="w-full rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hi)] text-white font-semibold text-sm py-3 px-4 transition-colors shadow-lg cursor-pointer"
                >
                  Start chat
                </button>
                <a
                  href={SUPPORT_WHATSAPP_URL}
                  target="_blank"
                  rel="noopener noreferrer"
                  data-testid="chat-whatsapp-btn"
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#25D366]/50 bg-[#25D366]/12 hover:bg-[#25D366]/22 text-[#34d399] font-semibold text-sm py-2.5 px-4 transition-colors"
                >
                  <MessageCircle size={15} className="shrink-0" />
                  Connect on WhatsApp
                </a>
              </div>
            </form>
          ) : (
            /* Active chat view */
            <>
              <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4 custom-scrollbar">
                {messages.map((m) => {
                  const isUser = m.role === "user";
                  if (isUser) {
                    return (
                      <div key={m.id} className="flex flex-col items-end gap-1">
                        <div className="flex items-end gap-2 max-w-[85%]">
                          <div className="rounded-2xl rounded-br-md bg-[var(--accent)] text-white px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words shadow-sm">
                            {m.text}
                          </div>
                          <span
                            className="h-7 w-7 rounded-full bg-[var(--surface)] border border-[var(--border-hi)] text-[10px] font-semibold text-[var(--text)] flex items-center justify-center shrink-0"
                            aria-hidden="true"
                          >
                            {initials}
                          </span>
                        </div>
                        <span className="text-[10px] text-[var(--muted-2)] pr-9">
                          You{m.time ? ` · ${m.time}` : ""}
                        </span>
                      </div>
                    );
                  }
                  return (
                    <div key={m.id} className="flex flex-col items-start gap-1">
                      <div className="max-w-[88%] rounded-2xl rounded-bl-md border border-[var(--border)] bg-[var(--bg-2)] text-[var(--text)] px-3.5 py-2.5 text-[13px] leading-relaxed whitespace-pre-wrap break-words">
                        {m.text}
                      </div>
                      <span className="text-[10px] text-[var(--muted-2)] pl-1">
                        AI assistant{m.time ? ` · ${m.time}` : ""}
                      </span>
                    </div>
                  );
                })}

                {(sending || handoffLoading) && (
                  <div className="flex flex-col items-start gap-1">
                    <div className="rounded-2xl rounded-bl-md border border-[var(--border)] bg-[var(--bg-2)] px-4 py-3 inline-flex items-center gap-1.5">
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--muted)] animate-bounce [animation-delay:-0.2s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--muted)] animate-bounce [animation-delay:-0.1s]" />
                      <span className="h-1.5 w-1.5 rounded-full bg-[var(--muted)] animate-bounce" />
                    </div>
                  </div>
                )}

                <div ref={listEndRef} />
              </div>

              {/* Optional compact phone prompt for Request a call */}
              {showCallPrompt && (
                <div className="px-4 py-2.5 border-t border-[var(--border)] bg-[var(--bg-2)] space-y-2 shrink-0">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-[var(--text)] flex items-center gap-1.5">
                      <PhoneCall size={13} className="text-[var(--emerald)]" />
                      Phone number for callback (optional)
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowCallPrompt(false)}
                      className="text-[11px] text-[var(--muted)] hover:text-[var(--text)]"
                    >
                      Cancel
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="tel"
                      placeholder="+91 98765 43210"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      className="flex-1 rounded-lg border border-[var(--border-hi)] bg-[var(--bg-1)] px-2.5 py-1.5 text-xs text-[var(--text)] placeholder:text-[var(--muted-2)] focus:outline-none focus:border-[var(--accent-hi)]"
                    />
                    <button
                      type="button"
                      disabled={handoffLoading}
                      onClick={() => triggerHandoff("call", phone)}
                      className="rounded-lg bg-[var(--accent)] hover:bg-[var(--accent-hi)] text-white text-xs font-semibold px-3 py-1.5 transition-colors disabled:opacity-50 shrink-0"
                    >
                      Request call
                    </button>
                  </div>
                </div>
              )}

              {/* Action links + input footer */}
              <div className="px-4 pt-2.5 pb-3 border-t border-[var(--border)] bg-[var(--bg-1)] shrink-0 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-3 flex-wrap">
                    {handoffType === "call" ? (
                      <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-medium">
                        <CheckCircle2 size={13} /> Call requested
                      </span>
                    ) : handoffType === "person" ? (
                      <>
                        <span className="inline-flex items-center gap-1 text-[var(--emerald)] font-medium">
                          <CheckCircle2 size={13} /> Team notified
                        </span>
                        <button
                          type="button"
                          disabled={handoffLoading || sending}
                          onClick={() => setShowCallPrompt(true)}
                          className="text-[var(--accent-hi)] hover:underline font-medium disabled:opacity-50"
                        >
                          Request a call
                        </button>
                      </>
                    ) : (
                      <>
                        <button
                          type="button"
                          disabled={handoffLoading || sending}
                          onClick={() => triggerHandoff("person")}
                          className="inline-flex items-center gap-1 text-[var(--accent-hi)] hover:underline font-medium disabled:opacity-50"
                          data-testid="talk-to-person-btn"
                        >
                          <UserRound size={12} /> Talk to a person
                        </button>
                        <button
                          type="button"
                          disabled={handoffLoading || sending}
                          onClick={() => setShowCallPrompt(true)}
                          className="inline-flex items-center gap-1 text-[var(--accent-hi)] hover:underline font-medium disabled:opacity-50"
                          data-testid="request-call-btn"
                        >
                          <PhoneCall size={12} /> Request a call
                        </button>
                      </>
                    )}
                    <a
                      href={SUPPORT_WHATSAPP_URL}
                      target="_blank"
                      rel="noopener noreferrer"
                      data-testid="chat-whatsapp-link"
                      className="inline-flex items-center gap-1 text-[#34d399] hover:underline font-medium"
                    >
                      <MessageCircle size={12} /> Connect on WhatsApp
                    </a>
                  </div>

                  <button
                    type="button"
                    onClick={handleNewChat}
                    className="text-[var(--muted)] hover:text-[var(--text)] transition-colors shrink-0"
                  >
                    New chat
                  </button>
                </div>

                <form
                  onSubmit={handleSendMessage}
                  className="flex items-center gap-2"
                >
                  <input
                    ref={inputRef}
                    type="text"
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    placeholder={
                      mode === "team"
                        ? "Add a message for the team..."
                        : "Type your question..."
                    }
                    className="flex-1 rounded-xl border border-[var(--border-hi)] bg-[var(--bg-2)] px-3.5 py-2.5 text-[13px] text-[var(--text)] placeholder:text-[var(--muted-2)] focus:outline-none focus:border-[var(--accent-hi)] focus:ring-2 focus:ring-[var(--accent-soft)]"
                  />
                  <button
                    type="submit"
                    disabled={!input.trim() || sending || handoffLoading}
                    aria-label="Send message"
                    className="h-10 w-10 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hi)] text-white flex items-center justify-center transition-colors disabled:opacity-45 shrink-0"
                  >
                    <ArrowRight size={17} />
                  </button>
                </form>

                <p className="text-[10px] leading-snug text-[var(--muted-2)]">
                  Answers come from an AI assistant using our published
                  policies. Not financial advice.
                </p>
              </div>
            </>
          )}
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Chat with us"
          data-testid="chat-with-us-trigger"
          className="support-chat-trigger"
        >
          <MessageCircle size={14} className="shrink-0" />
          <span>Chat with us</span>
        </button>
      )}
    </div>
  );

  if (mounted && typeof document !== "undefined" && document.body) {
    return createPortal(widgetContent, document.body);
  }
  return widgetContent;
}
