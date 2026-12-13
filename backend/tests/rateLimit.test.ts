import express from "express";
import request from "supertest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRateLimiter } from "../src/middleware/rateLimit.middleware.js";

describe("rateLimit middleware", () => {
  beforeEach(() => {
    process.env.ENABLE_RATE_LIMIT_IN_TESTS = "true";
  });

  afterEach(() => {
    delete process.env.ENABLE_RATE_LIMIT_IN_TESTS;
  });

  it("allows requests within the limit and returns 429 once exceeded", async () => {
    const testApp = express();
    testApp.use(
      "/limited",
      createRateLimiter({
        windowMs: 60_000,
        limit: 2,
        message: "Too many test requests"
      })
    );
    testApp.get("/limited", (_req, res) => {
      res.status(200).json({ ok: true });
    });

    const first = await request(testApp).get("/limited");
    const second = await request(testApp).get("/limited");
    const third = await request(testApp).get("/limited");

    expect(first.status).toBe(200);
    expect(second.status).toBe(200);
    expect(third.status).toBe(429);
    expect(third.body).toEqual({ message: "Too many test requests" });
  });
});
