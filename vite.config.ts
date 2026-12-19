import { defineConfig, esmExternalRequirePlugin } from "vite";

export default defineConfig({
  plugins: [
    {
      name: "shared-react",
      config({ build }) {
        const options = build?.rolldownOptions;
        if (build?.ssr || !options) return;

        // The SDK marks React external. Let the ESM plugin handle it instead
        // so Base UI's CommonJS dependencies use the host's React instance.
        if (Array.isArray(options.external)) {
          options.external = options.external.filter(
            (name) => name !== "react",
          );
        }
        // The browser bundle has no server components. Base UI and Lucide
        // ship "use client" directives that have no effect here.
        options.checks = { ...options.checks, moduleLevelDirective: false };
      },
    },
    esmExternalRequirePlugin({ external: ["react"] }),
  ],
  build: {
    minify: true,
    license: { fileName: "THIRD_PARTY_LICENSES.md" },
  },
});
