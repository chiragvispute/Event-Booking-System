import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.routes.js";
import { bookingRouter } from "./routes/bookings.routes.js";
import { eventRouter } from "./routes/events.routes.js";
import { paymentRouter } from "./routes/payments.routes.js";
import { venueRouter } from "./routes/venues.routes.js";
import {
  apiRateLimiter,
  authRateLimiter,
  paymentRateLimiter
} from "./middleware/rateLimit.middleware.js";
import { prisma } from "./lib/prisma.js";

export const app = express();
app.set("trust proxy", 1);

const configuredCorsOrigin = process.env.CORS_ORIGIN?.trim().replace(/\/$/, "");
const legacyCorsOrigins = (process.env.CORS_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim().replace(/\/$/, ""))
  .filter(Boolean);
const corsOrigins = new Set([
  "https://voluble-licorice-b291e5.netlify.app",
  "http://localhost:5173",
  "http://localhost:5174",
  "http://127.0.0.1:5173",
  "http://127.0.0.1:5174",
  ...(configuredCorsOrigin ? [configuredCorsOrigin] : []),
  ...legacyCorsOrigins
]);

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, !origin || corsOrigins.has(origin));
    },
    methods: ["GET", "POST", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization"],
    credentials: true
  })
);
app.use(express.json({ limit: "10kb" }));

app.get("/api/health", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.status(200).json({ status: "ok", database: "connected" });
  } catch {
    response.status(503).json({ status: "error", database: "disconnected" });
  }
});

app.use("/api", apiRateLimiter);
app.use("/api/auth", authRateLimiter, authRouter);
app.use("/api", bookingRouter);
app.use("/api/create-order", paymentRateLimiter);
app.use("/api/verify-payment", paymentRateLimiter);
app.use("/api", paymentRouter);
app.use("/api/events", eventRouter);
app.use("/api/venues", venueRouter);
