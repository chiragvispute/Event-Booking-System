import { config } from "dotenv";
import { defineConfig } from "vitest/config";

config({ path: ".env.test", override: true });

if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32) {
  process.env.JWT_SECRET = "test-only-jwt-secret-with-at-least-32-characters";
}

export default defineConfig({
  test: {
    environment: "node",
    fileParallelism: false
  }
});
