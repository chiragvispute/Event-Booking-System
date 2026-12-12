import jwt from "jsonwebtoken";
import request from "supertest";
import { afterAll, beforeEach, describe, expect, it } from "vitest";
import { app } from "../src/app.js";
import { prisma } from "../src/lib/prisma.js";

const jwtSecret =
  process.env.JWT_SECRET ??
  "test-only-jwt-secret-with-at-least-32-characters";

let userToken: string;
let eventIds: Record<string, string>;
let eventDates: Record<string, Date>;

const createToken = (userId: string) =>
  jwt.sign({ role: "USER" }, jwtSecret, {
    algorithm: "HS256",
    expiresIn: "1h",
    subject: userId
  });

const expectEventIds = (body: Array<{ id: string }>, expectedIds: string[]) => {
  expect(body.map((event) => event.id).sort()).toEqual(expectedIds.sort());
};

const search = (query: Record<string, string>) =>
  request(app)
    .get("/api/events/search")
    .set("Authorization", `Bearer ${userToken}`)
    .query(query);

afterAll(async () => {
  await prisma.$disconnect();
});

beforeEach(async () => {
  await prisma.seatLog.deleteMany();
  await prisma.booking.deleteMany();
  await prisma.event.deleteMany();
  await prisma.venue.deleteMany();
  await prisma.user.deleteMany();

  const user = await prisma.user.create({
    data: {
      email: "event-search@example.com",
      passwordHash: "test-password-hash",
      role: "USER"
    }
  });
  userToken = createToken(user.id);

  const venueNames = [
    "Mumbai Arena",
    "Mumbai Hall",
    "Delhi Grounds",
    "Pune Stage",
    "Hyderabad Arena"
  ];
  const venues = await Promise.all(
    venueNames.map((name) =>
      prisma.venue.create({
        data: {
          name,
          city: name.split(" ")[0],
          address: "123 Test Street",
          capacity: 1000
        }
      })
    )
  );
  const venueIds: Record<string, string> = {};
  for (const venue of venues) {
    venueIds[venue.name] = venue.id;
  }

  eventIds = {};
  eventDates = {};
  const firstEventTime = Date.now() + 24 * 60 * 60 * 1000;
  const fixtures: Array<{
    key: string;
    eventCode: string;
    name: string;
    venue: string;
    category: string;
    ticketPrice: number;
    dayOffset: number;
    isDeleted?: boolean;
  }> = [
    {
      key: "coldplayMumbai",
      eventCode: "SEARCH-001",
      name: "Coldplay Live",
      venue: "Mumbai Arena",
      category: "Concert",
      ticketPrice: 4500,
      dayOffset: 1
    },
    {
      key: "jazzMumbai",
      eventCode: "SEARCH-002",
      name: "Jazz Night",
      venue: "Mumbai Hall",
      category: "Jazz",
      ticketPrice: 2000,
      dayOffset: 2
    },
    {
      key: "rockDelhi",
      eventCode: "SEARCH-003",
      name: "Rock Festival",
      venue: "Delhi Grounds",
      category: "Concert",
      ticketPrice: 5000,
      dayOffset: 3
    },
    {
      key: "theatrePune",
      eventCode: "SEARCH-004",
      name: "Theatre Play",
      venue: "Pune Stage",
      category: "Theatre",
      ticketPrice: 3000,
      dayOffset: 4
    },
    {
      key: "coldplayHyderabad",
      eventCode: "SEARCH-005",
      name: "Coldplay Tribute",
      venue: "Hyderabad Arena",
      category: "Music",
      ticketPrice: 1500,
      dayOffset: 5
    },
    {
      key: "deletedColdplay",
      eventCode: "SEARCH-006",
      name: "Coldplay Deleted Show",
      venue: "Mumbai Arena",
      category: "Concert",
      ticketPrice: 1000,
      dayOffset: 6,
      isDeleted: true
    }
  ];

  for (const fixture of fixtures) {
    const dateTime = new Date(
      firstEventTime + fixture.dayOffset * 24 * 60 * 60 * 1000
    );
    const event = await prisma.event.create({
      data: {
        eventCode: fixture.eventCode,
        name: fixture.name,
        venueId: venueIds[fixture.venue],
        category: fixture.category,
        dateTime,
        ticketPrice: fixture.ticketPrice,
        seatsAvailable: 100,
        isDeleted: fixture.isDeleted ?? false
      }
    });
    eventIds[fixture.key] = event.id;
    eventDates[fixture.key] = dateTime;
  }
});

