import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createEventService } from "../src/services/eventService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";

test("50 simultaneous SQLite bookings reserve a one-seat tier exactly once", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ticketing-oversell-"));
  const repository = createSQLiteRepository({
    filename: path.join(directory, "ticketing.db"),
  });

  try {
    const organizerId = "oversell-test-organizer";
    const eventService = createEventService(repository);
    const bookingService = createBookingService(repository, createMockPaymentGateway());
    const event = await eventService.create({
      title: "Last Seat Test",
      city: "Lagos",
      venue: "Test Hall",
      startsAt: "2027-01-20T18:00:00Z",
    }, organizerId);
    const tier = await eventService.addTier(event.id, {
      name: "One Seat",
      priceCents: 2500,
      capacity: 1,
    }, organizerId);
    await eventService.publish(event.id, organizerId);

    const outcomes = await Promise.allSettled(
      Array.from({ length: 50 }, (_, index) =>
        bookingService.book({
          tierId: tier.id,
          quantity: 1,
          attendeeName: `Attendee ${index + 1}`,
        }, `oversell-test-attendee-${index + 1}`)),
    );
    const successfulBookings = outcomes.filter((outcome) => outcome.status === "fulfilled");
    const rejectedBookings = outcomes.filter((outcome) => outcome.status === "rejected");
    const soldOutBookings = rejectedBookings.filter(
      (outcome) => outcome.reason.code === "SOLD_OUT",
    );

    assert.equal(successfulBookings.length, 1);
    assert.equal(soldOutBookings.length, 49);
    assert.equal(rejectedBookings.length, 49);
    assert.equal((await repository.getTier(tier.id)).sold, 1);
    assert.equal((await repository.listBookings()).length, 1);
  } finally {
    repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});
