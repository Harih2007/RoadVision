import { realpathSync } from "node:fs";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
export default defineConfig({
  root: realpathSync(process.cwd()),
  plugins: [react()],
  worker: { format: "es" },
  server: {
    fs: {
      deny: ["**/.env*", "**/*.db", "**/*.sqlite*", "**/.git/**", "**/*.pem"],
    },
  },
});
