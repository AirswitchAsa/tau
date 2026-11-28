import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `pnpm dev` serves the page with live reload; `node bin/tau.js WORK` serves the work.
const tau = "http://127.0.0.1:4747";

export default defineConfig({
  plugins: [react()],
  server: { proxy: { "/api": tau, "/files": tau } },
});
