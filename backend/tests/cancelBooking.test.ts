import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const jwtSecret =
  process.env.JWT_SECRET ??
  "test-only-jwt-secret-with-at-least-32-characters";

let ownerToken: string;
let otherUserToken: string;
let ownerId: string;
let venueId: string;

const createToken = (id: string) =>
  jwt.sign({ role: "USER" }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: id
  });

const createEventAndBooking = async ({
  dateTime = new Date(Date.now() + 24 * 60 * 60 * 1000),
  status = "CONFIRMED",
  seatsAvailable = 96,
  tickets = 4
}: {
  dateTime?: Date;
  status?: "CONFIRMED" | "CANCELLED";
  seatsAvailable?: number;
  tickets?: number;
} = {}) => {
  const event = await prisma.event.create({
    data: {
      eventCode: `CANCEL-${randomUUID()}`,
      name: "Cancellation Test Event",
      venueId,
      category: "Music",
      dateTime,
      ticketPrice: 2500,
      seatsAvailable
    }
  });
  const booking = await prisma.booking.create({
    data: {
      userId: ownerId,
      eventId: event.id,
      tickets,
      totalPrice: event.ticketPrice * tickets,
      status,
      ...(status === "CANCELLED" ? { cancelledAt: new Date() } : {})
    }
  });

  return { event, booking };
};

const cancelBooking = (bookingId: string, token?: string) => {
  const cancelRequest = request(app).post(
    `/api/bookings/${bookingId}/cancel`
  );
  return token
    ? cancelRequest.set("Authorization", `Bearer ${token}`)
    : cancelRequest;
};

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.seatLog.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.user.deleteMany();

  const [owner, otherUser, venue] = await Promise.all([
    prisma.user.create({
      data: {
        email: "cancel-owner@example.com",
        passwordHash: "test-password-hash",
        role: "USER"
      }
    }),
    prisma.user.create({
      data: {
        email: "cancel-other-user@example.com",
        passwordHash: "test-password-hash",
        role: "USER"
      }
    }),
    prisma.venue.create({
      data: {
        name: "Cancellation Test Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 1000
      }
    })
  ]);

  ownerId = owner.id;
  ownerToken = createToken(owner.id);
  otherUserToken = createToken(otherUser.id);
  venueId = venue.id;
});

describe("POST /api/bookings/:id/cancel", () => {
  it("requires authentication", async () => {
    const { booking } = await createEventAndBooking();

    const response = await cancelBooking(booking.id);

    expect(response.status).toBe(401);
  });

  it("prevents another user from cancelling a booking without changing it or its event", async () => {
    const { event, booking } = await createEventAndBooking();

    const response = await cancelBooking(booking.id, otherUserToken);

    expect([403, 404]).toContain(response.status);
    expect(await prisma.booking.findUnique({ where: { id: booking.id } }))
      .toMatchObject({
        status: "CONFIRMED",
        cancelledAt: null
      });
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))
        ?.seatsAvailable
    ).toBe(event.seatsAvailable);
  });

  it("returns 404 for a booking that does not exist", async () => {
    const response = await cancelBooking(randomUUID(), ownerToken);

    expect(response.status).toBe(404);
  });

  it("cancels the owner's confirmed booking, restores seats, and records the refund", async () => {
    const { event, booking } = await createEventAndBooking();

    const response = await cancelBooking(booking.id, ownerToken);

    expect(response.status).toBe(200);
    const cancelledBooking = await prisma.booking.findUnique({
      where: { id: booking.id }
    });
    expect(cancelledBooking?.status).toBe("CANCELLED");
    expect(cancelledBooking?.cancelledAt).toEqual(expect.any(Date));
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))
        ?.seatsAvailable
    ).toBe(event.seatsAvailable + booking.tickets);
    expect(
      await prisma.seatLog.findFirst({
        where: { bookingId: booking.id },
        orderBy: { createdAt: "desc" }
      })
    ).toMatchObject({
      action: "CANCELLATION_REFUND",
      delta: booking.tickets,
      reason: "CANCELLED",
      seatsBefore: event.seatsAvailable,
      seatsAfter: event.seatsAvailable + booking.tickets
    });
  });

  it("rejects cancellation after the event has started without restoring seats", async () => {
    const { event, booking } = await createEventAndBooking({
      dateTime: new Date(Date.now() - 60 * 1000)
    });

    const response = await cancelBooking(booking.id, ownerToken);

    expect(response.status).toBe(400);
    expect(
      await prisma.booking.findUnique({ where: { id: booking.id } })
    ).toMatchObject({
      status: "CONFIRMED",
      cancelledAt: null
    });
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))
        ?.seatsAvailable
    ).toBe(event.seatsAvailable);
  });

  it("rejects a second cancellation without refunding seats again", async () => {
    const { event, booking } = await createEventAndBooking({
      status: "CANCELLED"
    });

    const response = await cancelBooking(booking.id, ownerToken);

    expect([400, 409]).toContain(response.status);
    expect(
      await prisma.booking.findUnique({ where: { id: booking.id } })
    ).toMatchObject({ status: "CANCELLED" });
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))
        ?.seatsAvailable
    ).toBe(event.seatsAvailable);
    expect(
      await prisma.seatLog.count({
        where: { bookingId: booking.id, action: "CANCELLATION_REFUND" }
      })
    ).toBe(0);
  });

  it("allows only one of two concurrent cancellation requests to refund the seats", async () => {
    const { event, booking } = await createEventAndBooking();

    const responses = await Promise.all([
      cancelBooking(booking.id, ownerToken),
      cancelBooking(booking.id, ownerToken)
    ]);

    expect(responses.filter((response) => response.status === 200)).toHaveLength(
      1
    );
    expect(
      responses.filter((response) => [400, 409].includes(response.status))
    ).toHaveLength(1);
    expect(
      (await prisma.event.findUnique({ where: { id: event.id } }))
        ?.seatsAvailable
    ).toBe(event.seatsAvailable + booking.tickets);
    expect(
      await prisma.seatLog.count({
        where: { bookingId: booking.id, action: "CANCELLATION_REFUND" }
      })
    ).toBe(1);
  });
});
