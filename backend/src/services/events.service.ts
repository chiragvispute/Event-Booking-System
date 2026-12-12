import {
  addSeatsToEvent,
  createEventWithTiers,
  type CreateEventInput,
  type AddSeatsResult
} from "../repositories/events.repository.js";

export function createEvent(
  input: CreateEventInput,
  actorId: string
) {
  return createEventWithTiers(input, actorId);
}

export type AddEventSeatsResult =
  | AddSeatsResult
  | { kind: "invalid-seats" };

export function addEventSeats(
  eventId: string,
  actorId: string,
  seats: unknown,
  tierId?: string
): Promise<AddEventSeatsResult> {
  if (
    typeof seats !== "number" ||
    !Number.isInteger(seats) ||
    seats <= 0 ||
    seats > 2147483647
  ) {
    return Promise.resolve({ kind: "invalid-seats" });
  }

  return addSeatsToEvent(eventId, actorId, seats, tierId);
}
