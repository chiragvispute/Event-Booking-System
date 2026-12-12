import request from "supertest";
import { afterAll, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

afterAll(async () => {
  await prisma.$disconnect();
});

describe("CORS", () => {
  it("allows credentialed authentication preflights from the Vite development origin", async () => {
    const response = await request(app)
      .options("/api/auth/login")
      .set("Origin", "http://localhost:5173")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "http://localhost:5173"
    );
    expect(response.headers["access-control-allow-methods"]).toBe(
      "GET,POST,PUT,DELETE,OPTIONS"
    );
    expect(response.headers["access-control-allow-headers"]).toBe(
      "Content-Type,Authorization"
    );
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("allows credentialed preflight requests from the deployed Netlify origin", async () => {
    const response = await request(app)
      .options("/api/auth/login")
      .set("Origin", "https://voluble-licorice-b291e5.netlify.app")
      .set("Access-Control-Request-Method", "POST")
      .set("Access-Control-Request-Headers", "authorization,content-type");

    expect(response.status).toBe(204);
    expect(response.headers["access-control-allow-origin"]).toBe(
      "https://voluble-licorice-b291e5.netlify.app"
    );
    expect(response.headers["access-control-allow-credentials"]).toBe("true");
  });

  it("allows requests without an Origin header", async () => {
    const response = await request(app).post("/api/auth/register").send({});

    expect(response.status).toBe(400);
    expect(response.headers["access-control-allow-origin"]).toBeUndefined();
  });
});
