import { DomainError } from "./errors.js";

export const states = Object.freeze({
  pending: "pending",
  paid: "paid",
  cancelled: "cancelled",
  refunded: "refunded",
  checked_in: "checked_in",
});

export const STATES = states;
export const BOOKING_STATES = states;

export const allowedTransitions = Object.freeze({
  pending: Object.freeze(["paid", "cancelled"]),
  paid: Object.freeze(["checked_in", "refunded", "cancelled"]),
  cancelled: Object.freeze([]),
  refunded: Object.freeze([]),
  checked_in: Object.freeze([]),
});

export const transitions = allowedTransitions;

export function canTransition(from, to) {
  const destinations = allowedTransitions[from];
  return Array.isArray(destinations) && destinations.includes(to);
}

export function assertTransition(from, to) {
  if (!canTransition(from, to)) {
    throw new DomainError(
      "INVALID_TRANSITION",
      `Invalid booking state transition from '${String(from)}' to '${String(to)}'`,
    );
  }
  return true;
}
