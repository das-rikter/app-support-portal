import path from "node:path";
import { defineConfig } from "vitest/config";

// Lets tests import with the same "@/..." alias the app uses (see tsconfig.json).
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(__dirname, ".") },
  },
});
