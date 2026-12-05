import { performance } from "node:perf_hooks";

const BOOKING_COUNT = 100_000;
const LOOKUP_COUNT = 500;

const bookings = [];
const bookingsByReference = new Map();
for (let index = 0; index < BOOKING_COUNT; index += 1) {
  const booking = { reference: `BOOK${index.toString().padStart(6, "0")}`, index };
  bookings.push(booking);
  bookingsByReference.set(booking.reference, booking);
}

const references = [];
for (let index = 0; index < LOOKUP_COUNT; index += 1) {
  references.push(`BOOK${Math.floor((index * 197) % BOOKING_COUNT).toString().padStart(6, "0")}`);
}

const arrayStart = performance.now();
let arrayMatches = 0;
for (const reference of references) {
  if (bookings.find((booking) => booking.reference === reference)) {
    arrayMatches += 1;
  }
}
const arrayTime = performance.now() - arrayStart;

const mapStart = performance.now();
let mapMatches = 0;
for (const reference of references) {
  if (bookingsByReference.get(reference)) {
    mapMatches += 1;
  }
}
const mapTime = performance.now() - mapStart;

console.log(`Bookings: ${BOOKING_COUNT.toLocaleString()}, lookups: ${LOOKUP_COUNT}`);
console.log(`Array.find: ${arrayTime.toFixed(3)} ms (${arrayMatches} matches)`);
console.log(`Map.get:    ${mapTime.toFixed(3)} ms (${mapMatches} matches)`);
