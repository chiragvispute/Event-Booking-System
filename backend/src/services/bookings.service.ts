import {
  BookingTotalPriceError,
  cancelBookingForUser as cancelBookingForUserRepository,
  findBookingsForUser,
  reserveSeatsAndCreateBooking,
  type BookingResult
} from "../repositories/bookings.repository.js";

export type BookTicketsResult =
  | BookingResult
  | { kind: "invalid-tickets" }
  | { kind: "total-too-large" };

export async function bookTickets(
  eventId: string,
  userId: string,
  tickets: unknown,
  tierId?: string
): Promise<BookTicketsResult> {
  if (
    typeof tickets !== "number" ||
    !Number.isInteger(tickets) ||
    tickets <= 0 ||
    tickets > 2147483647
  ) {
    return { kind: "invalid-tickets" };
  }

  try {
    return await reserveSeatsAndCreateBooking(
      eventId,
      userId,
      tickets,
      tierId
    );
  } catch (error) {
    if (error instanceof BookingTotalPriceError) {
      return { kind: "total-too-large" };
    }
    throw error;
  }
}

export function getBookingsForUser(userId: string) {
  return findBookingsForUser(userId);
}

export function cancelBookingForUser(bookingId: string, userId: string) {
  return cancelBookingForUserRepository(bookingId, userId);
}
