import { createHmac, randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { ordersCreateMock } = vi.hoisted(() => ({
  ordersCreateMock: vi.fn()
}));

vi.mock("razorpay", () => ({
  default: class MockRazorpay {
    orders = {
      create: ordersCreateMock
    };
  }
}));

import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const jwtSecret =
  process.env.JWT_SECRET ?? "test-only-jwt-secret-with-at-least-32-characters";
const razorpayKeyId = "rzp_test_unit_key";
const razorpaySecret = "test-razorpay-secret";
const userToken = jwt.sign({ role: "USER" }, jwtSecret, {
  algorithm: "HS256",
  subject: randomUUID()
});

const signPayment = (orderId: string, paymentId: string) =>
  createHmac("sha256", razorpaySecret)
    .update(`${orderId}|${paymentId}`)
    .digest("hex");

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  ordersCreateMock.mockReset();
  process.env.RAZORPAY_KEY_ID = razorpayKeyId;
  process.env.RAZORPAY_KEY_SECRET = razorpaySecret;
  await prisma.seatLog.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.user.deleteMany();
});

afterEach(() => {
  delete process.env.RAZORPAY_KEY_ID;
  delete process.env.RAZORPAY_KEY_SECRET;
});

describe("POST /api/create-order", () => {
  it("requires authentication", async () => {
    const response = await request(app)
      .post("/api/create-order")
      .send({ eventId: randomUUID(), tickets: 1 });

    expect(response.status).toBe(401);
  });

  it("rejects invalid ticket requests before contacting Razorpay", async () => {
    const response = await request(app)
      .post("/api/create-order")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ eventId: randomUUID(), tickets: 0 });

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/tickets/i);
  });

  it("rejects orders below the Razorpay minimum amount", async () => {
    const venue = await prisma.venue.create({
      data: {
        name: "Payment Test Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 100
      }
    });
    const event = await prisma.event.create({
      data: {
        eventCode: `PAY-${randomUUID()}`,
        name: "Minimum Amount Test",
        venueId: venue.id,
        category: "Music",
        dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
        ticketPrice: 99,
        seatsAvailable: 10
      }
    });

    const response = await request(app)
      .post("/api/create-order")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 1 });

    expect(response.status).toBe(400);
    expect(response.body.message).toMatch(/100 paise/i);
  });

  it("creates an order with the configured public key_id and calculated amount", async () => {
    const venue = await prisma.venue.create({
      data: {
        name: "Order Success Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 100
      }
    });
    const event = await prisma.event.create({
      data: {
        eventCode: `PAY-${randomUUID()}`,
        name: "Order Success Event",
        venueId: venue.id,
        category: "Music",
        dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
        ticketPrice: 50000,
        seatsAvailable: 10
      }
    });
    ordersCreateMock.mockResolvedValue({ id: "order_mock_123" });

    const response = await request(app)
      .post("/api/create-order")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 2 });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({
      order_id: "order_mock_123",
      amount: 100000,
      currency: "INR",
      key_id: razorpayKeyId
    });
  });

  it("surfaces an authentication error when Razorpay rejects API credentials", async () => {
    const venue = await prisma.venue.create({
      data: {
        name: "Auth Failure Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 100
      }
    });
    const event = await prisma.event.create({
      data: {
        eventCode: `PAY-${randomUUID()}`,
        name: "Auth Failure Event",
        venueId: venue.id,
        category: "Music",
        dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
        ticketPrice: 50000,
        seatsAvailable: 10
      }
    });
    ordersCreateMock.mockRejectedValue({
      statusCode: 401,
      error: { description: "Authentication failed", code: "BAD_REQUEST_ERROR" }
    });

    const response = await request(app)
      .post("/api/create-order")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 1 });

    expect(response.status).toBe(500);
    expect(response.body.message).toMatch(/authentication failed/i);
  });

  it("returns 500 when Razorpay credentials are missing", async () => {
    delete process.env.RAZORPAY_KEY_ID;
    delete process.env.RAZORPAY_KEY_SECRET;
    const venue = await prisma.venue.create({
      data: {
        name: "Missing Config Venue",
        city: "Test City",
        address: "123 Test Street",
        capacity: 100
      }
    });
    const event = await prisma.event.create({
      data: {
        eventCode: `PAY-${randomUUID()}`,
        name: "Missing Config Event",
        venueId: venue.id,
        category: "Music",
        dateTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
        ticketPrice: 50000,
        seatsAvailable: 10
      }
    });

    const response = await request(app)
      .post("/api/create-order")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ eventId: event.id, tickets: 1 });

    expect(response.status).toBe(500);
    expect(response.body.message).toMatch(/not configured/i);
  });
});

describe("POST /api/verify-payment", () => {
  it("accepts a valid Razorpay payment signature", async () => {
    process.env.RAZORPAY_KEY_SECRET = razorpaySecret;
    const orderId = "order_test_123";
    const paymentId = "pay_test_456";

    const response = await request(app)
      .post("/api/verify-payment")
      .set("Authorization", `Bearer ${userToken}`)
      .send({
        razorpay_order_id: orderId,
        razorpay_payment_id: paymentId,
        razorpay_signature: signPayment(orderId, paymentId)
      });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({ verified: true });
  });

  it("rejects a signature that does not match the order and payment", async () => {
    process.env.RAZORPAY_KEY_SECRET = razorpaySecret;

    const response = await request(app)
      .post("/api/verify-payment")
      .set("Authorization", `Bearer ${userToken}`)
      .send({
        razorpay_order_id: "order_test_123",
        razorpay_payment_id: "pay_test_456",
        razorpay_signature: "0".repeat(64)
      });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ verified: false });
  });

  it("rejects missing payment fields", async () => {
    const response = await request(app)
      .post("/api/verify-payment")
      .set("Authorization", `Bearer ${userToken}`)
      .send({ razorpay_order_id: "order_test_123" });

    expect(response.status).toBe(400);
  });
});
