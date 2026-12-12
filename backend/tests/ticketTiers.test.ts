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
let adminId: string;
let userId: string;
let venueId: string;

const eventInput = (overrides: Record<string, unknown> = {}) => ({
  eventCode: `TIER-${randomUUID()}`,
  name: "Tiered Concert",
  venueId,
  category: "Music",
  dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
  ticketPrice: 3000,
  seatsAvailable: 100,
  ...overrides
});

const tokenFor = (id: string, role: "ADMIN" | "USER") =>
  jwt.sign({ role }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: id
  });

const createEvent = async (overrides: Record<string, unknown> = {}) => {
  const response = await request(app)
    .post("/api/events")
    .set("Authorization", `Bearer ${adminToken}`)
    .send(eventInput(overrides));
  expect(response.status).toBe(201);
  return response.body as {
    id: string;
    ticketPrice: number;
    seatsAvailable: number;
    tiers: Array<{
      id: string;
      name: string;
      price: number;
      seatsAvailable: number;
    }>;
  };
};

const book = (eventId: string, body: Record<string, unknown>) =>
  request(app)
    .post(`/api/events/${eventId}/book`)
    .set("Authorization", `Bearer ${userToken}`)
    .send(body);

afterAll(async () => {
  const testEvents = await prisma.event.findMany({
    where: { eventCode: { startsWith: "TIER-" } },
    select: { id: true }
  });
  const eventIds = testEvents.map((event) => event.id);
  if (eventIds.length > 0) {
    await prisma.seatLog.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.booking.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.ticketTier.deleteMany({ where: { eventId: { in: eventIds } } });
    await prisma.event.deleteMany({ where: { id: { in: eventIds } } });
  }
  await prisma.user.deleteMany({ where: { id: { in: [adminId, userId] } } });
  await prisma.venue.deleteMany({ where: { id: venueId } });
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
        email: "tier-admin@example.com",
        passwordHash: "test-password-hash",
        role: "ADMIN"
      }
    }),
    prisma.user.create({
      data: {
        email: "tier-user@example.com",
        passwordHash: "test-password-hash"
      }
    }),
    prisma.venue.create({
      data: {
        name: "Tier Test Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 1000
      }
    })
  ]);

  adminId = admin.id;
  adminToken = tokenFor(admin.id, "ADMIN");
  userToken = tokenFor(user.id, "USER");
  userId = user.id;
  venueId = venue.id;
});

