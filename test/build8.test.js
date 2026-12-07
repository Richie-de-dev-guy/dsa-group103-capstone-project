import test from "node:test";
import assert from "node:assert/strict";
import { createClock } from "../src/lib/clock.js";
import { calculateRefund } from "../src/domain/refundPolicy.js";
import { DomainError } from "../src/domain/errors.js";
import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  joinWaitlist,
} from "../src/domain/inventory.js";
import { releaseSeats, expireWaitlistOffers } from "../src/services/seatService.js";
import { acceptOffer, joinWaitlist as joinWaitlistService } from "../src/services/waitlistService.js";
import { runMaintenance } from "../src/jobs/maintenance.js";

const DAY = 24 * 60 * 60 * 1000;

test("refund policy covers exact and adjacent boundaries", () => {
  const start = Date.parse("2027-01-20T18:00:00Z");
  assert.equal(calculateRefund({ amountCents: 10001, startsAt: start, now: start - 7 * DAY }), 10001);
  assert.equal(calculateRefund({ amountCents: 10001, startsAt: start, now: start - 7 * DAY + 1 }), 5000);
  assert.equal(calculateRefund({ amountCents: 10001, startsAt: start, now: start - 6 * DAY - 23 * 60 * 60 * 1000 }), 5000);
  assert.equal(calculateRefund({ amountCents: 10001, startsAt: start, now: start - 2 * DAY }), 5000);
  assert.equal(calculateRefund({ amountCents: 10001, startsAt: start, now: start - 2 * DAY + 1 }), 0);
  assert.equal(calculateRefund({ amountCents: 10001, startsAt: start, now: start - DAY - 23 * 60 * 60 * 1000 }), 0);
});

test("refund policy rejects a started event", () => {
  assert.throws(
    () => calculateRefund({
      amountCents: 1000,
      startsAt: "2027-01-20T18:00:00Z",
      now: "2027-01-20T18:00:00Z",
    }),
    (error) => error instanceof DomainError && error.code === "EVENT_STARTED",
  );
});

test("waitlist is offered in FIFO order and its seat is held", () => {
  const now = 100000;
  const store = createStore();
  const event = createEvent(store, "Show", "Lagos", "Hall", "2027-01-20T18:00:00Z");
  const tier = addTier(store, event.id, "General", 1000, 1);
  bookTickets(store, tier.id, 1, "Ada");
  joinWaitlist(store, tier.id, "A");
  joinWaitlist(store, tier.id, "B");
  joinWaitlist(store, tier.id, "C");

  const offer = releaseSeats(store, tier.id, 1, { now, offerTimeMs: 1000 });
  assert.equal(offer.name, "A");
  assert.equal(tier.sold, 1);

  const expired = expireWaitlistOffers(store, { now: 1001000, offerTimeMs: 1000 });
  assert.equal(expired[0].expired.name, "A");
  assert.equal(expired[0].next.name, "B");

  assert.throws(
    () => acceptOffer(store, offer.id, "A", { now: 1001000 }),
    (error) => error.code === "OFFER_EXPIRED",
  );
});

test("waitlist join rejects available tiers and repeats", () => {
  const store = createStore();
  const event = createEvent(store, "Show", "Lagos", "Hall", "2027-01-20T18:00:00Z");
  const tier = addTier(store, event.id, "General", 1000, 2);

  assert.throws(
    () => joinWaitlist(store, tier.id, "Ada"),
    (error) => error.code === "NOT_SOLD_OUT",
  );
  bookTickets(store, tier.id, 2, "Ada");
  joinWaitlistService(store, { tierId: tier.id, attendeeId: "a", name: "Ada" });
  assert.throws(
    () => joinWaitlistService(store, { tierId: tier.id, attendeeId: "a", name: "Ada" }),
    (error) => error.code === "ALREADY_ON_WAITLIST",
  );
});

test("maintenance cancels expired unpaid holds once and releases seats", async () => {
  const clock = createClock(100000);
  const store = createStore();
  const event = createEvent(store, "Show", "Lagos", "Hall", "2027-01-20T18:00:00Z");
  const tier = addTier(store, event.id, "General", 1000, 2);
  const booking = bookTickets(store, tier.id, 2, "Ada");
  booking.createdAt = 0;
  booking.holdExpiresAt = 50000;

  clock.now = () => 100000;
  const cancelled = await runMaintenance(store, { clock, holdTimeMs: 15000 });
  assert.equal(cancelled.length, 1);
  assert.equal(booking.status, "cancelled");
  assert.equal(tier.sold, 0);
  assert.equal((await runMaintenance(store, { clock, holdTimeMs: 15000 })).length, 0);
});
