import { defineConfig } from "vite";
import { resolve } from "node:path";

// The page promises that samples stay on the user's machine. This policy makes the
// browser enforce it: scripts on the page cannot send requests anywhere.
const csp =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; base-uri 'none'; form-action 'none'";

export default defineConfig({
  root: "web",
  build: {
    outDir: "../dist", emptyOutDir: true, modulePreload: { polyfill: false },
    rollupOptions: { input: {
      rules: resolve("web/index.html"),
      blindspot: resolve("web/blindspot/index.html"),
    } },
  },
  plugins: [
    {
      name: "csp",
      apply: "build", // the dev server needs a connection for reloading
      transformIndexHtml: () => [
        { tag: "meta", attrs: { "http-equiv": "Content-Security-Policy", content: csp }, injectTo: "head-prepend" },
      ],
    },
  ],
});
