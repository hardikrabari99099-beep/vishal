import { fileURLToPath, URL } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import { tanstackStart } from "@tanstack/react-start/plugin/vite";
import viteReact from "@vitejs/plugin-react";
import { nitro } from "nitro/vite";
import { defineConfig } from "vite";

const SRC_DIR = fileURLToPath(new URL("./src", import.meta.url));

// Server-side & heavy browser-only packages listed in package.json "dependencies".
// Externalizing them keeps Nitro/Rolldown from parsing and bundling thousands of
// node_modules files during `vite build`, dramatically cutting build RAM and time.
// Node resolves them directly from node_modules/ at runtime (present on Render).
const SSR_EXTERNAL_PACKAGES = [
  "@google/genai",
  "@lovable.dev/ai-gateway",
  "@netlify/blobs",
  "@supabase/server",
  "@supabase/supabase-js",
  "axios",
  "firebase",
  "jsqr",
  "kiteconnect",
  "lightweight-charts",
  "lucide-react",
  "nodemailer",
  "qrcode",
  "qrcode.react",
  "razorpay",
  "recharts",
  "three",
  "ws",
];

const EXTERNAL_RE = new RegExp(
  `^(?:${SSR_EXTERNAL_PACKAGES.map((p) =>
    p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
  ).join("|")})(?:/|$)`,
);

export default defineConfig(({ command }) => {
  const isBuild = command === "build";
  const disableHmr = process.env["DISABLE_HMR"] === "true";

  return {
    css: {
      transformer: "lightningcss",
    },
    resolve: {
      // Native Vite 8 tsconfig path resolution replaces vite-tsconfig-paths plugin.
      tsconfigPaths: true,
      alias: {
        "@": SRC_DIR,
      },
      dedupe: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "scheduler",
        "@tanstack/react-router",
        "@tanstack/react-store",
        "@tanstack/router-core",
        "@tanstack/react-query",
        "@tanstack/query-core",
        "use-sync-external-store",
        "use-sync-external-store/shim",
      ],
    },
    plugins: [
      tailwindcss(),
      tanstackStart({
        server: { entry: "server" },
        importProtection: {
          behavior: "error",
          client: {
            files: ["**/server/**"],
            specifiers: ["server-only"],
          },
        },
      }),
      ...(isBuild
        ? [
            nitro({
              preset: "node-server",
              // Skip build-time Brotli/Gzip asset pre-compression to prevent large RAM spikes on Render Free (512 MB).
              // Render's edge compresses static assets and src/server.ts handles SSR gzip dynamically.
              compressPublicAssets: false,
              sourcemap: false,
              minify: false,
              noExternals: false,
              rolldownConfig: {
                external: EXTERNAL_RE,
              },
            }),
          ]
        : []),
      viteReact(),
    ],
    build: {
      sourcemap: false,
      // Avoid gzip-compressing every emitted bundle solely for console size reporting.
      reportCompressedSize: false,
      chunkSizeWarningLimit: 1200,
    },
    ssr: {
      external: SSR_EXTERNAL_PACKAGES,
    },
    optimizeDeps: {
      include: [
        "react",
        "react-dom",
        "react-dom/client",
        "react/jsx-runtime",
        "react/jsx-dev-runtime",
        "scheduler",
        "use-sync-external-store/shim",
        "@tanstack/react-router",
        "@tanstack/react-router/ssr/client",
        "@tanstack/react-store",
        "@tanstack/router-core",
        "@tanstack/router-core/ssr/client",
        "@tanstack/router-core/isServer",
        "@tanstack/react-query",
        "@tanstack/query-core",
        "seroval",
        "axios",
        "clsx",
        "lucide-react",
        "sonner",
        "tailwind-merge",
      ],
      exclude: [
        "@google/genai",
        "@lovable.dev/ai-gateway",
        "@netlify/blobs",
        "@supabase/server",
        "@supabase/server/core",
        "drizzle-orm",
        "kiteconnect",
        "nodemailer",
        "postgres",
        "razorpay",
        "ws",
      ],
      ignoreOutdatedRequests: true,
    },
    server: {
      host: "0.0.0.0",
      port: 3000,
      allowedHosts: true,
      hmr: !disableHmr,
      watch: disableHmr ? null : {},
    },
  };
});
