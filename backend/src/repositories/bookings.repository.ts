import type { Booking } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export type BookingResult =
  | { kind: "booked"; booking: Booking }
  | { kind: "not-found" }
  | { kind: "past" }
  | { kind: "insufficient" }
  | { kind: "invalid-tier" }
  | { kind: "tier-required" };

export type CancellationResult =
  | { kind: "cancelled" }
  | { kind: "not-found" }
  | { kind: "past" }
  | { kind: "already-cancelled" };

export class BookingTotalPriceError extends Error {}

class TierCapacityError extends Error {}

const maxInteger = 2147483647;

export async function reserveSeatsAndCreateBooking(
  eventId: string,
  userId: string,
  tickets: number,
  tierId?: string
): Promise<BookingResult> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const eventExists = await transaction.event.findUnique({
        where: { id: eventId },
        select: { id: true }
      });
      if (!eventExists) {
        return { kind: "not-found" };
      }

      const tiers = await transaction.ticketTier.findMany({
        where: { eventId },
        orderBy: { createdAt: "asc" }
      });
      const tier = tierId
        ? tiers.find((candidate) => candidate.id === tierId)
        : tiers.find((candidate) => candidate.name.toLocaleLowerCase() === "general") ??
          (tiers.length === 1 ? tiers[0] : undefined);

      if (tierId && !tier) {
        return { kind: "invalid-tier" };
      }
      if (!tierId && tiers.length > 1 && !tier) {
        return { kind: "tier-required" };
      }

      const events = await transaction.$queryRaw<
        Array<{ ticket_price: number; seats_available: number }>
      >`
        UPDATE events
        SET seats_available = seats_available - ${tickets},
            updated_at = CURRENT_TIMESTAMP
        WHERE id = ${eventId}::uuid
          AND seats_available >= ${tickets}
          AND date_time > CURRENT_TIMESTAMP
          AND is_deleted = false
        RETURNING ticket_price, seats_available
      `;

      if (events.length === 0) {
        const event = await transaction.event.findUnique({
          where: { id: eventId },
          select: { dateTime: true, isDeleted: true }
        });
        if (!event || event.isDeleted) {
          return { kind: "not-found" };
        }
        if (event.dateTime.getTime() <= Date.now()) {
          return { kind: "past" };
        }
        return { kind: "insufficient" };
      }

      const event = events[0];
      if (tier) {
        const tierUpdate = await transaction.ticketTier.updateMany({
          where: {
            id: tier.id,
            eventId,
            seatsAvailable: { gte: tickets }
          },
          data: { seatsAvailable: { decrement: tickets } }
        });
        if (tierUpdate.count !== 1) {
          throw new TierCapacityError();
        }
      }

      const ticketPrice = tier?.price ?? event.ticket_price;
      const totalPrice = ticketPrice * tickets;
      if (!Number.isSafeInteger(totalPrice) || totalPrice > maxInteger) {
        throw new BookingTotalPriceError();
      }

      const seatsAfter = event.seats_available;
      const booking = await transaction.booking.create({
        data: {
          userId,
          eventId,
          tierId: tier?.id,
          tickets,
          totalPrice
        }
      });
      await transaction.seatLog.create({
        data: {
          eventId,
          bookingId: booking.id,
          tierId: tier?.id,
          actorId: userId,
          action: "BOOKED",
          delta: -tickets,
          seatsBefore: seatsAfter + tickets,
          seatsAfter
        }
      });

      return { kind: "booked", booking };
    });
  } catch (error) {
    if (error instanceof TierCapacityError) {
      return { kind: "insufficient" };
    }
    throw error;
  }
}

export async function cancelBookingForUser(
  bookingId: string,
  userId: string
): Promise<CancellationResult> {
  return prisma.$transaction(async (transaction) => {
    const bookings = await transaction.$queryRaw<
      Array<{ event_id: string; tier_id: string | null; tickets: number }>
    >`
      UPDATE bookings AS booking
      SET status = 'CANCELLED'::booking_status,
          cancelled_at = CURRENT_TIMESTAMP,
          updated_at = CURRENT_TIMESTAMP
      FROM events AS event_record
      WHERE booking.id = ${bookingId}::uuid
        AND booking.user_id = ${userId}::uuid
        AND booking.status = 'CONFIRMED'::booking_status
        AND event_record.id = booking.event_id
        AND event_record.date_time > CURRENT_TIMESTAMP
      RETURNING booking.event_id, booking.tier_id, booking.tickets
    `;

    if (bookings.length === 0) {
      const existingBookings = await transaction.$queryRaw<
        Array<{ status: string; eventStarted: boolean }>
      >`
        SELECT booking.status::text AS status,
               event_record.date_time <= CURRENT_TIMESTAMP AS "eventStarted"
        FROM bookings AS booking
        JOIN events AS event_record ON event_record.id = booking.event_id
        WHERE booking.id = ${bookingId}::uuid
          AND booking.user_id = ${userId}::uuid
      `;

      const existingBooking = existingBookings[0];
      if (!existingBooking) {
        return { kind: "not-found" };
      }
      if (existingBooking.status === "CANCELLED") {
        return { kind: "already-cancelled" };
      }
      if (existingBooking.eventStarted) {
        return { kind: "past" };
      }
      return { kind: "not-found" };
    }

    const {
      event_id: eventId,
      tier_id: tierId,
      tickets
    } = bookings[0];
    const event = await transaction.event.update({
      where: { id: eventId },
      data: { seatsAvailable: { increment: tickets } },
      select: { seatsAvailable: true }
    });
    if (tierId) {
      const tier = await transaction.ticketTier.updateMany({
        where: { id: tierId },
        data: { seatsAvailable: { increment: tickets } }
      });
      if (tier.count !== 1) {
        throw new Error(`Ticket tier ${tierId} could not be restored`);
      }
    }

    await transaction.seatLog.create({
      data: {
        eventId,
        bookingId,
        tierId,
        actorId: userId,
        action: "CANCELLATION_REFUND",
        delta: tickets,
        seatsBefore: event.seatsAvailable - tickets,
        seatsAfter: event.seatsAvailable,
        reason: "CANCELLED"
      }
    });

    return { kind: "cancelled" };
  });
}

export function findBookingsForUser(userId: string) {
  return prisma.booking.findMany({
    where: { userId },
    include: {
      tier: true,
      event: {
        include: { venue: true }
      }
    },
    orderBy: { bookedAt: "desc" }
  });
}
