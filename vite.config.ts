import path from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig, loadEnv, type Plugin } from "vite";

/** Content-Security-Policy as a meta tag: GitHub Pages can't send custom headers. */
const csp = (api: string): Plugin => ({
  name: "csp", apply: "build",
  transformIndexHtml: (html) => html.replace("<!--csp-->", `<meta http-equiv="Content-Security-Policy" content="${[
    "default-src 'self'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' blob: data:", "font-src 'self' data:",
    `connect-src 'self' blob: data: ${api}`.trim(), "worker-src 'self' blob:", "object-src 'none'", "base-uri 'none'", "form-action 'self'",
  ].join("; ")}">`),
});

export default defineConfig(({ mode }) => {
  const env = { ...loadEnv(mode, process.cwd(), ""), ...process.env };
  return {
    base: env.BASE_PATH || "/everglow/",
    plugins: [react(), tailwindcss(), csp(env.VITE_SUPABASE_URL ? new URL(env.VITE_SUPABASE_URL).origin : "")],
    resolve: { alias: { "@": path.resolve(import.meta.dirname, "src") } },
    build: { target: "es2022", chunkSizeWarningLimit: 1300 },
  };
});
