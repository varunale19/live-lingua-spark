import { defineConfig } from "@lovable.dev/vite-tanstack-config";

export default defineConfig({
  // Pin Nitro to Render's Node.js web service. The default preset is
  // cloudflare-module, which emits a Workers module instead of a Node server.
  nitro: { preset: "render-com" },
  tanstackStart: {
    server: { entry: "server.js" },
  },
});
