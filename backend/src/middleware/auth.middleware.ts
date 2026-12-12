import type { NextFunction, Request, Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";

export type Role = "ADMIN" | "USER";
export type AuthContext = { userId: string; role: Role };

export function authenticate(
  request: Request,
  response: Response,
  next: NextFunction
) {
  const authorization = request.get("authorization");
  const tokenMatch = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    response.status(401).json({ message: "Authentication is required" });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    response.status(500).json({ message: "Authentication service is not configured" });
    return;
  }

  let payload: string | JwtPayload;
  try {
    payload = jwt.verify(tokenMatch[1], secret, { algorithms: ["HS256"] });
  } catch {
    response.status(401).json({ message: "A valid authentication token is required" });
    return;
  }

  if (typeof payload === "string" || typeof payload.sub !== "string" || !payload.sub) {
    response.status(401).json({ message: "A valid authentication token is required" });
    return;
  }

  const role: Role | null =
    payload.role === "ADMIN" || payload.role === "USER" ? payload.role : null;
  if (!role) {
    response.status(401).json({ message: "A valid authentication token is required" });
    return;
  }

  response.locals.auth = { userId: payload.sub, role } satisfies AuthContext;
  next();
}

export function requireAdmin(
  _request: Request,
  response: Response,
  next: NextFunction
) {
  const auth = response.locals.auth as AuthContext | undefined;
  if (auth?.role !== "ADMIN") {
    response.status(403).json({ message: "Administrator access is required" });
    return;
  }
  next();
}
