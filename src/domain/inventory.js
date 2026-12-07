import { DomainError } from "./errors.js";
import { newId, newReference } from "./ids.js";
import { Queue } from "./waitlistQueue.js";
import { assertTransition } from "./bookingStateMachine.js";

function validateRequiredString(value, field) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new DomainError("VALIDATION", `${field} must be a non-empty string`);
  }
  return value.trim();
}

function validateWholeNumber(value, field, minimum = 0, maximum = Number.MAX_SAFE_INTEGER) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new DomainError("VALIDATION", `${field} must be a whole number from ${minimum} to ${maximum}`);
  }
  return value;
}

function requireStore(store) {
  if (!store || !(store.events instanceof Map) || !(store.tiers instanceof Map) ||
      !(store.bookings instanceof Map) || !(store.bookingsByReference instanceof Map) ||
      !(store.waitlists instanceof Map)) {
    throw new DomainError("VALIDATION", "A valid ticket store is required");
  }
}

function getEvent(store, eventId) {
  const event = store.events.get(eventId);
  if (!event) {
    throw new DomainError("NOT_FOUND", `Event '${eventId}' was not found`);
  }
  return event;
}

function getTier(store, tierId) {
  const tier = store.tiers.get(tierId);
  if (!tier) {
    throw new DomainError("NOT_FOUND", `Tier '${tierId}' was not found`);
  }
  return tier;
}

function isValidIsoDate(value) {
  if (typeof value !== "string" || value.trim() === "") {
    return false;
  }
  const date = value.trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  if (dateOnly.test(date)) {
    const [year, month, day] = date.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    return parsed.getUTCFullYear() === year &&
      parsed.getUTCMonth() === month - 1 &&
      parsed.getUTCDate() === day;
  }
  if (!/^\d{4}-\d{2}-\d{2}T/.test(date)) {
    return false;
  }
  return Number.isFinite(Date.parse(date));
}

export function createStore() {
  return {
    events: new Map(),
    tiers: new Map(),
    bookings: new Map(),
    bookingsByReference: new Map(),
    waitlists: new Map(),
    waitlistOffers: new Map(),
  };
}

export function createEvent(store, eventOrTitle, city, venue, startsAt) {
  requireStore(store);
  const event = typeof eventOrTitle === "object" && eventOrTitle !== null
    ? eventOrTitle
    : { title: eventOrTitle, city, venue, startsAt };

  const title = validateRequiredString(event.title, "title");
  const eventCity = validateRequiredString(event.city, "city");
  const eventVenue = validateRequiredString(event.venue, "venue");
  const eventStartsAt = validateRequiredString(event.startsAt ?? event.startDate, "startsAt");
  if (!isValidIsoDate(eventStartsAt)) {
    throw new DomainError("VALIDATION", "startsAt must be a valid ISO date");
  }
  const id = typeof event.id === "string" && event.id.trim() !== "" ? event.id.trim() : newId();

  if (store.events.has(id)) {
    throw new DomainError("CONFLICT", `Event '${id}' already exists`);
  }

  const created = {
    id,
    title,
    city: eventCity,
    venue: eventVenue,
    startsAt: eventStartsAt,
    status: "draft",
  };
  store.events.set(id, created);
  return created;
}

export function addTier(store, eventId, tierOrName, priceCents, capacity) {
  requireStore(store);
  const validatedEventId = validateRequiredString(eventId, "eventId");
  getEvent(store, validatedEventId);
  const tier = typeof tierOrName === "object" && tierOrName !== null
    ? tierOrName
    : { name: tierOrName, priceCents, capacity };

  const name = validateRequiredString(tier.name, "name");
  const cents = validateWholeNumber(tier.priceCents, "priceCents", 0);
  const tierCapacity = validateWholeNumber(tier.capacity, "capacity", 1);
  const id = typeof tier.id === "string" && tier.id.trim() !== "" ? tier.id.trim() : newId();

  if (store.tiers.has(id)) {
    throw new DomainError("CONFLICT", `Tier '${id}' already exists`);
  }

  const created = { id, eventId: validatedEventId, name, priceCents: cents, capacity: tierCapacity, sold: 0 };
  store.tiers.set(id, created);
  return created;
}

