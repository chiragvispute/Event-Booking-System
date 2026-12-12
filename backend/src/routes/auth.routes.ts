import { Router, type NextFunction, type Response } from "express";
import {
  AuthError,
  login,
  register
} from "../services/auth.service.js";

type Credentials = {
  email: string;
  password: string;
};

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const authRouter = Router();

function parseCredentials(body: unknown): Credentials | string {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return "Email and password are required";
  }

  const input = body as Record<string, unknown>;
  const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
  const password = typeof input.password === "string" ? input.password : "";

  if (!email || !password) {
    return "Email and password are required";
  }
  if (email.length > 255 || !emailPattern.test(email)) {
    return "A valid email address is required";
  }

  return { email, password };
}

function sendAuthError(error: unknown, response: Response, next: NextFunction): void {
  if (error instanceof AuthError) {
    response.status(error.statusCode).json({ message: error.message });
    return;
  }

  next(error);
}

authRouter.post("/register", async (request, response, next) => {
  const credentials = parseCredentials(request.body);
  if (typeof credentials === "string") {
    response.status(400).json({ message: credentials });
    return;
  }

  if (credentials.password.length < 8) {
    response.status(400).json({ message: "Password must be at least 8 characters long" });
    return;
  }
  if (Buffer.byteLength(credentials.password, "utf8") > 72) {
    response.status(400).json({ message: "Password must not exceed 72 bytes" });
    return;
  }

  try {
    const user = await register(credentials.email, credentials.password);
    response.status(201).json({ user });
  } catch (error) {
    sendAuthError(error, response, next);
  }
});

authRouter.post("/login", async (request, response, next) => {
  const credentials = parseCredentials(request.body);
  if (typeof credentials === "string") {
    response.status(400).json({ message: credentials });
    return;
  }
  if (Buffer.byteLength(credentials.password, "utf8") > 72) {
    response.status(401).json({ message: "Invalid email or password" });
    return;
  }

  try {
    const result = await login(credentials.email, credentials.password);
    response.status(200).json(result);
  } catch (error) {
    sendAuthError(error, response, next);
  }
});

export { authRouter };
