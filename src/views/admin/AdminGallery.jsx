import { useEffect, useRef, useState } from "react";
import { Link } from "@/lib/router-compat";
import {
  ArrowDown,
  ArrowUp,
  ExternalLink,
  Eye,
  EyeOff,
  Film,
  Home,
  Image as ImageIcon,
  Images,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { toast } from "sonner";
import { api, formatApiError } from "@/lib/api";
import {
  DEFAULT_SETTINGS,
  mergeSettings,
  useSettings,
} from "@/context/SettingsContext";
import {
  isFirebaseAdminUser,
  savePublicSiteConfigToFirestore,
} from "@/lib/firebase";
import { captureVideoPosterFile, uploadAdminMedia } from "@/lib/media-upload";
import { getReviewMedia, getReviewThumbnail } from "@/lib/review-media";
import { safeHttps } from "@/lib/trust";
import { useVideoPoster } from "@/lib/video-poster";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";

function AdminItemThumb({ item, thumb }) {
  const isVid = item?.kind === "video";
  const url = String(item?.url || "").trim();
  const autoPoster = useVideoPoster(isVid && url ? url : "", thumb || "");
  if (autoPoster) {
    return (
      <img
        src={autoPoster}
        alt={item?.title || "Gallery preview"}
        className="h-full w-full object-cover"
      />
    );
  }
  return isVid ? (
    <Film size={24} className="text-[var(--muted)]" />
  ) : (
    <ImageIcon size={24} className="text-[var(--muted)]" />
  );
}

function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function makeItemId() {
  return `gal-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function resolvePreviewThumb(item) {
  if (!item) return "";
  const poster = String(item.poster || "").trim();
  if (/^\/(?!\/)/.test(poster)) return poster;
  const safePoster = safeHttps(poster);
  if (safePoster) return safePoster;

  const url = String(item.url || "").trim();
  if (item.kind === "photo") {
    if (/^\/(?!\/)/.test(url)) return url;
    return safeHttps(url) || "";
  }
  const media = getReviewMedia(url);
  return media ? getReviewThumbnail(media, poster) || "" : "";
}

function isValidItemUrl(item) {
  const url = String(item?.url || "").trim();
  if (!url) return false;
  if (/^\/(?!\/)/.test(url)) return true;
  if (item.kind === "video") {
    return Boolean(getReviewMedia(url));
  }
  return Boolean(safeHttps(url));
}

export default function AdminGallery() {
  const { settings, reload, applySettings } = useSettings();
  const [fullSettings, setFullSettings] = useState(() =>
    deepClone(mergeSettings(DEFAULT_SETTINGS, settings)),
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState(null);
  const [uploadPct, setUploadPct] = useState(0);
  const [uploadingPosterIdx, setUploadingPosterIdx] = useState(null);
  const [hasUnsaved, setHasUnsaved] = useState(false);
  const dirtyRef = useRef(false);

  const gallery = fullSettings.gallery || {
    enabled: true,
    show_on_home: true,
    items: [],
  };
  const enabled = gallery.enabled !== false;
  const showOnHome = gallery.show_on_home !== false;
  const items = Array.isArray(gallery.items) ? gallery.items : [];

  useEffect(() => {
    let alive = true;
    api
      .get("/settings", {
        params: { _t: Date.now() },
        headers: { "Cache-Control": "no-cache" },
      })
      .then((res) => {
        if (!alive || dirtyRef.current) return;
        const data = res?.data && typeof res.data === "object" ? res.data : {};
        setFullSettings(deepClone(mergeSettings(DEFAULT_SETTINGS, data)));
      })
      .catch(() => {
        // Fallback to context settings already loaded
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  const updateGallery = (updater) => {
    dirtyRef.current = true;
    setHasUnsaved(true);
    setFullSettings((prev) => {
      const next = deepClone(prev);
      const current = next.gallery || { enabled: true, items: [] };
      next.gallery = updater(current);
      return next;
    });
  };

  const setItemField = (index, field, value) => {
    updateGallery((g) => {
      const nextItems = Array.isArray(g.items) ? [...g.items] : [];
      if (!nextItems[index]) return g;
      nextItems[index] = { ...nextItems[index], [field]: value };
      return { ...g, items: nextItems };
    });
  };

  const addItem = (kind = "video") => {
    updateGallery((g) => {
      const nextItems = Array.isArray(g.items) ? [...g.items] : [];
      nextItems.unshift({
        id: makeItemId(),
        kind,
        enabled: true,
        show_on_home: true,
        title: "",
        category: kind === "video" ? "Video Status" : "Awards",
        date: String(new Date().getFullYear()),
        url: "",
        poster: "",
        description: "",
      });
      return { ...g, items: nextItems };
    });
  };

  const removeItem = (index) => {
    updateGallery((g) => {
      const nextItems = (g.items || []).filter((_, i) => i !== index);
      return { ...g, items: nextItems };
    });
  };

  const moveItem = (index, dir) => {
    updateGallery((g) => {
      const nextItems = [...(g.items || [])];
      const target = index + dir;
      if (target < 0 || target >= nextItems.length) return g;
      const [moved] = nextItems.splice(index, 1);
      nextItems.splice(target, 0, moved);
      return { ...g, items: nextItems };
    });
  };

  const handleUpload = async (index, file, kind) => {
    if (!file) return;
    if (kind === "poster") {
      setUploadingPosterIdx(index);
    } else {
      setUploadingIdx(index);
      setUploadPct(0);
    }
    try {
      const res = await uploadAdminMedia(file, {
        kind: kind === "video" ? "video" : "image",
        onProgress: (pct) => {
          if (kind !== "poster") setUploadPct(pct);
        },
      });
      if (kind === "poster") {
        setItemField(index, "poster", res.url);
        toast.success("Thumbnail uploaded");
      } else {
        setItemField(index, "url", res.url);
        if (kind === "video") {
          try {
            const posterFile = await captureVideoPosterFile(file);
            if (posterFile) {
              const posterRes = await uploadAdminMedia(posterFile, {
                kind: "image",
              });
              if (posterRes?.url) {
                setItemField(index, "poster", posterRes.url);
              }
            }
          } catch {
            // Optional auto-poster — never fail video upload
          }
        }
        toast.success(
          kind === "video"
            ? "Video uploaded — click Save to publish"
            : "Photo uploaded — click Save to publish",
        );
      }
    } catch (e) {
      toast.error(formatApiError(e?.response?.data?.detail) || e.message);
    } finally {
      setUploadingIdx(null);
      setUploadingPosterIdx(null);
      setUploadPct(0);
    }
  };

  const persist = async (overrideSettings, { skipValidation = false } = {}) => {
    const target = overrideSettings || fullSettings;
    const targetItems = Array.isArray(target.gallery?.items)
      ? target.gallery.items
      : [];

    if (!skipValidation) {
      const badIdx = targetItems.findIndex(
        (it) => it && it.enabled !== false && !isValidItemUrl(it),
      );
      if (badIdx !== -1) {
        toast.error(
          `Item #${badIdx + 1} needs a valid HTTPS URL, uploaded file, or YouTube/Vimeo link.`,
        );
        return;
      }
    }

    setSaving(true);
    try {
      const payload = deepClone(target);
      const response = await api.put("/settings", payload);
      const savedData = response?.data || payload;
      if (isFirebaseAdminUser()) {
        try {
          await savePublicSiteConfigToFirestore(savedData);
        } catch {
          // Optional cloud backup; server save already succeeded
        }
      }
      applySettings?.(savedData);
      dirtyRef.current = false;
      setHasUnsaved(false);
      setFullSettings(deepClone(mergeSettings(DEFAULT_SETTINGS, savedData)));
      toast.success("Gallery saved & synced live");
      await reload(true);
    } catch (e) {
      toast.error(formatApiError(e?.response?.data?.detail) || e.message);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleGalleryEnabled = async (nextEnabled) => {
    const next = deepClone(fullSettings);
    next.gallery = {
      ...(next.gallery || { items: [] }),
      enabled: nextEnabled,
    };
    setFullSettings(next);
    await persist(next, { skipValidation: true });
  };

  const handleToggleShowOnHome = async (nextShow) => {
    const next = deepClone(fullSettings);
    next.gallery = {
      ...(next.gallery || { items: [] }),
      show_on_home: nextShow,
    };
    setFullSettings(next);
    await persist(next, { skipValidation: true });
  };

  const activeCount = items.filter((it) => it && it.enabled !== false).length;

  return (
    <div className="space-y-6" data-testid="admin-gallery-page">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-[var(--emerald)]">
            <Images size={13} /> Gallery Manager
          </div>
          <h1 className="font-display text-2xl sm:text-3xl mt-1 text-[var(--text)]">
            Gallery Page &amp; Status Media
          </h1>
          <p className="text-sm text-[var(--muted)] mt-1">
            Control Gallery visibility (ON / OFF) and manage photos &amp; short
            status videos shown on{" "}
            <span className="font-mono text-[var(--text)]">/gallery</span>.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {hasUnsaved && (
            <span className="text-[11px] font-mono text-amber-300">
              Unsaved changes
            </span>
          )}
          <Button asChild variant="outline" size="sm">
            <Link to="/gallery" target="_blank" rel="noopener noreferrer">
              <ExternalLink size={14} /> Preview Gallery
            </Link>
          </Button>
          <Button
            type="button"
            className="btn-amber"
            onClick={() => persist()}
            disabled={saving || loading}
            data-testid="admin-gallery-save"
          >
            <Save size={15} /> {saving ? "Saving…" : "Save Changes"}
          </Button>
        </div>
      </div>

      {/* Master ON / OFF Controls */}
      <div className="grid lg:grid-cols-2 gap-4">
        <div className="rounded-2xl border border-[var(--border-hi)] bg-[var(--bg-1)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`h-11 w-11 rounded-xl grid place-items-center shrink-0 border ${
                enabled
                  ? "border-[var(--emerald)]/40 bg-[var(--accent-soft)] text-[var(--emerald)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
              }`}
            >
              {enabled ? <Eye size={20} /> : <EyeOff size={20} />}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg text-[var(--text)]">
                  Public Gallery Page
                </h2>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider border ${
                    enabled
                      ? "border-[var(--emerald)]/40 bg-[var(--accent-soft)] text-[var(--emerald)]"
                      : "border-[var(--rose)]/40 bg-red-500/10 text-[var(--rose)]"
                  }`}
                  data-testid="admin-gallery-status"
                >
                  {enabled ? "ON · Live" : "OFF · Hidden"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
                {enabled
                  ? "Gallery link is visible in navigation and /gallery is open."
                  : "Gallery link is hidden and /gallery shows an unavailable notice."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            <span className="text-xs font-mono text-[var(--muted)]">
              {enabled ? "Turn Off" : "Turn On"}
            </span>
            <Switch
              checked={enabled}
              onCheckedChange={handleToggleGalleryEnabled}
              disabled={saving || loading}
              aria-label="Toggle public Gallery page"
              data-testid="admin-gallery-toggle"
            />
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--border-hi)] bg-[var(--bg-1)] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <div
              className={`h-11 w-11 rounded-xl grid place-items-center shrink-0 border ${
                showOnHome
                  ? "border-[var(--emerald)]/40 bg-[var(--accent-soft)] text-[var(--emerald)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]"
              }`}
            >
              <Home size={20} />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 className="font-display text-lg text-[var(--text)]">
                  Homepage Gallery
                </h2>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-mono uppercase tracking-wider border ${
                    showOnHome
                      ? "border-[var(--emerald)]/40 bg-[var(--accent-soft)] text-[var(--emerald)]"
                      : "border-[var(--rose)]/40 bg-red-500/10 text-[var(--rose)]"
                  }`}
                  data-testid="admin-gallery-home-status"
                >
                  {showOnHome ? "ON · Showing" : "OFF · Hidden"}
                </span>
              </div>
              <p className="text-xs sm:text-sm text-[var(--muted)] mt-1">
                {showOnHome
                  ? "Gallery photos & videos appear in the Home page scrolling hero."
                  : "Gallery items are hidden from the Home page scrolling hero."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0 self-end sm:self-center">
            <span className="text-xs font-mono text-[var(--muted)]">
              {showOnHome ? "Turn Off" : "Turn On"}
            </span>
            <Switch
              checked={showOnHome}
              onCheckedChange={handleToggleShowOnHome}
              disabled={saving || loading}
              aria-label="Toggle Homepage Gallery"
              data-testid="admin-gallery-home-toggle"
            />
          </div>
        </div>
      </div>

      {/* Add Buttons & Stats */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-xs font-mono text-[var(--muted)]">
          {items.length} custom item{items.length === 1 ? "" : "s"} ·{" "}
          <span className="text-[var(--emerald)]">{activeCount} active</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => addItem("video")}
            data-testid="admin-gallery-add-video"
          >
            <Film size={14} /> <Plus size={13} /> Add Video
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => addItem("photo")}
            data-testid="admin-gallery-add-photo"
          >
            <ImageIcon size={14} /> <Plus size={13} /> Add Photo
          </Button>
        </div>
      </div>

      {/* Empty State */}
      {items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--border-hi)] bg-[var(--bg-1)]/60 px-6 py-12 text-center">
          <Images size={28} className="mx-auto text-[var(--muted)] mb-3" />
          <h3 className="font-display text-lg text-[var(--text)]">
            No custom gallery items yet
          </h3>
          <p className="text-sm text-[var(--muted)] mt-1.5 max-w-md mx-auto">
            Add your own photos or short videos here to display them at the top
            of the Gallery WhatsApp Status strip and popup viewer.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-2.5">
            <Button
              type="button"
              size="sm"
              className="btn-amber"
              onClick={() => addItem("video")}
            >
              <Film size={14} /> Add First Video
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => addItem("photo")}
            >
              <ImageIcon size={14} /> Add First Photo
            </Button>
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item, idx) => {
            const thumb = resolvePreviewThumb(item);
            const isVid = item.kind === "video";
            const isUploading = uploadingIdx === idx;
            const isUploadingPoster = uploadingPosterIdx === idx;

            return (
              <div
                key={item.id || idx}
                className={`rounded-2xl border p-4 sm:p-5 bg-[var(--bg-1)] transition-colors ${
                  item.enabled === false
                    ? "border-[var(--border)] opacity-70"
                    : "border-[var(--border-hi)]"
                }`}
                data-testid={`admin-gallery-item-${idx}`}
              >
                <div className="flex flex-col lg:flex-row gap-4">
                  {/* Preview Thumb */}
                  <div className="w-full sm:w-44 lg:w-36 shrink-0">
                    <div className="relative aspect-[4/3] lg:aspect-[9/12] rounded-xl overflow-hidden border border-[var(--border)] bg-[#060709] grid place-items-center">
                      <AdminItemThumb item={item} thumb={thumb} />
                      <span className="absolute top-2 left-2 rounded-full bg-black/80 px-2 py-0.5 text-[10px] font-mono uppercase text-[var(--emerald)]">
                        {isVid ? "Video" : "Photo"}
                      </span>
                    </div>
                  </div>

                  {/* Fields */}
                  <div className="flex-1 grid sm:grid-cols-2 gap-3 min-w-0">
                    <div>
                      <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                        Title
                      </label>
                      <input
                        type="text"
                        value={item.title || ""}
                        onChange={(e) =>
                          setItemField(idx, "title", e.target.value)
                        }
                        placeholder="e.g. Trader Summit Highlight"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)]"
                      />
                    </div>

                    <div className="grid grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                          Type
                        </label>
                        <select
                          value={item.kind || "video"}
                          onChange={(e) =>
                            setItemField(idx, "kind", e.target.value)
                          }
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-2.5 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)]"
                        >
                          <option value="video">Video</option>
                          <option value="photo">Photo</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                          Year / Label
                        </label>
                        <input
                          type="text"
                          value={item.date || ""}
                          onChange={(e) =>
                            setItemField(idx, "date", e.target.value)
                          }
                          placeholder="2026"
                          className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-2.5 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)]"
                        />
                      </div>
                    </div>

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                        {isVid
                          ? "Video URL (HTTPS MP4/WebM, YouTube, Vimeo) or Upload"
                          : "Photo URL (HTTPS) or Upload"}
                      </label>
                      <div className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={item.url || ""}
                          onChange={(e) =>
                            setItemField(idx, "url", e.target.value)
                          }
                          placeholder={
                            isVid
                              ? "https://... or upload MP4/WebM"
                              : "https://... or upload JPG/PNG/WebP"
                          }
                          className="flex-1 rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)]"
                        />
                        <label className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-[var(--border-hi)] bg-[var(--surface)] px-3 py-2 text-xs font-medium text-[var(--text)] hover:border-[var(--accent-hi)] cursor-pointer shrink-0">
                          <Upload size={13} />
                          {isUploading
                            ? `${uploadPct}%`
                            : isVid
                              ? "Upload Video"
                              : "Upload Photo"}
                          <input
                            type="file"
                            accept={
                              isVid
                                ? "video/mp4,video/webm,video/quicktime,.mp4,.webm,.mov,.m4v"
                                : "image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp"
                            }
                            className="hidden"
                            disabled={isUploading}
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              e.target.value = "";
                              if (file)
                                void handleUpload(
                                  idx,
                                  file,
                                  isVid ? "video" : "image",
                                );
                            }}
                          />
                        </label>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                        Category
                      </label>
                      <input
                        type="text"
                        value={item.category || ""}
                        onChange={(e) =>
                          setItemField(idx, "category", e.target.value)
                        }
                        placeholder={isVid ? "Video Status" : "Awards"}
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)]"
                      />
                    </div>

                    {isVid && (
                      <div>
                        <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                          Poster Thumbnail (Optional)
                        </label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={item.poster || ""}
                            onChange={(e) =>
                              setItemField(idx, "poster", e.target.value)
                            }
                            placeholder="https://... or upload"
                            className="flex-1 min-w-0 rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)]"
                          />
                          <label className="inline-flex items-center justify-center rounded-lg border border-[var(--border-hi)] bg-[var(--surface)] px-2.5 text-xs hover:border-[var(--accent-hi)] cursor-pointer shrink-0">
                            <Upload size={13} />
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              disabled={isUploadingPoster}
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                e.target.value = "";
                                if (file)
                                  void handleUpload(idx, file, "poster");
                              }}
                            />
                          </label>
                        </div>
                      </div>
                    )}

                    <div className="sm:col-span-2">
                      <label className="block text-[11px] font-mono uppercase text-[var(--muted-2)] mb-1">
                        Description (shown in popup bottom overlay)
                      </label>
                      <textarea
                        rows={2}
                        value={item.description || ""}
                        onChange={(e) =>
                          setItemField(idx, "description", e.target.value)
                        }
                        placeholder="Short caption displayed below the 4-second status preview…"
                        className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-2)] px-3 py-2 text-sm text-[var(--text)] focus:outline-none focus:border-[var(--accent-hi)] resize-none"
                      />
                    </div>
                  </div>
                </div>

                {/* Actions bar */}
                <div className="mt-4 pt-3 border-t border-[var(--border)] flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={item.enabled !== false}
                        onCheckedChange={(v) => setItemField(idx, "enabled", v)}
                        aria-label={`Show item ${idx + 1} in Gallery`}
                      />
                      <span className="text-xs text-[var(--muted)]">
                        {item.enabled === false
                          ? "Hidden"
                          : "Visible in Gallery"}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Switch
                        checked={item.show_on_home !== false}
                        onCheckedChange={(v) =>
                          setItemField(idx, "show_on_home", v)
                        }
                        disabled={item.enabled === false}
                        aria-label={`Show item ${idx + 1} on Homepage`}
                        data-testid={`admin-gallery-item-home-toggle-${idx}`}
                      />
                      <span className="text-xs text-[var(--muted)]">
                        {item.show_on_home === false
                          ? "Off Home"
                          : "Show on Home"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={idx === 0}
                      onClick={() => moveItem(idx, -1)}
                      aria-label="Move item up"
                    >
                      <ArrowUp size={15} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      disabled={idx === items.length - 1}
                      onClick={() => moveItem(idx, 1)}
                      aria-label="Move item down"
                    >
                      <ArrowDown size={15} />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className="text-[var(--rose)] hover:text-[var(--rose)]"
                      onClick={() => removeItem(idx)}
                      aria-label="Delete gallery item"
                    >
                      <Trash2 size={15} />
                    </Button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
