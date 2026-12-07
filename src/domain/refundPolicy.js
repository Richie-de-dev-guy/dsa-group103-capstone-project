import { DomainError } from "./errors.js";

function toTime(value, field) {
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  if (typeof value === "number") {
    return value;
  }
  if (!Number.isFinite(time)) {
    throw new DomainError("VALIDATION", `${field} must be a valid date`);
  }
  return time;
}

export function calculateRefund({ amountCents, startsAt, now }) {
  if (!Number.isSafeInteger(amountCents) || amountCents < 0) {
    throw new DomainError("VALIDATION", "amountCents must be a non-negative whole number");
  }

  const startTime = toTime(startsAt, "startsAt");
  const nowTime = toTime(now, "now");

  if (startTime <= nowTime) {
    throw new DomainError("EVENT_STARTED", "The event has already started");
  }

  const millisecondsUntilStart = startTime - nowTime;
  const day = 24 * 60 * 60 * 1000;

  if (millisecondsUntilStart >= 7 * day) {
    return Math.floor(amountCents);
  }
  if (millisecondsUntilStart >= 2 * day) {
    return Math.floor(amountCents / 2);
  }
  return 0;
}

export default calculateRefund;
