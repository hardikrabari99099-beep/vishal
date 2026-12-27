import { describe, expect, it, vi, afterEach } from "vitest";
import React, { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { SettingsProvider } from "@/context/SettingsContext";
import { DEFAULT_SETTINGS } from "@/lib/default-settings";
import HeroReviewBg from "@/components/HeroReviewBg";

function renderWithSettings(overrides: Record<string, unknown>) {
  const settings = {
    ...DEFAULT_SETTINGS,
    ...overrides,
  };
  return (
    <SettingsProvider initialSettings={settings}>
      <HeroReviewBg />
    </SettingsProvider>
  );
}

describe("HeroReviewBg", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders nothing when video_reviews is disabled or both videos and testimonials are empty", () => {
    const disabledHtml = renderToString(
      renderWithSettings({
        video_reviews: { enabled: false, items: [] },
      }),
    );
    expect(disabledHtml).toBe("");

    const emptyBothHtml = renderToString(
      renderWithSettings({
        video_reviews: { enabled: true, items: [] },
        testimonials: [],
      }),
    );
    expect(emptyBothHtml).toBe("");
  });

  it("ignores unsafe or invalid video URLs", () => {
    const html = renderToString(
      renderWithSettings({
        video_reviews: {
          enabled: true,
          items: [
            {
              name: "Bad",
              url: "javascript:alert(1)",
              enabled: true,
            },
            {
              name: "HttpOnly",
              url: "http://example.com/video.mp4",
              enabled: true,
            },
          ],
        },
        testimonials: [],
      }),
    );
    expect(html).toBe("");
  });

  it("shows configured written testimonials in the rotating half-circle orbit when no videos are uploaded yet", () => {
    const html = renderToString(
      renderWithSettings({
        video_reviews: { enabled: true, items: [] },
      }),
    );
    expect(html).toContain("hero-orbit-ring");
    expect(html).toContain("Rahul Chouhan");
    expect(html).toContain("Priya Sharma");
  });

  it("emits non-blocking eager thumbnails and zero preload=auto video storms in SSR HTML", () => {
    const html = renderToString(
      renderWithSettings({
        video_reviews: {
          enabled: true,
          items: [
            {
              name: "Aarav",
              url: "https://cdn.example.com/r1.mp4",
              enabled: true,
            },
            {
              name: "Riya",
              url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
              enabled: true,
            },
          ],
        },
      }),
    );
    expect(html).not.toContain('preload="auto"');
    expect(html).toContain('loading="eager"');
    expect(html).not.toContain("<iframe");
  });

  it("renders rotating half-circle slots with YouTube thumbnails (no iframes) and capped muted MP4 videos after idle mount", async () => {
    vi.useFakeTimers();
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockImplementation(() => Promise.resolve());
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);

    try {
      await act(async () => {
        root.render(
          renderWithSettings({
            video_reviews: {
              enabled: true,
              items: [
                {
                  name: "Aarav",
                  label: "NIFTY Trader",
                  url: "https://cdn.example.com/r1.mp4",
                  enabled: true,
                },
                {
                  name: "Riya",
                  rewards: "₹1,20,000 payout",
                  url: "https://www.youtube.com/shorts/dQw4w9WgXcQ",
                  enabled: true,
                },
                {
                  name: "Karan",
                  url: "https://cdn.example.com/r2.mp4",
                  enabled: true,
                },
              ],
            },
          }),
        );
      });

      await act(async () => {
        vi.advanceTimersByTime(650);
      });

      const bg = container.querySelector(".hero-review-bg");
      expect(bg).not.toBeNull();
      expect(bg?.getAttribute("aria-hidden")).toBe("true");
      expect(container.querySelectorAll(".hero-orbit-ring").length).toBe(1);
      expect(container.querySelectorAll(".hero-orbit-slot").length).toBe(10);
      expect(container.querySelectorAll("iframe").length).toBe(0);
      expect(container.querySelectorAll("img").length).toBeGreaterThan(0);

      const videos = Array.from(container.querySelectorAll("video"));
      expect(videos.length).toBeGreaterThan(0);
      expect(videos.length).toBeLessThanOrEqual(2);
      videos.forEach((v, idx) => {
        expect(v.muted).toBe(true);
        expect(v.loop).toBe(true);
        expect(v.playsInline).toBe(true);
        expect(v.getAttribute("preload")).toBe(idx === 0 ? "auto" : "metadata");
      });
      expect(container.textContent).toContain("Aarav");
      expect(container.textContent).toContain("₹1,20,000 payout");
    } finally {
      playSpy.mockRestore();
      await act(async () => {
        root.unmount();
      });
      vi.useRealTimers();
      container.remove();
    }
  });

  it("respects settings.gallery.show_on_home independently from video_reviews.enabled", async () => {
    vi.useFakeTimers();
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const playSpy = vi
      .spyOn(HTMLMediaElement.prototype, "play")
      .mockResolvedValue(undefined);

    const makeSettings = (showOnHome: boolean) => ({
      video_reviews: { enabled: false, items: [] },
      gallery: {
        enabled: true,
        show_on_home: showOnHome,
        items: [
          {
            id: "g-home-1",
            kind: "photo",
            title: "Surat Meetup",
            url: "https://cdn.example.com/meetup.jpg",
            show_on_home: true,
          },
        ],
      },
    });

    try {
      const renderCase = async (showOnHome: boolean) => {
        const box = document.createElement("div");
        document.body.appendChild(box);
        const r = createRoot(box);
        await act(async () => {
          r.render(renderWithSettings(makeSettings(showOnHome)));
        });
        await act(async () => {
          vi.advanceTimersByTime(300);
        });
        const text = box.textContent || "";
        const hasBg = Boolean(box.querySelector(".hero-review-bg"));
        await act(async () => {
          r.unmount();
        });
        box.remove();
        return { text, hasBg };
      };

      const offRes = await renderCase(false);
      expect(offRes.hasBg).toBe(false);
      expect(offRes.text).not.toContain("Surat Meetup");

      const onRes = await renderCase(true);
      expect(onRes.hasBg).toBe(true);
      expect(onRes.text).toContain("Surat Meetup");
    } finally {
      playSpy.mockRestore();
      await act(async () => {
        root.unmount();
      });
      vi.useRealTimers();
      container.remove();
    }
  });
});
