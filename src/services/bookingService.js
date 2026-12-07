
import { DomainError } from "../domain/errors.js";
import {
  cancelBooking as cancelBookingRule,
  prepareBooking,
} from "../domain/inventory.js";
import { assertTransition } from "../domain/bookingStateMachine.js";
import { loadDomainStore } from "./domainStore.js";
import { calculateRefund } from "../domain/refundPolicy.js";
import { releaseSeats } from "./seatService.js";
import { DEFAULT_HOLD_TIME_MS } from "../jobs/maintenance.js";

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

export function createBookingService(repository, paymentGateway, options = {}) {
  if (!repository || !paymentGateway || typeof paymentGateway.charge !== "function") {
    throw new TypeError("A booking repository and payment gateway are required");
  }

  const clock = options.clock ?? { now: () => Date.now() };
  const holdTimeMs = options.holdTimeMs ?? DEFAULT_HOLD_TIME_MS;
  const offerTimeMs = options.offerTimeMs ?? 15 * 60 * 1000;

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
        createdAt: clock.now(),
        holdExpiresAt: clock.now() + holdTimeMs,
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
      if (booking.status === "pending") {
        const expiresAt = booking.holdExpiresAt;
        if (expiresAt !== undefined && expiresAt <= clock.now()) {
          throw setStatus(new DomainError("BOOKING_EXPIRED", "The booking hold has expired"), 400);
        }
      }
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
      if (booking.status !== "pending" && booking.status !== "paid") {
        throw new DomainError("ALREADY_CANCELLED", "Booking has already been cancelled");
      }

      assertTransition(booking.status, booking.status === "paid" ? "refunded" : "cancelled");
      const nextStatus = booking.status === "paid" ? "refunded" : "cancelled";
      let refundCents = 0;
      if (booking.status === "paid") {
        const event = store.events.get(booking.eventId);
        refundCents = calculateRefund({
          amountCents: booking.amountCents,
          startsAt: event.startsAt,
          now: clock.now(),
        });
      }
      const cas = typeof repository.updateBookingIfStatus === "function"
        ? await repository.updateBookingIfStatus(reference, booking.status, { status: nextStatus })
        : (booking.status === "cancelled" || booking.status === "refunded"
          ? 0
          : await (async () => {
            booking.status = nextStatus;
            return 1;
          })());
      if (!cas) {
        throw new DomainError("ALREADY_CANCELLED", "Booking has already been cancelled");
      }

      if (booking.status === "paid") {
        if (typeof paymentGateway.refund === "function") {
          await paymentGateway.refund({
            bookingReference: booking.reference,
            amountCents: refundCents,
          });
        }
      }

      if (typeof repository.releaseSeats === "function") {
        await repository.releaseSeats(booking.tierId, booking.quantity);
      } else {
        cancelBookingRule(store, reference);
        await repository.updateTier(store.tiers.get(booking.tierId));
      }
      booking.status = nextStatus;
      booking.refundCents = refundCents;
      releaseSeats(store, booking.tierId, booking.quantity, {
        now: () => clock.now(),
        offerTimeMs,
      });
      if (typeof repository.updateTier === "function") {
        await repository.updateTier(store.tiers.get(booking.tierId));
      }
      const saved = await repository.updateBooking(booking);
      return { ...saved, refundCents };
    },

    async getRefundPreview(reference, attendeeId) {
      const userId = requireUserId(attendeeId);
      const store = await loadDomainStore(repository);
      const booking = getBooking(store, reference);
      requireOwner(booking, userId);
      if (booking.status !== "paid") {
        return { refundCents: 0 };
      }
      const event = store.events.get(booking.eventId);
      return {
        refundCents: calculateRefund({
          amountCents: booking.amountCents,
          startsAt: event.startsAt,
          now: clock.now(),
        }),
      };
    },
  };
}

export default createBookingService;
