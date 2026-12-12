import "dotenv/config";
import bcrypt from "bcryptjs";
import { PrismaClient, Role } from "@prisma/client";

const prisma = new PrismaClient();
const passwordHashRounds = 12;
const dayInMilliseconds = 24 * 60 * 60 * 1000;

const events = [
  {
    eventCode: "SP-MUM-CONCERT-01",
    name: "Mumbai Indie Nights",
    category: "Concert",
    daysFromNow: 21,
    ticketPrice: 249_900,
    seatsAvailable: 1_800,
    venue: {
      id: "11111111-1111-4111-8111-111111111101",
      name: "Jio World Garden",
      city: "Mumbai",
      address: "Bandra Kurla Complex, Mumbai, Maharashtra",
      capacity: 2_000
    },
    tiers: [
      { name: "General", price: 249_900, seatsAvailable: 1_200 },
      { name: "Premium", price: 499_900, seatsAvailable: 500 },
      { name: "VIP", price: 899_900, seatsAvailable: 100 }
    ]
  },
  {
    eventCode: "SP-BLR-SPORTS-01",
    name: "Bengaluru City FC vs Chennai United",
    category: "Sports",
    daysFromNow: 30,
    ticketPrice: 75_000,
    seatsAvailable: 24_000,
    venue: {
      id: "11111111-1111-4111-8111-111111111102",
      name: "Sree Kanteerava Stadium",
      city: "Bengaluru",
      address: "Vittal Mallya Road, Bengaluru, Karnataka",
      capacity: 25_000
    },
    tiers: [
      { name: "East Stand", price: 75_000, seatsAvailable: 16_000 },
      { name: "West Stand", price: 125_000, seatsAvailable: 7_000 },
      { name: "Hospitality", price: 450_000, seatsAvailable: 1_000 }
    ]
  },
  {
    eventCode: "SP-DEL-THEATRE-01",
    name: "The Last Monsoon",
    category: "Theatre",
    daysFromNow: 40,
    ticketPrice: 120_000,
    seatsAvailable: 780,
    venue: {
      id: "11111111-1111-4111-8111-111111111103",
      name: "Kamani Auditorium",
      city: "New Delhi",
      address: "1 Copernicus Marg, New Delhi, Delhi",
      capacity: 800
    },
    tiers: [
      { name: "Balcony", price: 120_000, seatsAvailable: 500 },
      { name: "Orchestra", price: 220_000, seatsAvailable: 240 },
      { name: "Front Row", price: 350_000, seatsAvailable: 40 }
    ]
  },
  {
    eventCode: "SP-HYD-CONF-01",
    name: "India Product & Design Summit",
    category: "Conference",
    daysFromNow: 50,
    ticketPrice: 3_500_000,
    seatsAvailable: 1_450,
    venue: {
      id: "11111111-1111-4111-8111-111111111104",
      name: "HITEX Exhibition Centre",
      city: "Hyderabad",
      address: "Izzat Nagar, Madhapur, Hyderabad, Telangana",
      capacity: 1_500
    },
    tiers: [
      { name: "Delegate", price: 3_500_000, seatsAvailable: 1_000 },
      { name: "Workshop Pass", price: 5_000_000, seatsAvailable: 350 },
      { name: "VIP Delegate", price: 8_500_000, seatsAvailable: 100 }
    ]
  },
  {
    eventCode: "SP-PUN-CONCERT-02",
    name: "Sahyadri Sessions",
    category: "Concert",
    daysFromNow: 60,
    ticketPrice: 199_900,
    seatsAvailable: 12,
    venue: {
      id: "11111111-1111-4111-8111-111111111105",
      name: "Mahalakshmi Lawns",
      city: "Pune",
      address: "Mundhwa, Pune, Maharashtra",
      capacity: 2_500
    },
    tiers: [
      { name: "General", price: 199_900, seatsAvailable: 8 },
      { name: "VIP", price: 599_900, seatsAvailable: 4 }
    ]
  },
  {
    eventCode: "SP-CHE-SPORTS-02",
    name: "Chennai Open Tennis Finals",
    category: "Sports",
    daysFromNow: 70,
    ticketPrice: 100_000,
    seatsAvailable: 4_800,
    venue: {
      id: "11111111-1111-4111-8111-111111111106",
      name: "SDAT Tennis Stadium",
      city: "Chennai",
      address: "Nungambakkam, Chennai, Tamil Nadu",
      capacity: 5_000
    },
    tiers: [
      { name: "Court Side", price: 100_000, seatsAvailable: 3_000 },
      { name: "Premium", price: 250_000, seatsAvailable: 1_500 },
      { name: "Champions Lounge", price: 750_000, seatsAvailable: 300 }
    ]
  }
] as const;

