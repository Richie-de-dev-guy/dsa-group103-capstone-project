import { pathToFileURL } from "node:url";
import path from "node:path";
import { newId } from "../src/domain/ids.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createEventService } from "../src/services/eventService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";

export async function runOversellDemo(options = {}) {
  const repository = createSQLiteRepository({ filename: options.databasePath });
  try {
    const organizerId = `oversell-organizer-${newId()}`;
    const attendeeId = (index) => `oversell-attendee-${index}-${newId()}`;
    const eventService = createEventService(repository);
    const bookingService = createBookingService(repository, createMockPaymentGateway());

    const event = await eventService.create({
      title: "Oversell Demonstration",
      city: "Lagos",
      venue: "One Seat Hall",
      startsAt: "2027-01-20T18:00:00Z",
    }, organizerId);
    const tier = await eventService.addTier(event.id, {
      name: "Last Seat",
      priceCents: 2500,
      capacity: 1,
    }, organizerId);
    await eventService.publish(event.id, organizerId);

    const attempts = await Promise.allSettled(
      Array.from({ length: 50 }, (_, index) =>
        bookingService.book({
          tierId: tier.id,
          quantity: 1,
          attendeeName: `Attendee ${index + 1}`,
        }, attendeeId(index + 1))),
    );
    const successfulBookings = attempts.filter((attempt) => attempt.status === "fulfilled").length;
    const savedTier = await repository.getTier(tier.id);
    const result = { successfulBookings, seatsSold: savedTier.sold };
    console.log(`Bookings succeeded: ${successfulBookings}`);
    console.log(`Seats sold: ${savedTier.sold}`);
    return result;
  } finally {
    repository.close();
  }
}

const entryPath = process.argv[1] ? path.resolve(process.argv[1]) : "";
if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  await runOversellDemo();
}
