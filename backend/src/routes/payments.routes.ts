import { Router, type NextFunction, type Request, type Response } from "express";
import {
  authenticate,
  type AuthContext
} from "../middleware/auth.middleware.js";
import {
  createPaymentOrder,
  isPaymentSignatureValid,
  RazorpayApiError
} from "../services/payments.service.js";

const paymentRouter = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

paymentRouter.post(
  "/create-order",
  authenticate,
  async (request: Request, response: Response, next: NextFunction) => {
    const { eventId, tickets, tierId } = request.body ?? {};
    if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
      response.status(400).json({ message: "eventId must be a valid UUID" });
      return;
    }
    if (
      typeof tickets !== "number" ||
      !Number.isInteger(tickets) ||
      tickets <= 0 ||
      tickets > 2147483647
    ) {
      response.status(400).json({ message: "tickets must be a positive integer" });
      return;
    }
    if (
      tierId !== undefined &&
      (typeof tierId !== "string" || !uuidPattern.test(tierId))
    ) {
      response.status(400).json({ message: "tierId must be a valid UUID" });
      return;
    }

    try {
      const auth = response.locals.auth as AuthContext;
      const outcome = await createPaymentOrder(
        eventId,
        auth.userId,
        tickets,
        tierId
      );
      if (outcome.kind === "not-found") {
        response.status(404).json({ message: "Event not found" });
        return;
      }
      if (outcome.kind === "past") {
        response.status(400).json({ message: "The event has already started" });
        return;
      }
      if (outcome.kind === "insufficient") {
        response.status(400).json({ message: "There are not enough seats available" });
        return;
      }
      if (outcome.kind === "invalid-tier") {
        response.status(400).json({ message: "The selected ticket tier is invalid" });
        return;
      }
      if (outcome.kind === "tier-required") {
        response.status(400).json({ message: "Select a ticket tier to continue" });
        return;
      }
      if (outcome.kind === "invalid-amount") {
        response.status(400).json({ message: "The order amount must be at least 100 paise" });
        return;
      }

      response.status(200).json({
        order_id: outcome.order_id,
        amount: outcome.amount,
        currency: outcome.currency,
        key_id: outcome.key_id
      });
    } catch (error) {
      if (error instanceof RazorpayApiError) {
        response.status(500).json({ message: error.message });
        return;
      }
      if (error instanceof Error && error.message === "Razorpay is not configured") {
        response.status(500).json({ message: "Payment service is not configured" });
        return;
      }
      next(error);
    }
  }
);

paymentRouter.post(
  "/verify-payment",
  authenticate,
  (request: Request, response: Response, next: NextFunction) => {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } =
      request.body ?? {};
    if (
      typeof razorpay_order_id !== "string" ||
      !razorpay_order_id ||
      typeof razorpay_payment_id !== "string" ||
      !razorpay_payment_id ||
      typeof razorpay_signature !== "string" ||
      !/^[0-9a-f]{64}$/i.test(razorpay_signature)
    ) {
      response.status(400).json({ message: "Payment details are incomplete" });
      return;
    }

    try {
      if (
        !isPaymentSignatureValid(
          razorpay_order_id,
          razorpay_payment_id,
          razorpay_signature
        )
      ) {
        response.status(400).json({
          verified: false,
          message: "Payment signature verification failed"
        });
        return;
      }

      response.status(200).json({ verified: true });
    } catch (error) {
      if (error instanceof Error && error.message === "Razorpay is not configured") {
        response.status(500).json({ message: "Payment service is not configured" });
        return;
      }
      next(error);
    }
  }
);

export { paymentRouter };
