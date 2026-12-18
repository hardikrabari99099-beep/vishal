import { Header } from "./Header";
import { Footer } from "./Footer";
import AnnouncementBar from "./AnnouncementBar";
import ScrollProgress from "./ScrollProgress";
import PageBg3D from "./PageBg3D";
import SupportChatWidget from "./SupportChatWidget";
import { Outlet, useLocation } from "@/lib/router-compat";
import { useSettings } from "../context/SettingsContext";
import { getRouteTransitionClass } from "./MotionSystem";

export default function Layout() {
  const loc = useLocation();
  const { settings } = useSettings();
  const w = settings.widgets || {};
  return (
    <div className="min-h-screen flex flex-col grain relative">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[100] btn-amber px-4 py-2 rounded-full text-xs"
      >
        Skip to main content
      </a>
      {loc.pathname !== "/" && <PageBg3D />}
      {w.scroll_progress?.enabled !== false && <ScrollProgress />}
      <AnnouncementBar />
      <Header />
      <main
        id="main-content"
        key={loc.pathname}
        className={`flex-1 ${getRouteTransitionClass(loc.pathname)}`}
      >
        <Outlet />
      </main>
      <Footer />
      <SupportChatWidget />
    </div>
  );
}
