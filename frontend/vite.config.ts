import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { existsSync } from "fs";
import { resolve, dirname } from "path";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

function optimizeIndexHtml(): Plugin {
  return {
    name: "optimize-index-html",
    transformIndexHtml(html, ctx) {
      if (!ctx.bundle) return html;
      let out = html;

      // Preload the above-the-fold LCP image in the initial HTML document
      const lcpAsset =
        Object.keys(ctx.bundle).find(
          (key) => key.includes("promo_poster") && key.endsWith(".webp"),
        ) ??
        Object.keys(ctx.bundle).find(
          (key) => key.includes("home_1") && key.endsWith(".webp"),
        );
      if (lcpAsset) {
        out = out.replace(
          "</head>",
          `  <link rel="preload" as="image" href="/${lcpAsset}" fetchpriority="high" />\n</head>`,
        );
      }

      // Inline the main stylesheet to eliminate the render-blocking CSS round-trip
      const cssAssetKey = Object.keys(ctx.bundle).find(
        (key) => key.startsWith("assets/index-") && key.endsWith(".css"),
      );
      if (cssAssetKey) {
        const cssChunk = ctx.bundle[cssAssetKey];
        if (cssChunk && cssChunk.type === "asset" && typeof cssChunk.source === "string") {
          const linkRe = new RegExp(
            `<link[^>]+href="/${cssAssetKey.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"[^>]*>`,
          );
          if (linkRe.test(out)) {
            out = out.replace(linkRe, () => `<style>${cssChunk.source}</style>`);
          }
        }
      }

      return out;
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
  plugins: [react(), tailwindcss(), optimizeIndexHtml()],
  resolve: {
    alias: {
      "@": resolve(__dirname, "./src"),
    },
  },
  build: {
    target: "es2022",
    modulePreload: {
      resolveDependencies: (_filename, deps) =>
        deps.filter((dep) => !dep.includes("markdown-vendor") && !dep.includes("d3-vendor")),
    },
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes("node_modules/d3")) return "d3-vendor";
          if (
            id.includes("node_modules/katex") ||
            id.includes("node_modules/rehype-") ||
            id.includes("node_modules/remark-") ||
            id.includes("node_modules/micromark") ||
            id.includes("node_modules/mdast") ||
            id.includes("node_modules/unist")
          ) {
            return "markdown-vendor";
          }
          if (
            id.includes("node_modules/react/") ||
            id.includes("node_modules/react-dom/") ||
            id.includes("node_modules/react-router")
          ) {
            return "react-vendor";
          }
        },
      },
    },
  },
});
