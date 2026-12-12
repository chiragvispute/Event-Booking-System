import express from "express";
import cors from "cors";
import { authRouter } from "./routes/auth.routes.js";
import { bookingRouter } from "./routes/bookings.routes.js";
import { eventRouter } from "./routes/events.routes.js";
import { venueRouter } from "./routes/venues.routes.js";
import { prisma } from "./lib/prisma.js";

export const app = express();

const corsOrigins = (
  process.env.CORS_ORIGINS ??
  "http://localhost:5173,http://localhost:5174,http://127.0.0.1:5173,http://127.0.0.1:5174"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: corsOrigins,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Authorization", "Content-Type"]
  })
);
app.use(express.json({ limit: "10kb" }));
app.use("/api/auth", authRouter);
app.use("/api", bookingRouter);
app.use("/api/events", eventRouter);
app.use("/api/venues", venueRouter);

app.get("/api/health", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.status(200).json({ status: "ok", database: "connected" });
  } catch {
    response.status(503).json({ status: "error", database: "disconnected" });
  }
});
