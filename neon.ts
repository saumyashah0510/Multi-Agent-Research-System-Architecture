import { defineConfig } from "@neon/config/v1";

export default defineConfig({
  preview: {
    realtime: true,
  },
  auth: true,
  buckets: {
    uploads: { access: "private" },
  },
});