describe("GET /api/events/search", () => {
  it("requires authentication", async () => {
    const response = await request(app).get("/api/events/search");

    expect(response.status).toBe(401);
  });

  it("matches event names with a case-insensitive partial search", async () => {
    const response = await search({ name: "coldplay" });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.coldplayMumbai,
      eventIds.coldplayHyderabad
    ]);
    expect(response.body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: eventIds.coldplayMumbai,
          venue: { name: "Mumbai Arena" }
        })
      ])
    );
  });

  it("matches venue names with a case-insensitive partial search", async () => {
    const response = await search({ venue: "mUmBaI" });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.coldplayMumbai,
      eventIds.jazzMumbai
    ]);
  });

  it("matches categories case-insensitively using a partial search", async () => {
    const response = await search({ category: "concert" });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.coldplayMumbai,
      eventIds.rockDelhi
    ]);
  });

  it("filters by startDate", async () => {
    const response = await search({
      startDate: new Date(eventDates.rockDelhi.getTime() - 1).toISOString()
    });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.rockDelhi,
      eventIds.theatrePune,
      eventIds.coldplayHyderabad
    ]);
  });

  it("filters by endDate", async () => {
    const response = await search({
      endDate: new Date(eventDates.rockDelhi.getTime() + 1).toISOString()
    });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.coldplayMumbai,
      eventIds.jazzMumbai,
      eventIds.rockDelhi
    ]);
  });

  it("filters by a date range", async () => {
    const response = await search({
      startDate: new Date(eventDates.jazzMumbai.getTime() - 1).toISOString(),
      endDate: new Date(eventDates.theatrePune.getTime() + 1).toISOString()
    });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.jazzMumbai,
      eventIds.rockDelhi,
      eventIds.theatrePune
    ]);
  });

  it("filters by minPrice", async () => {
    const response = await search({ minPrice: "3001" });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.coldplayMumbai,
      eventIds.rockDelhi
    ]);
  });

  it("filters by maxPrice", async () => {
    const response = await search({ maxPrice: "2999" });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.jazzMumbai,
      eventIds.coldplayHyderabad
    ]);
  });

  it("filters by a price range", async () => {
    const response = await search({ minPrice: "2500", maxPrice: "4800" });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [
      eventIds.coldplayMumbai,
      eventIds.theatrePune
    ]);
  });

  it("applies all supplied filters together", async () => {
    const response = await search({
      category: "concert",
      maxPrice: "5000",
      venue: "Mumbai"
    });

    expect(response.status).toBe(200);
    expectEventIds(response.body, [eventIds.coldplayMumbai]);
  });

  it("excludes soft-deleted events", async () => {
    const response = await search({ name: "Coldplay" });

    expect(response.status).toBe(200);
    expect(response.body.map((event: { id: string }) => event.id)).not.toContain(
      eventIds.deletedColdplay
    );
  });

  it("returns 200 with an empty array when no events match", async () => {
    const response = await search({ name: "No Such Event" });

    expect(response.status).toBe(200);
    expect(response.body).toEqual([]);
  });

  it.each([
    ["a non-numeric minimum price", { minPrice: "not-a-number" }],
    ["an invalid start date", { startDate: "not-a-date" }],
    [
      "a minimum price greater than the maximum",
      { minPrice: "5001", maxPrice: "5000" }
    ]
  ])("rejects %s with 400 Bad Request", async (_case, query) => {
    const response = await search(query);

    expect(response.status).toBe(400);
  });
});
