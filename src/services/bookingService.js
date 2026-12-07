
import { DomainError } from "../domain/errors.js";
import {
  cancelBooking as cancelBookingRule,
  prepareBooking,
} from "../domain/inventory.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { loadDomainStore } from "./domainStore.js";

function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim() === "") {
    const error = new DomainError("UNAUTHENTICATED", "Authentication is required");
    error.statusCode = 401;
    throw error;
  }
  return userId.trim();
}

function requireOwner(booking, userId) {
  if (booking.attendeeId !== userId) {
    const error = new DomainError(
      "FORBIDDEN",
      "Only the attendee who made this booking can access or change it",
    );
    error.statusCode = 403;
    throw error;
  }
}

function getBooking(store, reference) {
  const booking = store.bookingsByReference.get(reference);

  if (!booking) {
    throw new DomainError("NOT_FOUND", "Booking was not found");
  }

  return booking;
}

function setStatus(error, statusCode) {
  error.statusCode = statusCode;
  return error;
}

export function createBookingService(repository, paymentGateway) {
  if (!repository || !paymentGateway || typeof paymentGateway.charge !== "function") {
    throw new TypeError("A booking repository and payment gateway are required");
  }

  return {
    async listMine(attendeeId) {
      const userId = requireUserId(attendeeId);
      const store = await loadDomainStore(repository);

      return [...store.bookingsByReference.values()].filter(
        (booking) => booking.attendeeId === userId,
      );
    },

    async getMine(reference, attendeeId) {
      const userId = requireUserId(attendeeId);
      const store = await loadDomainStore(repository);
      const booking = getBooking(store, reference);

      requireOwner(booking, userId);
      return booking;
    },

    async book(input, attendeeId) {
      const userId = requireUserId(attendeeId);

      if (!input || typeof input !== "object" || Array.isArray(input)) {
        throw new DomainError("VALIDATION", "A booking request object is required");
      }

      if (typeof input.tierId !== "string" || input.tierId.trim() === "") {
        throw new DomainError("VALIDATION", "tierId must be a non-empty string");
      }

      const store = await loadDomainStore(repository);
      const tier = store.tiers.get(input.tierId);

      if (!tier) {
        throw new DomainError("NOT_FOUND", `Tier '${input.tierId}' was not found`);
      }

      const event = store.events.get(tier.eventId);

      if (!event || event.status !== "published") {
        throw new DomainError("INVALID_STATE", "Tickets can only be booked for published events");
      }

      const booking = prepareBooking(store, {
        tierId: input.tierId,
        quantity: input.quantity,
        attendeeId: userId,
        attendeeName: input.attendeeName,
      });

      const reservedRows = await repository.reserveSeats(tier.id, booking.quantity);

      if (reservedRows === 0) {
        throw new DomainError("SOLD_OUT", "There are not enough seats available");
      }

      return repository.createBooking(booking);
    },

    async pay(reference, attendeeId, { decline = false } = {}) {
      const userId = requireUserId(attendeeId);
      const store = await loadDomainStore(repository);
      const booking = getBooking(store, reference);

      requireOwner(booking, userId);
      assertTransition(booking.status, "paid");

      const payment = await paymentGateway.charge({ decline: decline === true });

      if (!payment.success) {
        throw setStatus(
          new DomainError("PAYMENT_DECLINED", "The mock payment was declined"),
          402,
        );
      }

      booking.status = "paid";
      return repository.updateBooking(booking);
    },

    async cancel(reference, attendeeId) {
      const userId = requireUserId(attendeeId);
      const store = await loadDomainStore(repository);
      const booking = getBooking(store, reference);

      requireOwner(booking, userId);

      if (booking.status !== "pending") {
        assertTransition(booking.status, "cancelled");
        throw new DomainError(
          "INVALID_TRANSITION",
          "Only pending bookings can be cancelled in Build 4",
        );
      }

      cancelBookingRule(store, reference);
      await repository.updateTier(store.tiers.get(booking.tierId));

      return repository.updateBooking(booking);
    },
  };
}

export default createBookingService;
