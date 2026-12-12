import { prisma } from "../lib/prisma.js";

export interface TicketTierInput {
  name: string;
  price: number;
  seatsAvailable: number;
}

export interface CreateEventInput {
  eventCode: string;
  name: string;
  venueId: string;
  category: string;
  dateTime: Date;
  ticketPrice: number;
  seatsAvailable: number;
  tiers?: TicketTierInput[];
}

export async function createEventWithTiers(
  input: CreateEventInput,
  actorId: string
) {
  const { tiers = [], ...eventFields } = input;

  return prisma.$transaction(async (transaction) => {
    const event = await transaction.event.create({
      data: eventFields
    });

    if (tiers.length > 0) {
      await transaction.ticketTier.createMany({
        data: tiers.map((tier) => ({ ...tier, eventId: event.id }))
      });
    } else {
      await transaction.ticketTier.create({
        data: {
          eventId: event.id,
          name: "General",
          price: event.ticketPrice,
          seatsAvailable: event.seatsAvailable
        }
      });
    }

    await transaction.seatLog.create({
      data: {
        eventId: event.id,
        actorId,
        action: "INITIAL_ALLOCATION",
        delta: event.seatsAvailable,
        seatsBefore: 0,
        seatsAfter: event.seatsAvailable
      }
    });

    return transaction.event.findUniqueOrThrow({
      where: { id: event.id },
      include: { tiers: { orderBy: { name: "asc" } } }
    });
  });
}

export type AddSeatsResult =
  | { kind: "added"; seatsAvailable: number }
  | { kind: "not-found" }
  | { kind: "overflow" }
  | { kind: "invalid-tier" }
  | { kind: "tier-required" };

class TierCapacityOverflow extends Error {}

export async function addSeatsToEvent(
  eventId: string,
  actorId: string,
  seats: number,
  tierId?: string
): Promise<AddSeatsResult> {
  try {
    return await prisma.$transaction(async (transaction) => {
      const event = await transaction.event.findFirst({
        where: { id: eventId, isDeleted: false },
        select: { id: true }
      });
      if (!event) {
        return { kind: "not-found" };
      }

      const tiers = await transaction.ticketTier.findMany({
        where: { eventId },
        orderBy: { name: "asc" }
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
        const activeEvent = await transaction.event.findFirst({
          where: { id: eventId, isDeleted: false },
          select: { id: true }
        });
        return activeEvent ? { kind: "overflow" } : { kind: "not-found" };
      }

      if (tier) {
        const tierUpdate = await transaction.ticketTier.updateMany({
          where: {
            id: tier.id,
            eventId,
            seatsAvailable: { lte: 2147483647 - seats }
          },
          data: { seatsAvailable: { increment: seats } }
        });
        if (tierUpdate.count !== 1) {
          throw new TierCapacityOverflow();
        }
      }

      const seatsAfter = events[0].seats_available;
      await transaction.seatLog.create({
        data: {
          eventId,
          tierId: tier?.id,
          actorId,
          action: "ADMIN_ADDED",
          delta: seats,
          seatsBefore: seatsAfter - seats,
          seatsAfter
        }
      });

      return { kind: "added", seatsAvailable: seatsAfter };
    });
  } catch (error) {
    if (error instanceof TierCapacityOverflow) {
      return { kind: "overflow" };
    }
    throw error;
  }
}
