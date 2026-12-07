import { DomainError } from "../domain/errors.js";
import { signTicketToken, verifyTicketToken } from "../lib/ticketToken.js";

function nowMilliseconds(clock) {
  const value = clock.now();
  const milliseconds = value instanceof Date ? value.getTime() : value;
  if (!Number.isSafeInteger(milliseconds) || milliseconds < 0) {
    throw new TypeError("The clock must return a non-negative millisecond timestamp");
  }
  return milliseconds;
}

export function createCheckinService(repository, options = {}) {
  if (!repository || typeof repository.checkInBooking !== "function" ||
      typeof repository.getBookingByReference !== "function") {
    throw new TypeError("A repository with atomic check-in support is required");
  }
  const tokenOptions = {
    secret: options.secret,
    authSecret: options.authSecret,
  };
  const clock = options.clock ?? { now: () => Date.now() };

  return {
    issueTicketToken(booking) {
      if (!booking || booking.status !== "paid") {
        throw new DomainError("INVALID_STATE", "Only paid bookings have a valid ticket code");
      }
      return signTicketToken(booking.reference, {
        ...tokenOptions,
        issuedAt: Math.floor(nowMilliseconds(clock) / 1000),
      });
    },

    async checkIn(code, eventId) {
      if (typeof eventId !== "string" || eventId.trim() === "") {
        throw new DomainError("VALIDATION", "eventId is required");
      }

      let payload;
      try {
        payload = verifyTicketToken(code, tokenOptions);
      } catch {
        throw new DomainError("INVALID", "Ticket code is invalid");
      }

      const checkedInAt = nowMilliseconds(clock);
      const updated = await repository.checkInBooking(
        payload.bookingReference,
        eventId,
        checkedInAt,
      );
      if (updated) {
        return {
          reference: updated.reference,
          eventId: updated.eventId,
          status: updated.status,
          checkedInAt: updated.checkedInAt,
        };
      }

      const booking = await repository.getBookingByReference(payload.bookingReference);
      if (!booking) {
        throw new DomainError("INVALID", "Ticket code is invalid");
      }
      if (booking.eventId !== eventId) {
        throw new DomainError("WRONG_EVENT", "Ticket is for a different event");
      }
      if (booking.status === "checked_in") {
        const firstUsed = booking.checkedInAt === undefined
          ? "an unknown time"
          : new Date(booking.checkedInAt).toISOString();
        throw new DomainError(
          "DUPLICATE",
          `Ticket was already used at ${firstUsed}`,
          { checkedInAt: booking.checkedInAt },
        );
      }
      if (booking.status === "cancelled" || booking.status === "refunded") {
        throw new DomainError("BOOKING_NOT_ACTIVE", "Cancelled or refunded tickets cannot be checked in");
      }
      throw new DomainError("BOOKING_NOT_ACTIVE", "Only paid tickets can be checked in");
    },
  };
}

export default createCheckinService;
