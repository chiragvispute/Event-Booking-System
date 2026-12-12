import { randomUUID } from "node:crypto";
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
let otherUserToken: string;
let userId: string;
let otherUserId: string;
let venueId: string;

const createToken = (id: string, role: "ADMIN" | "USER") =>
  jwt.sign({ role }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: id
  });

const eventInput = (overrides: Record<string, unknown> = {}) => ({
  eventCode: `BOOK-${randomUUID()}`,
  name: "Booking Test Event",
  venueId,
  category: "Music",
  dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
  ticketPrice: 2500,
  seatsAvailable: 100,
  ...overrides
});

const createEvent = (overrides: Record<string, unknown> = {}) =>
  prisma.event.create({
    data: eventInput(overrides) as Parameters<typeof prisma.event.create>[0]["data"]
  });

const postBooking = (
  eventId: string,
  token: string,
  body: Record<string, unknown>
) =>
  request(app)
    .post(`/api/events/${eventId}/book`)
    .set("Authorization", `Bearer ${token}`)
    .send(body);

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.seatLog.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.user.deleteMany();

  const [admin, user, otherUser, venue] = await Promise.all([
    prisma.user.create({
      data: {
        email: "booking-admin@example.com",
        passwordHash: "test-password-hash",
        role: "ADMIN"
      }
    }),
    prisma.user.create({
      data: {
        email: "booking-user@example.com",
        passwordHash: "test-password-hash",
        role: "USER"
      }
    }),
    prisma.user.create({
      data: {
        email: "booking-other-user@example.com",
        passwordHash: "test-password-hash",
        role: "USER"
      }
    }),
    prisma.venue.create({
      data: {
        name: "Booking Test Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 1000
      }
    })
  ]);

  adminToken = createToken(admin.id, "ADMIN");
  userToken = createToken(user.id, "USER");
  otherUserToken = createToken(otherUser.id, "USER");
  userId = user.id;
  otherUserId = otherUser.id;
  venueId = venue.id;
});

describe("POST /api/events/:id/book", () => {
  it("books tickets, updates seats, snapshots the price, and records the seat log", async () => {
    const event = await createEvent();

    const response = await postBooking(event.id, userToken, { tickets: 2 });

    expect(response.status).toBe(201);
    expect(await prisma.event.findUnique({ where: { id: event.id } })).toMatchObject({
      seatsAvailable: 98
    });

    const booking = await prisma.booking.findFirst({
      where: { eventId: event.id, userId }
    });
    expect(booking).toMatchObject({
      eventId: event.id,
      userId,
      tickets: 2,
      totalPrice: event.ticketPrice * 2,
      status: "CONFIRMED"
    });

    const seatLog = await prisma.seatLog.findFirst({
      where: { eventId: event.id, bookingId: booking?.id }
    });
    expect(seatLog).toMatchObject({
      action: "BOOKED",
      delta: -2
    });
  });

  it("keeps the original booking total when an admin changes the event price", async () => {
    const event = await createEvent();

    const bookingResponse = await postBooking(event.id, userToken, {
      tickets: 2
    });
    expect(bookingResponse.status).toBe(201);

    const updateResponse = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ ticketPrice: 4000 });
    expect(updateResponse.status).toBe(200);

    const booking = await prisma.booking.findFirst({
      where: { eventId: event.id, userId }
    });
    expect(booking?.totalPrice).toBe(event.ticketPrice * 2);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))?.ticketPrice)
      .toBe(4000);
  });

  it.each([
    ["zero tickets", { tickets: 0 }],
    ["negative tickets", { tickets: -1 }],
    ["fractional tickets", { tickets: 1.5 }],
    ["a non-numeric ticket count", { tickets: "two" }],
    ["a missing ticket count", {}]
  ])("rejects %s without changing available seats", async (_case, body) => {
    const event = await createEvent();

    const response = await postBooking(event.id, userToken, body);

    expect(response.status).toBe(400);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))
      ?.seatsAvailable).toBe(event.seatsAvailable);
  });

  it("rejects a request for more seats than are available without changing the count", async () => {
    const event = await createEvent({ seatsAvailable: 1 });

    const response = await postBooking(event.id, userToken, { tickets: 2 });

    expect([400, 409]).toContain(response.status);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))
      ?.seatsAvailable).toBe(1);
  });

  it.each([
    [
      "a past event",
      { dateTime: new Date(Date.now() - 60 * 1000), isDeleted: false }
    ],
    ["a deleted event", { isDeleted: true }]
  ])("rejects booking %s", async (_case, overrides) => {
    const event = await createEvent(overrides);

    const response = await postBooking(event.id, userToken, { tickets: 1 });

    expect([400, 404]).toContain(response.status);
    expect(response.headers["content-type"]).toMatch(/application\/json/);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))
      ?.seatsAvailable).toBe(event.seatsAvailable);
  });

  it("allows only one concurrent request to book the last available seats", async () => {
    const event = await createEvent({ seatsAvailable: 2 });

    const responses = await Promise.all([
      postBooking(event.id, userToken, { tickets: 2 }),
      postBooking(event.id, otherUserToken, { tickets: 2 })
    ]);

    expect(responses.filter((response) => response.status === 201)).toHaveLength(1);
    expect(
      responses.filter((response) => [400, 409].includes(response.status))
    ).toHaveLength(1);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))
      ?.seatsAvailable).toBe(0);
    expect(
      await prisma.booking.count({ where: { eventId: event.id } })
    ).toBe(1);
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))
        ?.seatsAvailable
    ).toBeGreaterThanOrEqual(0);
  });

  it("requires authentication", async () => {
    const event = await createEvent();

    const response = await request(app)
      .post(`/api/events/${event.id}/book`)
      .send({ tickets: 1 });

    expect(response.status).toBe(401);
  });
});

