import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vite";

// https://vitejs.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    host: true,
    port: 1234,
  },
  build: {
    lib: {
      entry: fileURLToPath(new URL("src/main.jsx", import.meta.url)),
      formats: ["es"],
      // Force extension to .es
      fileName: () => "media-library.es.js",
    },
    rollupOptions: {
      external: ["react", "react-dom"],
    },
  },
  test: {
    environment: "jsdom",
    include: ["test/**/*.test.{js,jsx}"],
    setupFiles: ["test/setup.js"],
  },
});