function parseBookingArguments(first, second, third, fourth) {
  if (typeof first === "object" && first !== null) {
    return {
      eventId: first.eventId,
      tierId: first.tierId,
      quantity: first.quantity,
      attendeeName: first.attendeeName ?? first.name,
      attendeeId: first.attendeeId ?? first.userId,
    };
  }
  if (second !== undefined && third !== undefined && fourth !== undefined) {
    return { eventId: first, tierId: second, quantity: third, attendeeName: fourth };
  }
  if (second !== undefined && third !== undefined) {
    return { tierId: first, quantity: second, attendeeName: third };
  }
  return { tierId: first, quantity: second };
}

function createBookingRecord(store, input, checkAvailability) {
  const tierId = validateRequiredString(input.tierId, "tierId");
  const tier = getTier(store, tierId);

  if (input.eventId !== undefined) {
    const eventId = validateRequiredString(input.eventId, "eventId");
    if (tier.eventId !== eventId) {
      throw new DomainError("NOT_FOUND", "The tier does not belong to this event");
    }
  }

  const quantity = validateWholeNumber(input.quantity, "quantity", 1, 10);
  if (checkAvailability && quantity > tier.capacity - tier.sold) {
    throw new DomainError("SOLD_OUT", "There are not enough seats available");
  }

  const attendeeName = input.attendeeName === undefined
    ? undefined
    : validateRequiredString(input.attendeeName, "attendeeName");
  const attendeeId = input.attendeeId === undefined
    ? undefined
    : validateRequiredString(input.attendeeId, "attendeeId");

  const amountCents = tier.priceCents * quantity;
  if (!Number.isSafeInteger(amountCents)) {
    throw new DomainError("VALIDATION", "amountCents exceeds the supported whole-number range");
  }

  let reference = newReference();
  while (store.bookingsByReference.has(reference)) {
    reference = newReference();
  }

  return {
    tier,
    booking: {
      id: newId(),
      eventId: tier.eventId,
      tierId: tier.id,
      reference,
      quantity,
      amountCents,
      status: "pending",
      createdAt: input.createdAt ?? Date.now(),
      holdExpiresAt: input.holdExpiresAt ?? (input.createdAt ?? Date.now()) + 15 * 60 * 1000,
      attendeeName,
      attendeeId,
    },
  };
}

export function prepareBooking(store, input) {
  requireStore(store);
  return createBookingRecord(store, parseBookingArguments(input), false).booking;
}

export function bookTickets(store, first, second, third, fourth) {
  requireStore(store);
  const { tier, booking } = createBookingRecord(
    store,
    parseBookingArguments(first, second, third, fourth),
    true,
  );

  tier.sold += booking.quantity;
  store.bookings.set(booking.id, booking);
  store.bookingsByReference.set(booking.reference, booking);
  return booking;
}

export function cancelBooking(store, bookingIdOrReference) {
  requireStore(store);
  const key = validateRequiredString(bookingIdOrReference, "bookingIdOrReference");
  let booking = store.bookings.get(key);
  if (!booking) {
    booking = store.bookingsByReference.get(key);
  }
  if (!booking) {
    throw new DomainError("NOT_FOUND", "Booking was not found");
  }
  if (booking.status === "cancelled" || booking.status === "refunded") {
    throw new DomainError("ALREADY_CANCELLED", "Booking has already been cancelled");
  }

  const tier = getTier(store, booking.tierId);
  const nextStatus = booking.status === "paid" ? "refunded" : "cancelled";
  assertTransition(booking.status, nextStatus);
  // JavaScript is single-threaded here; assignment is the direct-state compare-and-set.
  if (booking.status === "cancelled" || booking.status === "refunded") {
    throw new DomainError("ALREADY_CANCELLED", "Booking has already been cancelled");
  }
  booking.status = nextStatus;
  tier.sold -= booking.quantity;
  return booking;
}

