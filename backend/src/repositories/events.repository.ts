import { prisma } from "../lib/prisma.js";

export type AddSeatsResult =
  | { kind: "added"; seatsAvailable: number }
  | { kind: "not-found" }
  | { kind: "overflow" };

export async function addSeatsToEvent(
  eventId: string,
  actorId: string,
  seats: number
): Promise<AddSeatsResult> {
  return prisma.$transaction(async (transaction) => {
    const events = await transaction.$queryRaw<
      Array<{ seats_available: number }>
    >`
      UPDATE events
      SET seats_available = seats_available + ${seats},
          updated_at = CURRENT_TIMESTAMP
      WHERE id = ${eventId}::uuid
        AND is_deleted = false
        AND seats_available <= ${2147483647 - seats}
      RETURNING seats_available
    `;

    if (events.length === 0) {
      const event = await transaction.event.findFirst({
        where: { id: eventId, isDeleted: false },
        select: { id: true }
      });
      return event ? { kind: "overflow" } : { kind: "not-found" };
    }

    const seatsAfter = events[0].seats_available;
    await transaction.seatLog.create({
      data: {
        eventId,
        actorId,
        action: "ADMIN_ADDED",
        delta: seats,
        seatsBefore: seatsAfter - seats,
        seatsAfter
      }
    });

    return { kind: "added", seatsAvailable: seatsAfter };
  });
}
