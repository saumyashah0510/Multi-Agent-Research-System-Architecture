import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

function preloadLcpImage(): Plugin {
  return {
    name: "preload-lcp-image",
    transformIndexHtml(html, ctx) {
      if (!ctx.bundle) return html;
      const lcpAsset = Object.keys(ctx.bundle).find(
        (key) => key.includes("home_1") && key.endsWith(".webp"),
      );
      if (!lcpAsset) return html;
      return html.replace(
        "</head>",
        `  <link rel="preload" as="image" href="/${lcpAsset}" fetchpriority="high" />\n</head>`,
      );
    },
  };
}

// Use local frontend/.env when present (e.g. copied into Docker build context);
// otherwise fall back to the repository root .env for local monorepo development.
const envDir = [".env", ".env.local", ".env.production", ".env.development"].some((file) =>
  existsSync(resolve(__dirname, file)),
)
  ? __dirname
  : resolve(__dirname, "..");

export default defineConfig({
  envDir,
  plugins: [react(), tailwindcss(), preloadLcpImage()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          "react-vendor": ["react", "react-dom", "react-router-dom"],
          "motion-vendor": ["framer-motion"],
        },
      },
    },
  },
});