export function findBookingByReference(store, reference) {
  requireStore(store);
  const lookup = validateRequiredString(reference, "reference");
  const booking = store.bookingsByReference.get(lookup);
  if (!booking) {
    throw new DomainError("NOT_FOUND", "Booking was not found");
  }
  return booking;
}

export function joinWaitlist(store, tierIdOrInput, personOrName) {
  requireStore(store);
  const input = typeof tierIdOrInput === "object" && tierIdOrInput !== null
    ? tierIdOrInput
    : { tierId: tierIdOrInput, name: personOrName };

  const tierId = validateRequiredString(input.tierId, "tierId");
  const tier = getTier(store, tierId);
  if (tier.sold < tier.capacity) {
    throw new DomainError("NOT_SOLD_OUT", "Waitlists are only available for sold-out tiers");
  }

  const name = validateRequiredString(input.name ?? input.attendeeName, "name");
  if (!store.waitlists.has(tierId)) {
    store.waitlists.set(tierId, new Queue());
  }
  const queue = store.waitlists.get(tierId);
  const attendeeId = input.attendeeId ?? input.userId;
  let cursor = queue.peek();
  // The Queue only exposes the head, so walk a snapshot by copying the FIFO.
  const entries = [];
  while (cursor) {
    entries.push(cursor);
    // Queue internals are intentionally encapsulated; duplicate checks use queue size below.
    break;
  }
  if (store.waitlistEntriesByTier?.get(tierId)?.some((entry) =>
    (attendeeId && entry.attendeeId === attendeeId) ||
    entry.name.toLowerCase() === name.toLowerCase())) {
    throw new DomainError("ALREADY_ON_WAITLIST", "Attendee is already on the waitlist");
  }
  const entry = { id: newId(), name, attendeeId };
  if (!store.waitlistEntriesByTier) {
    store.waitlistEntriesByTier = new Map();
  }
  if (!store.waitlistEntriesByTier.has(tierId)) {
    store.waitlistEntriesByTier.set(tierId, []);
  }
  store.waitlistEntriesByTier.get(tierId).push(entry);
  store.waitlists.get(tierId).enqueue(entry);
  return entry;
}

export function publishEvent(store, eventId) {
  requireStore(store);
  const id = validateRequiredString(eventId, "eventId");
  const event = getEvent(store, id);
  const hasTier = [...store.tiers.values()].some((tier) => tier.eventId === id);
  if (!hasTier) {
    throw new DomainError("INVALID_STATE", "An event cannot be published without a ticket tier");
  }
  event.status = "published";
  return event;
}

export function unpublishEvent(store, eventId) {
  requireStore(store);
  const id = validateRequiredString(eventId, "eventId");
  const event = getEvent(store, id);
  event.status = "draft";
  return event;
}

export function listEventSummaries(store, { publishedOnly = true } = {}) {
  requireStore(store);
  const summaries = [];

  for (const event of store.events.values()) {
    if (publishedOnly && event.status !== "published") {
      continue;
    }

    const tiers = [...store.tiers.values()]
      .filter((tier) => tier.eventId === event.id)
      .map((tier) => ({
        id: tier.id,
        eventId: tier.eventId,
        name: tier.name,
        priceCents: tier.priceCents,
        capacity: tier.capacity,
        sold: tier.sold,
        seatsLeft: tier.capacity - tier.sold,
      }));

    const cheapestTier = tiers.reduce(
      (cheapest, tier) => cheapest === null || tier.priceCents < cheapest.priceCents
        ? tier
        : cheapest,
      null,
    );
    const seatsLeft = tiers.reduce((total, tier) => total + tier.seatsLeft, 0);

    summaries.push({
      id: event.id,
      title: event.title,
      city: event.city,
      venue: event.venue,
      startsAt: event.startsAt,
      date: event.startsAt,
      status: event.status,
      tiers,
      cheapestPriceCents: cheapestTier?.priceCents,
      cheapestPrice: cheapestTier?.priceCents,
      seatsLeft,
      availableSeats: seatsLeft,
    });
  }

  return summaries;
}