describe("ticket tiers", () => {
  it("creates multiple tiers and derives event seats and minimum price", async () => {
    const response = await request(app)
      .post("/api/events")
      .set("Authorization", `Bearer ${adminToken}`)
      .send(
        eventInput({
          ticketPrice: 9000,
          seatsAvailable: 999,
          tiers: [
            { name: "VIP", price: 9000, seatsAvailable: 12 },
            { name: "General", price: 2500, seatsAvailable: 80 }
          ]
        })
      );

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      ticketPrice: 2500,
      seatsAvailable: 92
    });
    expect(response.body.tiers).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          eventId: response.body.id,
          name: "VIP",
          price: 9000,
          seatsAvailable: 12
        }),
        expect.objectContaining({
          eventId: response.body.id,
          name: "General",
          price: 2500,
          seatsAvailable: 80
        })
      ])
    );

    const listResponse = await request(app)
      .get("/api/events")
      .set("Authorization", `Bearer ${userToken}`);
    expect(listResponse.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: response.body.id,
          tiers: expect.arrayContaining([
            expect.objectContaining({ name: "VIP", price: 9000 })
          ])
        })
      ])
    );

    const searchResponse = await request(app)
      .get("/api/events/search?name=Tiered")
      .set("Authorization", `Bearer ${userToken}`);
    expect(searchResponse.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: response.body.id,
          tiers: expect.arrayContaining([
            expect.objectContaining({ name: "General", price: 2500 })
          ])
        })
      ])
    );
  });

  it("books the selected tier and snapshots its price in the booking and seat log", async () => {
    const event = await createEvent({
      tiers: [
        { name: "General", price: 2500, seatsAvailable: 10 },
        { name: "VIP", price: 9000, seatsAvailable: 4 }
      ]
    });
    const vip = event.tiers.find((tier) => tier.name === "VIP");
    expect(vip).toBeDefined();

    const response = await book(event.id, { tickets: 2, tierId: vip?.id });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      userId,
      tierId: vip?.id,
      tickets: 2,
      totalPrice: 18000
    });
    expect(await prisma.ticketTier.findUnique({ where: { id: vip?.id } }))
      .toMatchObject({ seatsAvailable: 2 });
    expect(await prisma.event.findUnique({ where: { id: event.id } }))
      .toMatchObject({ seatsAvailable: 12 });
    expect(
      await prisma.seatLog.findFirst({
        where: { bookingId: response.body.id }
      })
    ).toMatchObject({ tierId: vip?.id, delta: -2 });

    const bookingsResponse = await request(app)
      .get("/api/bookings/me")
      .set("Authorization", `Bearer ${userToken}`);
    expect(bookingsResponse.body).toEqual([
      expect.objectContaining({
        id: response.body.id,
        tier: expect.objectContaining({ id: vip?.id, name: "VIP" })
      })
    ]);
  });

  it("restores both tier and event seats when a tier booking is cancelled", async () => {
    const event = await createEvent({
      tiers: [
        { name: "General", price: 2500, seatsAvailable: 10 },
        { name: "Fan Pit", price: 6500, seatsAvailable: 6 }
      ]
    });
    const fanPit = event.tiers.find((tier) => tier.name === "Fan Pit");
    const bookingResponse = await book(event.id, {
      tickets: 3,
      tierId: fanPit?.id
    });
    expect(bookingResponse.status).toBe(201);

    const cancellation = await request(app)
      .post(`/api/bookings/${bookingResponse.body.id}/cancel`)
      .set("Authorization", `Bearer ${userToken}`);

    expect(cancellation.status).toBe(200);
    expect(await prisma.ticketTier.findUnique({ where: { id: fanPit?.id } }))
      .toMatchObject({ seatsAvailable: 6 });
    expect(await prisma.event.findUnique({ where: { id: event.id } }))
      .toMatchObject({ seatsAvailable: 16 });
    expect(
      await prisma.seatLog.findFirst({
        where: {
          bookingId: bookingResponse.body.id,
          action: "CANCELLATION_REFUND"
        }
      })
    ).toMatchObject({ tierId: fanPit?.id, delta: 3 });
  });

  it("preserves legacy event creation and booking calls without tiers or tierId", async () => {
    const event = await createEvent();

    expect(event).toMatchObject({
      ticketPrice: 3000,
      seatsAvailable: 100,
      tiers: [{ name: "General", price: 3000, seatsAvailable: 100 }]
    });

    const general = event.tiers[0];
    const response = await book(event.id, { tickets: 2 });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      tierId: general.id,
      tickets: 2,
      totalPrice: 6000
    });
    expect(await prisma.ticketTier.findUnique({ where: { id: general.id } }))
      .toMatchObject({ seatsAvailable: 98 });
  });

  it("keeps the General tier in sync when its event price or capacity is updated", async () => {
    const event = await createEvent();

    const response = await request(app)
      .put(`/api/events/${event.id}`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ ticketPrice: 4200, seatsAvailable: 75 });

    expect(response.status).toBe(200);
    expect(await prisma.event.findUnique({ where: { id: event.id } }))
      .toMatchObject({ ticketPrice: 4200, seatsAvailable: 75 });
    expect(
      await prisma.ticketTier.findFirst({
        where: { eventId: event.id, name: "General" }
      })
    ).toMatchObject({ price: 4200, seatsAvailable: 75 });
  });

  it("adds seats to the selected tier and event in one transaction", async () => {
    const event = await createEvent({
      tiers: [
        { name: "General", price: 2500, seatsAvailable: 10 },
        { name: "VIP", price: 9000, seatsAvailable: 4 }
      ]
    });
    const vip = event.tiers.find((tier) => tier.name === "VIP");

    const response = await request(app)
      .post(`/api/events/${event.id}/add-seats`)
      .set("Authorization", `Bearer ${adminToken}`)
      .send({ seats: 3, tierId: vip?.id });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ seatsAvailable: 17 });
    expect(await prisma.event.findUnique({ where: { id: event.id } }))
      .toMatchObject({ seatsAvailable: 17 });
    expect(await prisma.ticketTier.findUnique({ where: { id: vip?.id } }))
      .toMatchObject({ seatsAvailable: 7 });
    expect(
      await prisma.seatLog.findFirst({
        where: { eventId: event.id, action: "ADMIN_ADDED" }
      })
    ).toMatchObject({ tierId: vip?.id, delta: 3 });
  });
});
