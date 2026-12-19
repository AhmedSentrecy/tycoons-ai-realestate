import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

// https://vite.dev/config/
export default defineConfig({
  base: "/",
  define: {
    __TYCOONS_BRAIN_LINKED__: JSON.stringify(Boolean(process.env.TYCOONS_BRAIN_URL)),
    __TYCOONS_LOCAL_CHANGES__: JSON.stringify(/^http:\/\/127\.0\.0\.1:\d{1,5}\/functions\/v1\/brain$/.test(process.env.TYCOONS_BRAIN_URL || "")
      && /^[a-f0-9]{64}$/.test(process.env.BRAIN_LOCAL_EVENTS_KEY || "")),
  },
  plugins: [react()],
  build: {
    cssCodeSplit: true,
    commonjsOptions: { include: [/node_modules/, /_(?:article-render|project-schema|unit-url|unit-financing)\.cjs$/] },
    sourcemap: false,
    rollupOptions: {
      // A second entry: the AI search + voice widget for server-rendered pages, at a
      // stable URL (/widget/search-widget.js, outside the long-cached /assets/ folder) that the Netlify functions can reference.
      input: {
        crm: path.resolve(__dirname, "tycoons-crm/index.html"),
        main: path.resolve(__dirname, "index.html"),
        "search-widget": path.resolve(__dirname, "src/widget/searchWidget.tsx"),
        "verified-page": path.resolve(__dirname, "src/widget/verifiedPage.ts"),
      },
      output: {
        entryFileNames: (chunk) => (["search-widget","verified-page"].includes(chunk.name) ? "widget/[name].js" : "assets/[name]-[hash].js"),
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (/node_modules\/(react|react-dom|react-router)\//.test(id)) return "react-vendor";
          if (id.includes("node_modules/framer-motion/")) return "motion";
          if (id.includes("node_modules/lucide-react/")) return "icons";
          if (/node_modules\/(@radix-ui|embla-carousel|vaul|cmdk)\//.test(id)) return "ui-vendor";
          return "vendor";
        },
      },
    },
  },
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
