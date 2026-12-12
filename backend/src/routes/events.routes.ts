import { Prisma } from "@prisma/client";
import { Router, type NextFunction, type Request, type Response } from "express";
import jwt, { type JwtPayload } from "jsonwebtoken";
import { prisma } from "../lib/prisma.js";

type Role = "ADMIN" | "USER";
type AuthContext = { userId: string; role: Role };
type EventFields = {
  eventCode?: string;
  name?: string;
  venueId?: string;
  category?: string;
  dateTime?: Date;
  ticketPrice?: number;
  seatsAvailable?: number;
};

const eventRouter = Router();
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const writableFields = new Set([
  "eventCode",
  "name",
  "venueId",
  "category",
  "dateTime",
  "ticketPrice",
  "seatsAvailable"
]);

function authenticate(request: Request, response: Response, next: NextFunction) {
  const authorization = request.get("authorization");
  const tokenMatch = authorization?.match(/^Bearer\s+(.+)$/i);
  if (!tokenMatch) {
    response.status(401).json({ message: "Authentication is required" });
    return;
  }

  const secret = process.env.JWT_SECRET;
  if (!secret || secret.length < 32) {
    response.status(500).json({ message: "Authentication service is not configured" });
    return;
  }

  let payload: string | JwtPayload;
  try {
    payload = jwt.verify(tokenMatch[1], secret, { algorithms: ["HS256"] });
  } catch {
    response.status(401).json({ message: "A valid authentication token is required" });
    return;
  }

  if (typeof payload === "string" || typeof payload.sub !== "string" || !payload.sub) {
    response.status(401).json({ message: "A valid authentication token is required" });
    return;
  }

  const role: Role | null =
    payload.role === "ADMIN" || payload.role === "USER" ? payload.role : null;
  if (!role) {
    response.status(401).json({ message: "A valid authentication token is required" });
    return;
  }

  response.locals.auth = { userId: payload.sub, role } satisfies AuthContext;
  next();
}

function requireAdmin(_request: Request, response: Response, next: NextFunction) {
  const auth = response.locals.auth as AuthContext | undefined;
  if (auth?.role !== "ADMIN") {
    response.status(403).json({ message: "Administrator access is required" });
    return;
  }
  next();
}

function parseEventFields(
  body: unknown,
  partial: boolean
): { fields?: EventFields; message?: string } {
  if (typeof body !== "object" || body === null || Array.isArray(body)) {
    return { message: "Event details must be provided as an object" };
  }

  const input = body as Record<string, unknown>;
  const keys = Object.keys(input);
  if (keys.some((key) => !writableFields.has(key))) {
    return { message: "Event details contain an unsupported field" };
  }
  if (partial && keys.length === 0) {
    return { message: "At least one event field must be provided" };
  }

  const fields: EventFields = {};
  const required = (key: string) => !partial && !(key in input);

  if (required("eventCode") || "eventCode" in input) {
    const value = input.eventCode;
    if (typeof value !== "string" || !value.trim() || value.trim().length > 50) {
      return { message: "A valid eventCode is required (maximum 50 characters)" };
    }
    fields.eventCode = value.trim();
  }

  if (required("name") || "name" in input) {
    const value = input.name;
    if (typeof value !== "string" || !value.trim() || value.trim().length > 255) {
      return { message: "A valid event name is required (maximum 255 characters)" };
    }
    fields.name = value.trim();
  }

  if (required("venueId") || "venueId" in input) {
    const value = input.venueId;
    if (typeof value !== "string" || !uuidPattern.test(value)) {
      return { message: "A valid venueId is required" };
    }
    fields.venueId = value;
  }

  if (required("category") || "category" in input) {
    const value = input.category;
    if (typeof value !== "string" || !value.trim() || value.trim().length > 100) {
      return { message: "A valid event category is required (maximum 100 characters)" };
    }
    fields.category = value.trim();
  }

  if (required("dateTime") || "dateTime" in input) {
    const value = input.dateTime;
    if (typeof value !== "string" || !value.endsWith("Z")) {
      return { message: "dateTime must be a valid UTC ISO date-time" };
    }
    const dateTime = new Date(value);
    if (Number.isNaN(dateTime.getTime())) {
      return { message: "dateTime must be a valid UTC ISO date-time" };
    }
    fields.dateTime = dateTime;
  }

  for (const key of ["ticketPrice", "seatsAvailable"] as const) {
    if (required(key) || key in input) {
      const value = input[key];
      if (
        typeof value !== "number" ||
        !Number.isInteger(value) ||
        value < 0 ||
        value > 2147483647
      ) {
        return { message: `${key} must be a non-negative integer` };
      }
      fields[key] = value;
    }
  }

  return { fields };
}

function isCompleteEventFields(fields: EventFields): fields is Required<EventFields> {
  return (
    fields.eventCode !== undefined &&
    fields.name !== undefined &&
    fields.venueId !== undefined &&
    fields.category !== undefined &&
    fields.dateTime !== undefined &&
    fields.ticketPrice !== undefined &&
    fields.seatsAvailable !== undefined
  );
}

function sendDatabaseError(error: unknown, response: Response, next: NextFunction) {
  if (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  ) {
    response.status(409).json({ message: "An event with this event code already exists" });
    return;
  }
  next(error);
}

