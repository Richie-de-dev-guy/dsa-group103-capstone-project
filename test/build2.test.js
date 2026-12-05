import test from "node:test";
import assert from "node:assert/strict";
import { DomainError } from "../src/domain/errors.js";
import { mergeSort } from "../src/domain/sorting.js";
import {
  createStore,
  createEvent,
  addTier,
  publishEvent,
  unpublishEvent,
  listEventSummaries,
  bookTickets,
} from "../src/domain/inventory.js";
import {
  filterEvents,
  sortEvents,
  searchEvents,
} from "../src/domain/eventSearch.js";

function assertCode(code, action) {
  assert.throws(action, (error) => error instanceof DomainError && error.code === code);
}

function makeEvent(store, title, city = "Lagos", startsAt = "2026-12-05T17:00:00Z") {
  return createEvent(store, title, city, `${title} Venue`, startsAt);
}

test("S02 creates an event as a draft with a new id", () => {
  const store = createStore();
  const event = makeEvent(store, "Lagos Tech Meetup");
  assert.equal(event.status, "draft");
  assert.ok(event.id);
  assert.deepEqual(listEventSummaries(store), []);
});

test("S02 rejects missing fields and a bad date with VALIDATION", () => {
  const store = createStore();
  assertCode("VALIDATION", () => createEvent(store, "", "Lagos", "Venue", "2026-12-05"));
  assertCode("VALIDATION", () => createEvent(store, "Meetup", "", "Venue", "2026-12-05"));
  assertCode("VALIDATION", () => createEvent(store, "Meetup", "Lagos", "Venue", "2026-02-30"));
});

test("S03 adds a tier with 0 sold and full capacity", () => {
  const store = createStore();
  const event = makeEvent(store, "Meetup");
  const tier = addTier(store, event.id, "General", 500000, 100);
  assert.equal(tier.priceCents, 500000);
  assert.equal(tier.capacity, 100);
  assert.equal(tier.sold, 0);
  assert.equal(tier.capacity - tier.sold, 100);
});

test("S03 rejects invalid price or capacity with VALIDATION", () => {
  const store = createStore();
  const event = makeEvent(store, "Meetup");
  assertCode("VALIDATION", () => addTier(store, event.id, "Bad", 10.5, 100));
  assertCode("VALIDATION", () => addTier(store, event.id, "Bad", 1000, 0));
});

test("S03 rejects an unknown event with NOT_FOUND", () => {
  const store = createStore();
  assertCode("NOT_FOUND", () => addTier(store, "missing", "General", 1000, 10));
});

test("S04 publishes an event only when it has a tier", () => {
  const store = createStore();
  const event = makeEvent(store, "Meetup");
  assertCode("INVALID_STATE", () => publishEvent(store, event.id));
  addTier(store, event.id, "General", 1000, 10);
  const published = publishEvent(store, event.id);
  assert.equal(published.status, "published");
  assert.equal(listEventSummaries(store).length, 1);
});

test("S04 unpublishes a published event and hides it", () => {
  const store = createStore();
  const event = makeEvent(store, "Meetup");
  addTier(store, event.id, "General", 1000, 10);
  publishEvent(store, event.id);
  unpublishEvent(store, event.id);
  assert.deepEqual(listEventSummaries(store), []);
  assert.equal(listEventSummaries(store, { publishedOnly: false }).length, 1);
});

test("S05 text search matches title or venue ignoring case", () => {
  const lagos = { id: "1", title: "Lagos Tech Meetup", venue: "Main Hall", city: "Lagos" };
  const abuja = { id: "2", title: "Abuja Jazz Night", venue: "Arena", city: "Abuja" };
  assert.deepEqual(filterEvents([lagos, abuja], { q: "JAZZ" }), [abuja]);
  assert.deepEqual(filterEvents([lagos, abuja], { q: "main" }), [lagos]);
});

test("S05 city filtering ignores capital letters", () => {
  const lagos = { id: "1", title: "A", venue: "V", city: "Lagos" };
  const abuja = { id: "2", title: "B", venue: "V", city: "Abuja" };
  assert.deepEqual(filterEvents([lagos, abuja], { city: "lagos" }), [lagos]);
});

