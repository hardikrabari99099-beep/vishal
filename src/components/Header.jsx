import { Link, NavLink, useLocation } from "@/lib/router-compat";
import { Menu, X, User, LayoutDashboard } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useSettings } from "../context/SettingsContext";
import { useAuth } from "../context/AuthContext";
import { api } from "../lib/api";
import BrandLogo from "./BrandLogo";

const baseLinks = [
  { to: "/", label: "Home" },
  { to: "/challenges", label: "Challenges" },
  { to: "/rules", label: "Rules" },
  { to: "/payouts", label: "Payouts" },
  { to: "/leaderboard", label: "Leaderboard" },
  { to: "/gallery", label: "Gallery", flag: "gallery" },
  { to: "/league", label: "Trader League", flag: "league" },
  { to: "/blog", label: "Blog" },
  { to: "/refer", label: "Refer & Earn" },
  { to: "/faq", label: "FAQ" },
  { to: "/contact", label: "Contact" },
];

export const Header = () => {
  const [open, setOpen] = useState(false);
  const {
    settings,
    syncVersion,
    leagueEnabled: initialLeagueEnabled,
  } = useSettings();
  const [leagueEnabled, setLeagueEnabled] = useState(() =>
    typeof initialLeagueEnabled === "boolean" ? initialLeagueEnabled : false,
  );
  const { user } = useAuth();
  const loc = useLocation();
  const headerRef = useRef(null);

  useEffect(() => {
    setOpen(false);
  }, [loc.pathname, loc.search]);

  useEffect(() => {
    if (!open || typeof document === "undefined") return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onPointerDown = (e) => {
      if (headerRef.current && !headerRef.current.contains(e.target)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e) => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  useEffect(() => {
    let alive = true;
    let isFresh = false;
    if (typeof initialLeagueEnabled === "boolean" && syncVersion === 0) {
      setLeagueEnabled(initialLeagueEnabled);
      try {
        if (typeof window !== "undefined") {
          window.localStorage.setItem(
            "if_league_enabled_v1",
            String(initialLeagueEnabled),
          );
          window.localStorage.setItem(
            "if_league_enabled_ts_v1",
            String(Date.now()),
          );
        }
      } catch {
        // ignore storage errors
      }
      return () => {
        alive = false;
      };
    }
    if (typeof window !== "undefined") {
      try {
        const tsRaw = window.localStorage.getItem("if_league_enabled_ts_v1");
        const cached = window.localStorage.getItem("if_league_enabled_v1");
        if (cached === "true" || cached === "false") {
          setLeagueEnabled(cached === "true");
          if (tsRaw && Date.now() - Number(tsRaw) < 120_000) {
            isFresh = true;
          }
        }
      } catch {
        // ignore storage errors
      }
    }
    if (isFresh && syncVersion === 0) {
      return () => {
        alive = false;
      };
    }
    api
      .get("/league/config", {
        params: syncVersion > 0 ? { _refresh: syncVersion } : undefined,
      })
      .then((r) => {
        if (!alive) return;
        const enabled = !!r.data?.enabled;
        setLeagueEnabled(enabled);
        try {
          if (typeof window !== "undefined") {
            window.localStorage.setItem(
              "if_league_enabled_v1",
              String(enabled),
            );
            window.localStorage.setItem(
              "if_league_enabled_ts_v1",
              String(Date.now()),
            );
          }
        } catch {
          // ignore storage errors
        }
      })
      .catch(() => {
        if (alive) setLeagueEnabled(false);
      });
    return () => {
      alive = false;
    };
  }, [syncVersion, initialLeagueEnabled]);
  const galleryEnabled = settings.gallery?.enabled !== false;
  const links = baseLinks.filter((l) => {
    if (l.flag === "league") return leagueEnabled;
    if (l.flag === "gallery") return galleryEnabled;
    return true;
  });
  const dashHref = user ? (user.role === "admin" ? "/admin" : "/app") : null;
  return (
    <header
      ref={headerRef}
      className="site-header sticky top-0 z-50"
      data-testid="site-header"
    >
      <div className="container-xl flex items-center justify-between gap-2 sm:gap-4 py-2.5 sm:py-3 md:py-3.5">
        <Link
          to="/"
          className="inline-flex items-center min-w-0 shrink-0 shared-brand-el"
          data-testid="logo-link"
        >
          <BrandLogo size="md" />
        </Link>
        <nav className="hidden lg:flex items-center gap-3 xl:gap-5 min-w-0">
          {links.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.to === "/"}
              className={({ isActive }) =>
                `link-underline whitespace-nowrap shrink-0 text-[13px] xl:text-sm font-medium transition-colors ${isActive ? "text-[var(--accent-hi)]" : "text-[var(--muted)] hover:text-[var(--text)]"}`
              }
              data-testid={`nav-${l.label.toLowerCase()}`}
            >
              {l.label}
            </NavLink>
          ))}
        </nav>
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          {user ? (
            <Link
              to={dashHref}
              className="btn-ghost px-3.5 py-2 xl:px-4 rounded-full text-[13px] xl:text-sm whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              data-testid="header-dashboard"
            >
              <LayoutDashboard size={14} /> Dashboard
            </Link>
          ) : (
            <Link
              to="/login"
              className="btn-ghost px-3.5 py-2 xl:px-4 rounded-full text-[13px] xl:text-sm whitespace-nowrap shrink-0 inline-flex items-center gap-2"
              data-testid="header-signin"
            >
              <User size={14} /> Sign in
            </Link>
          )}
          <Link
            to={user ? "/challenges" : "/login?next=/challenges"}
            className="btn-amber px-4 py-2 xl:px-5 rounded-full text-[13px] xl:text-sm whitespace-nowrap shrink-0 tx-morph shared-cta-el"
            data-testid="header-cta-start"
          >
            {settings.hero?.cta_primary || "Start Challenge"}
          </Link>
        </div>
        <button
          type="button"
          className="lg:hidden inline-flex items-center justify-center w-9 h-9 rounded-lg text-[var(--text)] hover:bg-white/5 transition-colors"
          aria-label={open ? "Close menu" : "Open menu"}
          aria-expanded={open}
          aria-controls="mobile-nav-drawer"
          onClick={() => setOpen((v) => !v)}
          data-testid="mobile-menu-toggle"
        >
          {open ? <X size={20} /> : <Menu size={20} />}
        </button>
      </div>
      {open && (
        <>
          <div
            className="lg:hidden fixed inset-x-0 top-full h-[100dvh] bg-black/55"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            id="mobile-nav-drawer"
            role="dialog"
            aria-label="Mobile navigation"
            className="lg:hidden absolute inset-x-0 top-full z-50 site-header-drawer border-t border-[var(--border)] shadow-2xl custom-scrollbar overflow-y-auto overscroll-contain touch-pan-y max-h-[calc(100dvh-64px)] tx-slide-y"
          >
            <div className="container-xl pt-3 pb-[calc(1.75rem+env(safe-area-inset-bottom,0px))] flex flex-col gap-1.5">
              {links.map((l) => (
                <Link
                  key={l.to}
                  to={l.to}
                  onClick={() => setOpen(false)}
                  className="py-2 text-[var(--muted)] hover:text-[var(--text)] transition-colors"
                  data-testid={`mnav-${l.label.toLowerCase()}`}
                >
                  {l.label}
                </Link>
              ))}
              {user ? (
                <Link
                  to={dashHref}
                  onClick={() => setOpen(false)}
                  className="btn-ghost px-5 py-2.5 rounded-full text-sm text-center mt-2 inline-flex items-center justify-center gap-2"
                >
                  <LayoutDashboard size={14} /> Dashboard
                </Link>
              ) : (
                <Link
                  to="/login"
                  onClick={() => setOpen(false)}
                  className="btn-ghost px-5 py-2.5 rounded-full text-sm text-center mt-2 inline-flex items-center justify-center gap-2"
                >
                  <User size={14} /> Sign in
                </Link>
              )}
              <Link
                to={user ? "/challenges" : "/login?next=/challenges"}
                onClick={() => setOpen(false)}
                className="btn-amber px-5 py-2.5 rounded-full text-sm text-center mt-2"
                data-testid="mobile-cta-start"
              >
                {settings.hero?.cta_primary || "Start Challenge"}
              </Link>
            </div>
          </div>
        </>
      )}
    </header>
  );
};
