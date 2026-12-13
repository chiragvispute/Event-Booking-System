import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import Razorpay from "razorpay";
import { getOrderAmount } from "../repositories/payments.repository.js";

export class RazorpayApiError extends Error {
  readonly statusCode?: number;

  constructor(message: string, statusCode?: number) {
    super(message);
    this.name = "RazorpayApiError";
    this.statusCode = statusCode;
  }
}

export type CreatePaymentOrderResult =
  | {
      kind: "created";
      order_id: string;
      amount: number;
      currency: string;
      key_id: string;
    }
  | Exclude<Awaited<ReturnType<typeof getOrderAmount>>, { kind: "available" }>;

function extractRazorpayError(error: unknown): {
  message: string;
  statusCode?: number;
} {
  if (typeof error === "object" && error !== null) {
    const candidate = error as {
      statusCode?: unknown;
      message?: unknown;
      error?: { description?: unknown };
    };
    const statusCode =
      typeof candidate.statusCode === "number" ? candidate.statusCode : undefined;
    const description =
      typeof candidate.error?.description === "string"
        ? candidate.error.description.trim()
        : typeof candidate.message === "string"
          ? candidate.message.trim()
          : "";

    if (statusCode === 401) {
      return {
        statusCode,
        message:
          "Razorpay authentication failed. Verify RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET."
      };
    }
    if (description) {
      return {
        statusCode,
        message: `Unable to create a payment order: ${description}`
      };
    }
  }
  return { message: "Unable to create a payment order" };
}

export async function createPaymentOrder(
  eventId: string,
  userId: string,
  tickets: number,
  tierId?: string
): Promise<CreatePaymentOrderResult> {
  const amountResult = await getOrderAmount(eventId, tickets, tierId);
  if (amountResult.kind !== "available") {
    return amountResult;
  }

  const keyId = process.env.RAZORPAY_KEY_ID?.trim();
  const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!keyId || !keySecret) {
    throw new Error("Razorpay is not configured");
  }

  const razorpay = new Razorpay({ key_id: keyId, key_secret: keySecret });
  try {
    const order = await razorpay.orders.create({
      amount: amountResult.amount,
      currency: "INR",
      receipt: randomUUID(),
      notes: { eventId, userId, tickets: String(tickets), tierId: tierId ?? "" }
    });
    return {
      kind: "created",
      order_id: order.id,
      amount: amountResult.amount,
      currency: "INR",
      key_id: keyId
    };
  } catch (error: unknown) {
    const details = extractRazorpayError(error);
    throw new RazorpayApiError(details.message, details.statusCode);
  }
}

export function isPaymentSignatureValid(
  orderId: string,
  paymentId: string,
  signature: string
): boolean {
  const secret = process.env.RAZORPAY_KEY_SECRET?.trim();
  if (!secret) {
    throw new Error("Razorpay is not configured");
  }

  const expected = createHmac("sha256", secret)
    .update(`${orderId}|${paymentId}`)
    .digest();
  const received = Buffer.from(signature, "hex");
  return (
    received.length === expected.length &&
    timingSafeEqual(received, expected)
  );
}
