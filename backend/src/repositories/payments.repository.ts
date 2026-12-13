import { prisma } from "../lib/prisma.js";

const maxInteger = 2147483647;

export type OrderAmountResult =
  | { kind: "available"; amount: number }
  | { kind: "not-found" }
  | { kind: "past" }
  | { kind: "insufficient" }
  | { kind: "invalid-tier" }
  | { kind: "tier-required" }
  | { kind: "invalid-amount" };

export async function getOrderAmount(
  eventId: string,
  tickets: number,
  tierId?: string
): Promise<OrderAmountResult> {
  const event = await prisma.event.findUnique({
    where: { id: eventId },
    include: { tiers: { orderBy: { createdAt: "asc" } } }
  });

  if (!event || event.isDeleted) {
    return { kind: "not-found" };
  }
  if (event.dateTime.getTime() <= Date.now()) {
    return { kind: "past" };
  }

  const tier = tierId
    ? event.tiers.find((candidate) => candidate.id === tierId)
    : event.tiers.find(
        (candidate) => candidate.name.toLocaleLowerCase() === "general"
      ) ?? (event.tiers.length === 1 ? event.tiers[0] : undefined);

  if (tierId && !tier) {
    return { kind: "invalid-tier" };
  }
  if (!tierId && event.tiers.length > 1 && !tier) {
    return { kind: "tier-required" };
  }
  if (
    tickets > event.seatsAvailable ||
    (tier !== undefined && tickets > tier.seatsAvailable)
  ) {
    return { kind: "insufficient" };
  }

  const amount = (tier?.price ?? event.ticketPrice) * tickets;
  if (
    !Number.isSafeInteger(amount) ||
    amount < 100 ||
    amount > maxInteger
  ) {
    return { kind: "invalid-amount" };
  }

  return { kind: "available", amount };
}