describe("POST /api/events/:id/add-seats", () => {
  it("allows an admin to add seats and records the seat log", async () => {
    const event = await createEvent();

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats: 50 });

    expect(response.status).toBe(200);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))
      ?.seatsAvailable).toBe(event.seatsAvailable + 50);
    expect(
      await prisma.seatLog.findFirst({
        where: { eventId: event.id },
        orderBy: { createdAt: "desc" }
      })
    ).toMatchObject({
      action: "ADMIN_ADDED",
      delta: 50,
      seatsBefore: event.seatsAvailable,
      seatsAfter: event.seatsAvailable + 50
    });
  });

  it("rejects adding seats by a regular user", async () => {
    const event = await createEvent();

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set("Authorization", `Bearer ${userToken}`)
      .send({ seats: 50 });

    expect(response.status).toBe(403);
  });

  it.each([
    ["zero seats", 0],
    ["negative seats", -5],
    ["fractional seats", 2.5]
  ])("rejects %s", async (_case, seats) => {
    const event = await createEvent();

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats });

    expect(response.status).toBe(400);
    expect((await prisma.event.findUnique({ where: { id: event.id } }))
      ?.seatsAvailable).toBe(event.seatsAvailable);
  });
});

describe("GET /api/bookings/me", () => {
  it("returns only the authenticated user's bookings with event and booking details", async () => {
    const event = await createEvent();
    const otherEvent = await createEvent({ name: "Other User's Event" });

    await prisma.booking.create({
      data: {
        userId,
        eventId: event.id,
        tickets: 2,
        totalPrice: event.ticketPrice * 2,
        status: "CONFIRMED"
      }
    });
    await prisma.booking.create({
      data: {
        userId: otherUserId,
        eventId: otherEvent.id,
        tickets: 3,
        totalPrice: otherEvent.ticketPrice * 3,
        status: "CONFIRMED"
      }
    });

    const response = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${userToken}`);

    expect(response.status).toBe(200);
    const bookings = Array.isArray(response.body)
      ? response.body
      : response.body.bookings;
    expect(bookings).toHaveLength(1);
    expect(bookings[0]).toMatchObject({
      userId,
      eventId: event.id,
      tickets: 2,
      totalPrice: event.ticketPrice * 2,
      status: "CONFIRMED",
      event: {
        id: event.id,
        name: event.name
      }
    });
    expect(bookings[0].bookedAt).toEqual(expect.any(String));
    expect(bookings[0].userId).not.toBe(otherUserId);
  });

  it("requires authentication", async () => {
    const response = await request(app).get("/api/bookings/me");

    expect(response.status).toBe(401);
  });
});
