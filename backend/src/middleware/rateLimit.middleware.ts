import { rateLimit } from "express-rate-limit";

const shouldSkipRateLimit = () =>
  process.env.VITEST === "true" && process.env.ENABLE_RATE_LIMIT_IN_TESTS !== "true";

export function createRateLimiter(options: {
  windowMs: number;
  limit: number;
  message: string;
}) {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skip: shouldSkipRateLimit,
    message: { message: options.message }
  });
}

export const authRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  message: "Too many authentication attempts. Please try again later."
});

export const paymentRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  message: "Too many payment requests. Please try again later."
});

export const apiRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  limit: 200,
  message: "Too many requests. Please slow down and try again later."
});
