import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.booking.deleteMany();
  await prisma.user.deleteMany();
});

describe("POST /api/auth/register", () => {
  it("registers a user without returning the password", async () => {
    const response = await request(app).post("/api/auth/register").send({
      email: "taylor@example.com",
      password: "correct-horse-battery"
    });

    expect(response.status).toBe(201);
    expect(response.body.user).toMatchObject({
      email: "taylor@example.com",
      role: "USER"
    });
    expect(response.body.user).not.toHaveProperty("password");
    expect(response.body.user).not.toHaveProperty("passwordHash");

    const savedUser = await prisma.user.findUnique({
      where: { email: "taylor@example.com" }
    });
    expect(savedUser).not.toBeNull();
    expect(savedUser?.passwordHash).not.toBe("correct-horse-battery");
  });

  it("rejects duplicate email addresses", async () => {
    const user = {
      email: "taylor@example.com",
      password: "correct-horse-battery"
    };

    await request(app).post("/api/auth/register").send(user);
    const response = await request(app)
      .post("/api/auth/register")
      .send(user);

    expect([400, 409]).toContain(response.status);
    expect(response.body.message).toMatch(/email|already exists|registered/i);
  });

  it.each([
    ["missing email", { password: "correct-horse-battery" }],
    ["missing password", { email: "taylor@example.com" }],
    [
      "invalid email",
      { email: "not-an-email", password: "correct-horse-battery" }
    ],
    [
      "short password",
      { email: "taylor@example.com", password: "short" }
    ]
  ])("rejects registration with %s", async (_case, body) => {
    const response = await request(app).post("/api/auth/register").send(body);

    expect(response.status).toBe(400);
  });
});

describe("POST /api/auth/login", () => {
  it("returns a signed token and the user's role for valid credentials", async () => {
    await request(app).post("/api/auth/register").send({
      email: "taylor@example.com",
      password: "correct-horse-battery"
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "taylor@example.com",
      password: "correct-horse-battery"
    });

    expect(response.status).toBe(200);
    expect(response.body.token).toEqual(expect.any(String));
    expect(response.body.token.split(".")).toHaveLength(3);
    expect(response.body.user.role).toBe("USER");
  });

  it("rejects an incorrect password", async () => {
    await request(app).post("/api/auth/register").send({
      email: "taylor@example.com",
      password: "correct-horse-battery"
    });

    const response = await request(app).post("/api/auth/login").send({
      email: "taylor@example.com",
      password: "incorrect-password"
    });

    expect(response.status).toBe(401);
  });

  it("rejects an email address that is not registered", async () => {
    const response = await request(app).post("/api/auth/login").send({
      email: "unknown@example.com",
      password: "correct-horse-battery"
    });

    expect(response.status).toBe(401);
  });
});
