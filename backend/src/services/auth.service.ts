import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import jwt from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

const passwordHashRounds = 12;

export class AuthError extends Error {
  constructor(
    readonly statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export async function register(email: string, password: string) {
  const passwordHash = await bcrypt.hash(password, passwordHashRounds);

  try {
    return await prisma.user.create({
      data: { email, passwordHash },
      select: {
        id: true,
        email: true,
        role: true,
        createdAt: true
      }
    });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new AuthError(409, "An account with this email is already registered");
    }

    throw error;
  }
}

export async function login(email: string, password: string) {
  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      passwordHash: true,
      role: true,
      createdAt: true
    }
  });

  if (!user || !(await bcrypt.compare(password, user.passwordHash))) {
    throw new AuthError(401, "Invalid email or password");
  }

  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    throw new AuthError(500, "Authentication service is not configured");
  }

  const token = jwt.sign(
    { role: user.role },
    secret,
    {
      algorithm: "HS256",
      expiresIn: "1h",
      subject: user.id
    }
  );

  return {
    token,
    user: {
      id: user.id,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt
    }
  };
}
