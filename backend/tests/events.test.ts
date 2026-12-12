import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const jwtSecret =
  process.env.JWT_SECRET ??
  "test-only-jwt-secret-with-at-least-32-characters";

let adminToken: string;
let userToken: string;
let venueId: string;

const eventInput = (overrides: Record<string, unknown> = {}) => ({
  eventCode: "EVT-001",
  name: "Test Concert",
  venueId,
  category: "Music",
  dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  ticketPrice: 2500,
  seatsAvailable: 100,
  ...overrides
});

const createToken = (userId: string, role: "ADMIN" | "USER") =>
  jwt.sign({ role }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: userId
  });

const responseEvents = (body: unknown): Array<{ id: string; eventCode: string }> =>
  Array.isArray(body)
    ? body
    : (body as { events: Array<{ id: string; eventCode: string }> }).events;

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.seatLog.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.user.deleteMany();

  const [admin, user, venue] = await Promise.all([
    prisma.user.create({
      data: {
        email: "admin@example.com",
        passwordHash: "test-password-hash",
        role: "ADMIN"
      }
    }),
    prisma.user.create({
      data: {
        email: "user@example.com",
        passwordHash: "test-password-hash",
        role: "USER"
      }
    }),
    prisma.venue.create({
      data: {
        name: "Test Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 1000
      }
    })
  ]);

  adminToken = createToken(admin.id, "ADMIN");
  userToken = createToken(user.id, "USER");
  venueId = venue.id;
});

describe("/api/events authentication and authorization", () => {
  it.each([
    ["missing token", undefined],
    ["invalid token", "not-a-valid-jwt"]
  ])("rejects GET requests with a %s", async (_case, token) => {
    const requestBuilder = request(app).get("/api/events");
    const response = token
      ? await requestBuilder.set("Authorization", `Bearer ${token}`)
      : await requestBuilder;

    expect(response.status).toBe(401);
  });

  it("rejects event creation by a regular user", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${userToken}`)
      .send(eventInput());

    expect(response.status).toBe(403);
  });

  it.each(["PUT", "DELETE"] as const)(
    "rejects %s requests by a regular user",
    async (method) => {
      const event = await prisma.event.create({
        data: eventInput() as Parameters<typeof prisma.event.create>[0]["data"]
      });

      const response =
        method === "PUT"
          ? await request(app)
              .put(`/api/events/${event.id}`)
              .set("Authorization", `Bearer ${userToken}`)
              .send({ name: "Updated Test Concert" })
          : await request(app)
              .delete(`/api/events/${event.id}`)
              .set("Authorization", `Bearer ${userToken}`);

      expect(response.status).toBe(403);
    }
  );
});

describe("POST /api/events", () => {
  it("creates an event and records its initial seat allocation", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventInput());

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      eventCode: "EVT-001",
      name: "Test Concert",
      venueId,
      category: "Music",
      ticketPrice: 2500,
      seatsAvailable: 100
    });

    const eventId = response.body.id as string;
    const seatLog = await prisma.seatLog.findFirst({
      where: { eventId },
      orderBy: { createdAt: "asc" }
    });
    expect(seatLog).toMatchObject({
      action: "INITIAL_ALLOCATION",
      delta: 100,
      seatsBefore: 0,
      seatsAfter: 100
    });
  });

  it("rejects an event code that already exists", async () => {
    await prisma.event.create({ data: eventInput() });

    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventInput({ name: "Another Concert" }));

    expect([400, 409]).toContain(response.status);
    expect(response.body.message).toMatch(/event.?code|already exists|duplicate/i);
  });

  it.each([
    ["negative ticket price", { ticketPrice: -1 }],
    ["negative available seats", { seatsAvailable: -1 }],
    ["missing required fields", { eventCode: undefined, name: undefined }]
  ])("rejects an event with %s", async (_case, overrides) => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(eventInput(overrides));

    expect(response.status).toBe(400);
  });
});

describe("GET /api/events", () => {
  it("returns only future events that have not been soft-deleted", async () => {
    const pastEvent = await prisma.event.create({
      data: eventInput({
        eventCode: "EVT-PAST",
        dateTime: new Date(Date.now() - 24 * 60 * 60 * 1000)
      })
    });
    const upcomingEvent = await prisma.event.create({
      data: eventInput({ eventCode: "EVT-UPCOMING" })
    });
    await prisma.event.create({
      data: eventInput({ eventCode: "EVT-DELETED", isDeleted: true })
    });

    const response = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    expect(responseEvents(response.body).map((event) => event.id)).toEqual([
      upcomingEvent.id
    ]);
    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: upcomingEvent.id,
          venue: { name: "Test Venue" }
        })
      ])
    );
    expect(responseEvents(response.body).map((event) => event.id)).not.toContain(
      pastEvent.id
    );
  });
});

describe("PUT /api/events/:id", () => {
  it("updates an event without treating its unchanged event code as a duplicate", async () => {
    const event = await prisma.event.create({ data: eventInput() });

    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ eventCode: event.eventCode, name: "Updated Test Concert" });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      eventCode: event.eventCode,
      name: "Updated Test Concert"
    });
  });

  it("rejects an event code belonging to a different event", async () => {
    const event = await prisma.event.create({ data: eventInput() });
    await prisma.event.create({
      data: eventInput({
        eventCode: "EVT-002",
        name: "Second Test Concert"
      })
    });

    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ eventCode: "EVT-002" });

    expect([400, 409]).toContain(response.status);
    expect(response.body.message).toMatch(/event.?code|already exists|duplicate/i);
  });
});

describe("DELETE /api/events/:id", () => {
  it("deletes an event and omits it from subsequent event listings", async () => {
    const event = await prisma.event.create({ data: eventInput() });

    const deleteResponse = await request(app)
      .delete(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`);

    expect([200, 204]).toContain(deleteResponse.status);

    const listResponse = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${userToken}`);

    expect(listResponse.status).toBe(200);
    expect(responseEvents(listResponse.body).map((listedEvent) => listedEvent.id))
      .not.toContain(event.id);
  });
});

describe("GET /api/venues", () => {
  it("returns venue details for an administrator", async () => {
    const secondVenue = await prisma.venue.create({
      data: {
        name: "Second Test Venue",
        city: "Test City",
        address: "456 Test Avenue",
        capacity: 2000
      }
    });

    const response = await request(app)
      .get("/api/venues")
      .set("Authorization", `Bearer ${adminToken}`);

    expect(response.status).toBe(200);
    expect(response.body).toEqual([
      {
        id: secondVenue.id,
        name: "Second Test Venue",
        city: "Test City",
        address: "456 Test Avenue",
        capacity: 2000
      },
      {
        id: venueId,
        name: "Test Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 1000
      }
    ]);
  });

  it("requires authentication", async () => {
    const response = await request(app).get("/api/venues");

    expect(response.status).toBe(401);
  });

  it("rejects access by a regular user", async () => {
    const response = await request(app)
      .get("/api/venues")
      .set("Authorization", `Bearer ${userToken}`);

    expect(response.status).toBe(403);
  });
});
