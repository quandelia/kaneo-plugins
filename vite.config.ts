import { defineConfig } from "vite";

export default defineConfig({
  build: {
    minify: true,
    license: { fileName: "THIRD_PARTY_LICENSES.md" },
    rolldownOptions: { checks: { moduleLevelDirective: false } },
  },
});
