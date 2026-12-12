import express from "express";
import { authRouter } from "./routes/auth.routes.js";
import { bookingRouter } from "./routes/bookings.routes.js";
import { eventRouter } from "./routes/events.routes.js";
import { prisma } from "./lib/prisma.js";

export const app = express();

app.use(express.json({ limit: "10kb" }));
app.use("/api/auth", authRouter);
app.use("/api", bookingRouter);
app.use("/api/events", eventRouter);

app.get("/api/health", async (_request, response) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    response.status(200).json({ status: "ok", database: "connected" });
  } catch {
    response.status(503).json({ status: "error", database: "disconnected" });
  }
});