test("S05 maximum price filters by cheapest tier and sorts cheapest first", () => {
  const expensive = { id: "1", title: "Expensive", venue: "V", city: "Lagos", tiers: [{ priceCents: 5000 }] };
  const cheap = { id: "2", title: "Cheap", venue: "V", city: "Lagos", tiers: [{ priceCents: 3000 }] };
  const noTier = { id: "3", title: "No tier", venue: "V", city: "Lagos", tiers: [] };
  const result = searchEvents([expensive, noTier, cheap], { maxPriceCents: 5000 }, "price");
  assert.deepEqual(result.map((event) => event.title), ["Cheap", "Expensive"]);
});

test("S05 sorts same-day events by title and merge sort stays stable", () => {
  const beta = { id: "2", title: "Beta", venue: "V", city: "Lagos", date: "2026-12-05T10:00:00Z" };
  const alpha = { id: "1", title: "Alpha", venue: "V", city: "Lagos", date: "2026-12-05T10:00:00Z" };
  const earlier = { id: "3", title: "Earlier", venue: "V", city: "Lagos", date: "2026-12-05T09:00:00Z" };
  assert.deepEqual(
    sortEvents([beta, alpha, earlier], "date").map((event) => event.title),
    ["Earlier", "Alpha", "Beta"],
  );

  const first = { id: "1", title: "Same", rank: 1 };
  const second = { id: "2", title: "Same", rank: 2 };
  assert.deepEqual(mergeSort([first, second], () => 0), [first, second]);
});

test("S05 a date-only to includes 5 PM on that day", () => {
  const event = { id: "1", title: "Show", venue: "V", city: "Lagos", startsAt: "2026-12-05T17:00:00Z" };
  assert.deepEqual(filterEvents([event], { to: "2026-12-05" }), [event]);
});

test("S05 rejects bad dates, bad prices, and unknown sort options", () => {
  assertCode("VALIDATION", () => filterEvents([], { from: "2026-02-30" }));
  assertCode("VALIDATION", () => filterEvents([], { maxPriceCents: 12.5 }));
  assertCode("VALIDATION", () => sortEvents([], "unknown"));
});

test("S05 sorting and filtering return new arrays and do not mutate inputs", () => {
  const original = [
    { id: "2", title: "B", venue: "V", city: "Lagos", startsAt: "2026-12-06" },
    { id: "1", title: "A", venue: "V", city: "Lagos", startsAt: "2026-12-05" },
  ];
  const snapshot = structuredClone(original);
  const filtered = filterEvents(original, { city: "lagos" });
  const sorted = sortEvents(original, "date");
  assert.notEqual(filtered, original);
  assert.notEqual(sorted, original);
  assert.deepEqual(original, snapshot);
  assert.deepEqual(sortEvents([], "date"), []);
  assert.deepEqual(filterEvents([], {}), []);
});

test("S05 availability sort puts the most seats left first", () => {
  const fuller = { id: "1", title: "Fuller", venue: "V", city: "Lagos", seatsLeft: 20 };
  const fewer = { id: "2", title: "Fewer", venue: "V", city: "Lagos", seatsLeft: 5 };
  assert.deepEqual(sortEvents([fewer, fuller], "availability"), [fuller, fewer]);
  assert.deepEqual(filterEvents([fuller, fewer], { onlyAvailable: true }), [fuller, fewer]);
});

test("S06 booking 2 creates a pending whole-cents booking and leaves 1 seat", () => {
  const store = createStore();
  const event = makeEvent(store, "Published Show");
  const tier = addTier(store, event.id, "General", 1500, 3);
  publishEvent(store, event.id);
  const booking = bookTickets(store, tier.id, 2, "Ada");
  assert.equal(booking.status, "pending");
  assert.equal(booking.quantity, 2);
  assert.equal(booking.amountCents, 3000);
  assert.equal(tier.capacity - tier.sold, 1);
});

test("S06 sold-out booking returns SOLD_OUT and changes nothing", () => {
  const store = createStore();
  const event = makeEvent(store, "Show");
  const tier = addTier(store, event.id, "General", 1500, 1);
  bookTickets(store, tier.id, 1, "Ada");
  const snapshotSold = tier.sold;
  assertCode("SOLD_OUT", () => bookTickets(store, tier.id, 1, "Bayo"));
  assert.equal(tier.sold, snapshotSold);
});

test("S06 rejects quantity 0, negative, fractional, and above 10", () => {
  const store = createStore();
  const event = makeEvent(store, "Show");
  const tier = addTier(store, event.id, "General", 1500, 20);
  for (const quantity of [0, -1, 1.5, 11]) {
    assertCode("VALIDATION", () => bookTickets(store, tier.id, quantity, "Ada"));
  }
});
