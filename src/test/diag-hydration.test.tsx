import { describe, it, vi } from "vitest";
import fs from "node:fs";
import React, { StrictMode, act } from "react";
import { hydrateRoot } from "react-dom/client";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { getRouter } from "@/router";
import { api } from "@/lib/api";

const HAS_LIVE_SNAPSHOT = fs.existsSync("/tmp/ssr_home.html");

describe("Compare live SSR HTML vs real getRouter() client render", () => {
  it.skipIf(!HAS_LIVE_SNAPSHOT)(
    "hydrates live server /tmp/ssr_home.html body with getRouter() under StrictMode",
    async () => {
      const rawHtml = fs.readFileSync("/tmp/ssr_home.html", "utf8");
      const bodyMatch = rawHtml.match(/<body[^>]*>([\s\S]*)<\/body>/);
      const bodyInner = bodyMatch ? bodyMatch[1] : "";
      const beforeScript = bodyInner
        .slice(0, bodyInner.indexOf("<script data-tsr-stream-part"))
        .replace(/ data-tsd-source="[^"]*"/g, "");

      const streamScripts = [
        ...rawHtml.matchAll(
          /<script data-tsr-stream-part="">([\s\S]*?)<\/script>/g,
        ),
      ].map((x) => x[1]);
      (window as unknown as { $R?: Record<string, unknown> }).$R =
        (window as unknown as { $R?: Record<string, unknown> }).$R || {};
      for (const code of streamScripts) {
        if (!code.includes("currentScript")) {
          new Function(code)();
        }
      }

      vi.spyOn(api, "get").mockResolvedValue({ data: {} } as never);
      const router = getRouter();
      const tree = router.routeTree;
      (tree as { options: Record<string, unknown> }).options.shellComponent = ({
        children,
      }: {
        children: React.ReactNode;
      }) => <>{children}</>;
      router.update({
        routeTree: tree,
        history: createMemoryHistory({ initialEntries: ["/"] }),
      });
      const { hydrate } = await import("@tanstack/react-router/ssr/client");
      await hydrate(router);

      const container = document.createElement("div");
      container.innerHTML = beforeScript;
      document.body.appendChild(container);

      const errors: string[] = [];
      const errSpy = vi
        .spyOn(console, "error")
        .mockImplementation((...args) => {
          errors.push(args.map((a) => String(a)).join(" "));
        });
      const recoverable: unknown[] = [];

      let root: ReturnType<typeof hydrateRoot> | null = null;
      await act(async () => {
        root = hydrateRoot(
          container,
          <StrictMode>
            <RouterProvider router={router} />
          </StrictMode>,
          { onRecoverableError: (e) => recoverable.push(e) },
        );
      });

      await act(async () => {
        root?.unmount();
      });
      container.remove();
      errSpy.mockRestore();
      vi.restoreAllMocks();

      const hydErrs = errors.filter((m) => /hydrat|didn't match/i.test(m));
      if (hydErrs.length > 0 || recoverable.length > 0) {
        throw new Error(
          `LIVE HTML MISMATCH (${hydErrs.length} hydErrs, ${recoverable.length} rec):\n${hydErrs.join("\n\n")}\n\n${recoverable.map((e) => String(e)).join("\n\n")}`,
        );
      }
    },
  );
});
