import { createStore, createEvent, addTier, bookTickets, cancelBooking, findBookingByReference, joinWaitlist } from "../src/domain/inventory.js";

const store = createStore();
const event = createEvent(store, {
  title: "JavaScript Conference",
  city: "Lagos",
  venue: "Tech Hall",
  startsAt: "2027-01-20T10:00:00Z",
});
const tier = addTier(store, event.id, {
  name: "General",
  priceCents: 2500,
  capacity: 3,
});

const ada = bookTickets(store, tier.id, 2, "Ada");
console.log(`Ada booked ${ada.quantity} seats. Reference: ${ada.reference}`);

try {
  bookTickets(store, tier.id, 2, "Bayo");
} catch (error) {
  console.log(`Bayo was refused: ${error.code}`);
}

const chidi = bookTickets(store, tier.id, 1, "Chidi");
console.log(`Chidi completed the sellout with 1 seat. Reference: ${chidi.reference}`);

joinWaitlist(store, tier.id, "Dola");
joinWaitlist(store, tier.id, "Emeka");
console.log("Dola and Emeka joined the waitlist.");

const found = findBookingByReference(store, ada.reference);
console.log(`Found Ada's booking by reference: ${found.reference}`);

cancelBooking(store, ada.reference);
console.log("Ada cancelled; 2 seats were released.");
console.log(`Next person in line: ${store.waitlists.get(tier.id).peek().name}`);