async function main() {
  const [adminPasswordHash, userPasswordHash] = await Promise.all([
    bcrypt.hash("Admin@123", passwordHashRounds),
    bcrypt.hash("User@123", passwordHashRounds)
  ]);

  await prisma.$transaction(async (transaction) => {
    const admin = await transaction.user.upsert({
      where: { email: "admin@stagepass.com" },
      update: { passwordHash: adminPasswordHash, role: Role.ADMIN },
      create: {
        email: "admin@stagepass.com",
        passwordHash: adminPasswordHash,
        role: Role.ADMIN
      }
    });

    await transaction.user.upsert({
      where: { email: "user@stagepass.com" },
      update: { passwordHash: userPasswordHash, role: Role.USER },
      create: {
        email: "user@stagepass.com",
        passwordHash: userPasswordHash,
        role: Role.USER
      }
    });

    for (const eventSeed of events) {
      const venue = await transaction.venue.upsert({
        where: { id: eventSeed.venue.id },
        update: {
          name: eventSeed.venue.name,
          city: eventSeed.venue.city,
          address: eventSeed.venue.address,
          capacity: eventSeed.venue.capacity
        },
        create: eventSeed.venue
      });

      const event = await transaction.event.upsert({
        where: { eventCode: eventSeed.eventCode },
        update: {
          venueId: venue.id,
          name: eventSeed.name,
          category: eventSeed.category,
          dateTime: new Date(Date.now() + eventSeed.daysFromNow * dayInMilliseconds),
          ticketPrice: eventSeed.ticketPrice,
          isDeleted: false
        },
        create: {
          venueId: venue.id,
          eventCode: eventSeed.eventCode,
          name: eventSeed.name,
          category: eventSeed.category,
          dateTime: new Date(Date.now() + eventSeed.daysFromNow * dayInMilliseconds),
          ticketPrice: eventSeed.ticketPrice,
          seatsAvailable: eventSeed.seatsAvailable
        }
      });

      for (const tierSeed of eventSeed.tiers) {
        await transaction.ticketTier.upsert({
          where: {
            uq_ticket_tiers_event_name: {
              eventId: event.id,
              name: tierSeed.name
            }
          },
          update: { price: tierSeed.price },
          create: {
            eventId: event.id,
            name: tierSeed.name,
            price: tierSeed.price,
            seatsAvailable: tierSeed.seatsAvailable
          }
        });
      }

      const initialAllocation = await transaction.seatLog.findFirst({
        where: { eventId: event.id, action: "INITIAL_ALLOCATION", tierId: null }
      });
      if (!initialAllocation) {
        await transaction.seatLog.create({
          data: {
            eventId: event.id,
            actorId: admin.id,
            action: "INITIAL_ALLOCATION",
            delta: event.seatsAvailable,
            seatsBefore: 0,
            seatsAfter: event.seatsAvailable,
            reason: "Initial seed allocation"
          }
        });
      }
    }
  });

  console.log("Seed completed: 2 users and 6 events are ready.");
}

main()
  .catch((error: unknown) => {
    console.error("Prisma seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
