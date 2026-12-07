import { pathToFileURL } from "node:url";
import path from "node:path";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";

const seedEventId = "seed-event-build-5";
const seedTierId = "seed-tier-build-5";
const seedOrganizerId = "seed-organizer-build-5";

export async function seedDatabase(options = {}) {
  const repository = createSQLiteRepository({ filename: options.databasePath });
  try {
    const existing = await repository.getEvent(seedEventId);
    if (existing) {
      return { seeded: false, event: existing };
    }

    const event = await repository.createEvent({
      id: seedEventId,
      title: "Build 5 Sample Event",
      city: "Lagos",
      venue: "Capstone Hall",
      startsAt: "2027-01-20T18:00:00Z",
      status: "published",
      organizerId: seedOrganizerId,
    });
    const tier = await repository.createTier({
      id: seedTierId,
      eventId: seedEventId,
      name: "General Admission",
      priceCents: 2500,
      capacity: 100,
      sold: 0,
    });
    return { seeded: true, event, tier };
  } finally {
    repository.close();
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  const result = await seedDatabase();
  console.log(result.seeded ? "Seed data created." : "Seed data already exists.");
}
