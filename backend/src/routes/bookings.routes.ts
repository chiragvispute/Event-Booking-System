import { Router, type NextFunction, type Request, type Response } from "express";
import {
  authenticate,
  type AuthContext
} from "../middleware/auth.middleware.js";
import {
  bookTickets,
  cancelBookingForUser,
  getBookingsForUser
} from "../services/bookings.service.js";

const bookingRouter = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

bookingRouter.post(
  "/bookings/:id/cancel",
  authenticate,
  async (request: Request, response: Response, next: NextFunction) => {
    const bookingId = request.params.id;
    if (typeof bookingId !== "string" || !uuidPattern.test(bookingId)) {
      response.status(404).json({ message: "Booking not found" });
      return;
    }

    try {
      const auth = response.locals.auth as AuthContext;
      const outcome = await cancelBookingForUser(bookingId, auth.userId);
      if (outcome.kind === "not-found") {
        response.status(404).json({ message: "Booking not found" });
        return;
      }
      if (outcome.kind === "past") {
        response.status(400).json({ message: "The event has already started" });
        return;
      }
      if (outcome.kind === "already-cancelled") {
        response.status(400).json({ message: "The booking is already cancelled" });
        return;
      }

      response.status(200).json({ message: "Booking cancelled" });
    } catch (error) {
      next(error);
    }
  }
);

bookingRouter.post(
  "/events/:id/book",
  authenticate,
  async (request: Request, response: Response, next: NextFunction) => {
    const eventId = request.params.id;
    if (typeof eventId !== "string" || !uuidPattern.test(eventId)) {
      response.status(404).json({ message: "Event not found" });
      return;
    }

    try {
      const auth = response.locals.auth as AuthContext;
      const tierId = request.body?.tierId;
      if (
        tierId !== undefined &&
        (typeof tierId !== "string" || !uuidPattern.test(tierId))
      ) {
        response.status(400).json({ message: "tierId must be a valid UUID" });
        return;
      }

      const outcome = await bookTickets(
        eventId,
        auth.userId,
        request.body?.tickets,
        tierId
      );
      if (outcome.kind === "invalid-tickets") {
        response.status(400).json({ message: "tickets must be a positive integer" });
        return;
      }
      if (outcome.kind === "total-too-large") {
        response.status(400).json({ message: "The booking total is too large" });
        return;
      }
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

      response.status(201).json(outcome.booking);
    } catch (error) {
      next(error);
    }
  }
);

bookingRouter.get(
  "/bookings/me",
  authenticate,
  async (_request: Request, response: Response, next: NextFunction) => {
    try {
      const auth = response.locals.auth as AuthContext;
      const bookings = await getBookingsForUser(auth.userId);
      response.status(200).json(bookings);
    } catch (error) {
      next(error);
    }
  }
);

export { bookingRouter };
