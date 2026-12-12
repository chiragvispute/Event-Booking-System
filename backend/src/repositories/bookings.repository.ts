import type { Booking } from "@prisma/client";
import { prisma } from "../lib/prisma.js";

export type BookingResult =
  | { kind: "booked"; booking: Booking }
  | { kind: "not-found" }
  | { kind: "past" }
  | { kind: "insufficient" };

export class BookingTotalPriceError extends Error {}

const maxInteger = 2147483647;

export async function reserveSeatsAndCreateBooking(
  eventId: string,
  userId: string,
  tickets: number
): Promise<BookingResult> {
  return prisma.$transaction(async (transaction) => {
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
    const totalPrice = event.ticket_price * tickets;
    if (!Number.isSafeInteger(totalPrice) || totalPrice > maxInteger) {
      throw new BookingTotalPriceError();
    }

    const seatsAfter = event.seats_available;
    const booking = await transaction.booking.create({
      data: { userId, eventId, tickets, totalPrice }
    });
    await transaction.seatLog.create({
      data: {
        eventId,
        bookingId: booking.id,
        actorId: userId,
        action: "BOOKED",
        delta: -tickets,
        seatsBefore: seatsAfter + tickets,
        seatsAfter
      }
    });

    return { kind: "booked", booking };
  });
}

export function findBookingsForUser(userId: string) {
  return prisma.booking.findMany({
    where: { userId },
    include: {
      event: {
        include: { venue: true }
      }
    },
    orderBy: { bookedAt: "desc" }
  });
}
