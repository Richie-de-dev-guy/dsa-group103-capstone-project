import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";

test("SQLite repository preserves records across connections and enforces tier inventory bounds", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ticketing-sqlite-"));
  const databasePath = path.join(directory, "ticketing.db");
  let repository;

  try {
    repository = createSQLiteRepository({ filename: databasePath });
    const event = await repository.createEvent({
      id: "event-1",
      title: "Persistent Event",
      city: "Lagos",
      venue: "Hall",
      startsAt: "2027-01-20T18:00:00Z",
      status: "published",
      organizerId: "organizer-1",
    });
    const tier = await repository.createTier({
      id: "tier-1",
      eventId: event.id,
      name: "General",
      priceCents: 2500,
      capacity: 1,
      sold: 1,
    });
    const booking = await repository.createBooking({
      id: "booking-1",
      eventId: event.id,
      tierId: tier.id,
      reference: "TICKET01",
      quantity: 1,
      amountCents: 2500,
      status: "pending",
      attendeeName: "Ada",
      attendeeId: "attendee-1",
    });

    await assert.rejects(
      repository.updateTier({ ...tier, sold: 2 }),
      /CHECK constraint failed/,
    );
    repository.close();
    repository = createSQLiteRepository({ filename: databasePath });

    assert.deepEqual(await repository.getEvent(event.id), event);
    assert.deepEqual(await repository.getTier(tier.id), tier);
    assert.deepEqual(await repository.getBookingByReference(booking.reference), booking);
  } finally {
    repository?.close();
    await rm(directory, { recursive: true, force: true });
  }
});
