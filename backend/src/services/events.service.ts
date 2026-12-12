import {
  addSeatsToEvent,
  type AddSeatsResult
} from "../repositories/events.repository.js";

export type AddEventSeatsResult =
  | AddSeatsResult
  | { kind: "invalid-seats" };

export function addEventSeats(
  eventId: string,
  actorId: string,
  seats: unknown
): Promise<AddEventSeatsResult> {
  if (
    typeof seats !== "number" ||
    !Number.isInteger(seats) ||
    seats <= 0 ||
    seats > 2147483647
  ) {
    return Promise.resolve({ kind: "invalid-seats" });
  }

  return addSeatsToEvent(eventId, actorId, seats);
}
