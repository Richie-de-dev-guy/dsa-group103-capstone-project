import test from "node:test";
import assert from "node:assert/strict";
import { DomainError } from "../src/domain/errors.js";
import { Queue } from "../src/domain/waitlistQueue.js";
import {
  createStore,
  createEvent,
  addTier,
  bookTickets,
  cancelBooking,
  findBookingByReference,
  joinWaitlist,
} from "../src/domain/inventory.js";

test("queue preserves first-in-first-out order", () => {
  const queue = new Queue();
  queue.enqueue("first");
  queue.enqueue("second");
  assert.equal(queue.size, 2);
  assert.equal(queue.peek(), "first");
  assert.equal(queue.dequeue(), "first");
  assert.equal(queue.dequeue(), "second");
  assert.equal(queue.size, 0);
});

test("sold-out booking fails without changing tier inventory", () => {
  const store = createStore();
  const event = createEvent(store, "Show", "London", "Arena", "2027-01-01");
  const tier = addTier(store, event.id, "Standard", 1000, 2);

  bookTickets(store, tier.id, 2, "Ada");
  assert.throws(
    () => bookTickets(store, tier.id, 1, "Bayo"),
    (error) => error instanceof DomainError && error.code === "SOLD_OUT",
  );
  assert.equal(tier.sold, 2);
});

test("cancellation releases seats and cannot repeat", () => {
  const store = createStore();
  const event = createEvent(store, "Show", "London", "Arena", "2027-01-01");
  const tier = addTier(store, event.id, "Standard", 1000, 3);
  const booking = bookTickets(store, tier.id, 2, "Ada");

  cancelBooking(store, booking.reference);
  assert.equal(tier.sold, 0);
  assert.equal(findBookingByReference(store, booking.reference).status, "cancelled");
  assert.throws(
    () => cancelBooking(store, booking.reference),
    (error) => error instanceof DomainError && error.code === "ALREADY_CANCELLED",
  );
});

test("waitlist preserves join order", () => {
  const store = createStore();
  const event = createEvent(store, "Show", "London", "Arena", "2027-01-01");
  const tier = addTier(store, event.id, "Standard", 1000, 1);
  bookTickets(store, tier.id, 1, "Ada");

  joinWaitlist(store, tier.id, "Dola");
  joinWaitlist(store, tier.id, "Emeka");
  assert.equal(store.waitlists.get(tier.id).peek().name, "Dola");
});