function parseSearchFilters(
  query: Request["query"]
): { filters?: Prisma.EventWhereInput; message?: string } {
  const filters: Prisma.EventWhereInput = { isDeleted: false };
  const dateTimeFilter: Prisma.DateTimeFilter = {};
  const priceFilter: Prisma.IntFilter = {};
  let minPrice: number | undefined;
  let maxPrice: number | undefined;

  for (const field of ["name", "venue", "category"] as const) {
    const value = query[field];
    if (value === undefined) {
      continue;
    }
    if (typeof value !== "string" || !value.trim()) {
      return { message: `${field} must be a non-empty string` };
    }

    const searchTerm = { contains: value.trim(), mode: "insensitive" as const };
    if (field === "name") {
      filters.name = searchTerm;
    } else if (field === "category") {
      filters.category = searchTerm;
    } else {
      filters.venue = { is: { name: searchTerm } };
    }
  }

  for (const field of ["startDate", "endDate"] as const) {
    const value = query[field];
    if (value === undefined) {
      continue;
    }
    if (
      typeof value !== "string" ||
      !/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2}))?$/.test(
        value
      )
    ) {
      return { message: `${field} must be a valid ISO date` };
    }
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) {
      return { message: `${field} must be a valid ISO date` };
    }

    if (field === "startDate") {
      dateTimeFilter.gte = date;
    } else {
      dateTimeFilter.lte = date;
    }
  }

  if (dateTimeFilter.gte !== undefined || dateTimeFilter.lte !== undefined) {
    filters.dateTime = dateTimeFilter;
  }

  for (const field of ["minPrice", "maxPrice"] as const) {
    const value = query[field];
    if (value === undefined) {
      continue;
    }
    if (typeof value !== "string" || !/^\d+$/.test(value)) {
      return { message: `${field} must be a non-negative integer` };
    }
    const price = Number(value);
    if (!Number.isSafeInteger(price) || price > 2147483647) {
      return { message: `${field} must be a valid price` };
    }

    if (field === "minPrice") {
      minPrice = price;
      priceFilter.gte = price;
    } else {
      maxPrice = price;
      priceFilter.lte = price;
    }
  }

  if (priceFilter.gte !== undefined || priceFilter.lte !== undefined) {
    filters.ticketPrice = priceFilter;
  }

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    return { message: "minPrice must not exceed maxPrice" };
  }

  return { filters };
}

eventRouter.use(authenticate);

eventRouter.get("/search", async (request, response, next) => {
  const parsed = parseSearchFilters(request.query);
  if (!parsed.filters) {
    response.status(400).json({ message: parsed.message });
    return;
  }

  try {
    const events = await prisma.event.findMany({
      where: parsed.filters,
      orderBy: { dateTime: "asc" }
    });
    response.status(200).json(events);
  } catch (error) {
    next(error);
  }
});

eventRouter.get("/", async (_request, response, next) => {
  try {
    const events = await prisma.event.findMany({
      where: {
        dateTime: { gt: new Date() },
        isDeleted: false
      },
      orderBy: { dateTime: "asc" }
    });
    response.status(200).json(events);
  } catch (error) {
    next(error);
  }
});

eventRouter.post("/", requireAdmin, async (request, response, next) => {
  const parsed = parseEventFields(request.body, false);
  if (!parsed.fields || !isCompleteEventFields(parsed.fields)) {
    response.status(400).json({ message: parsed.message });
    return;
  }
  const fields = parsed.fields;

  try {
    const venue = await prisma.venue.findUnique({
      where: { id: fields.venueId }
    });
    if (!venue) {
      response.status(400).json({ message: "The specified venue does not exist" });
      return;
    }

    const auth = response.locals.auth as AuthContext;
    const event = await prisma.$transaction(async (transaction) => {
      const createdEvent = await transaction.event.create({
        data: fields
      });
      await transaction.seatLog.create({
        data: {
          eventId: createdEvent.id,
          actorId: auth.userId,
          action: "INITIAL_ALLOCATION",
          delta: createdEvent.seatsAvailable,
          seatsBefore: 0,
          seatsAfter: createdEvent.seatsAvailable
        }
      });
      return createdEvent;
    });
    response.status(201).json(event);
  } catch (error) {
    sendDatabaseError(error, response, next);
  }
});

eventRouter.put("/:id", requireAdmin, async (request, response, next) => {
  if (!uuidPattern.test(request.params.id)) {
    response.status(404).json({ message: "Event not found" });
    return;
  }

  const parsed = parseEventFields(request.body, true);
  if (!parsed.fields) {
    response.status(400).json({ message: parsed.message });
    return;
  }

  try {
    const existing = await prisma.event.findUnique({
      where: { id: request.params.id }
    });
    if (!existing || existing.isDeleted) {
      response.status(404).json({ message: "Event not found" });
      return;
    }

    if (parsed.fields.venueId) {
      const venue = await prisma.venue.findUnique({
        where: { id: parsed.fields.venueId }
      });
      if (!venue) {
        response.status(400).json({ message: "The specified venue does not exist" });
        return;
      }
    }

    const event = await prisma.event.update({
      where: { id: request.params.id },
      data: parsed.fields
    });
    response.status(200).json(event);
  } catch (error) {
    sendDatabaseError(error, response, next);
  }
});

eventRouter.delete("/:id", requireAdmin, async (request, response, next) => {
  if (!uuidPattern.test(request.params.id)) {
    response.status(404).json({ message: "Event not found" });
    return;
  }

  try {
    const result = await prisma.event.updateMany({
      where: { id: request.params.id, isDeleted: false },
      data: { isDeleted: true }
    });
    if (result.count === 0) {
      response.status(404).json({ message: "Event not found" });
      return;
    }
    response.status(200).json({ message: "Event deleted successfully" });
  } catch (error) {
    next(error);
  }
});

export { eventRouter };
