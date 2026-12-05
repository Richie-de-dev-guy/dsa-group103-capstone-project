import { DomainError } from "./errors.js";
import { mergeSort } from "./sorting.js";

function validateList(summaries) {
  if (!Array.isArray(summaries)) {
    throw new DomainError("VALIDATION", "summaries must be an array");
  }
}

function textCompare(left, right) {
  if (left === right) {
    return 0;
  }
  return left < right ? -1 : 1;
}

function parseIsoDate(value, field, inclusiveEnd) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new DomainError("VALIDATION", `${field} must be a valid ISO date`);
  }
  const date = value.trim();
  const dateOnly = /^\d{4}-\d{2}-\d{2}$/;
  let timestamp;

  if (dateOnly.test(date)) {
    const [year, month, day] = date.split("-").map(Number);
    const parsed = new Date(Date.UTC(year, month - 1, day));
    if (
      parsed.getUTCFullYear() !== year ||
      parsed.getUTCMonth() !== month - 1 ||
      parsed.getUTCDate() !== day
    ) {
      throw new DomainError("VALIDATION", `${field} must be a real date`);
    }
    timestamp = Date.UTC(year, month - 1, day);
    if (inclusiveEnd) {
      timestamp += 24 * 60 * 60 * 1000 - 1;
    }
  } else {
    if (!/^\d{4}-\d{2}-\d{2}T/.test(date)) {
      throw new DomainError("VALIDATION", `${field} must be a valid ISO date`);
    }
    timestamp = Date.parse(date);
    if (!Number.isFinite(timestamp)) {
      throw new DomainError("VALIDATION", `${field} must be a valid ISO date`);
    }
  }

  return timestamp;
}

function cheapestPrice(summary) {
  if (Number.isSafeInteger(summary.cheapestPriceCents)) {
    return summary.cheapestPriceCents;
  }
  if (Number.isSafeInteger(summary.cheapestPrice)) {
    return summary.cheapestPrice;
  }
  if (Array.isArray(summary.tiers) && summary.tiers.length > 0) {
    const prices = summary.tiers
      .map((tier) => tier.priceCents)
      .filter((price) => Number.isSafeInteger(price));
    if (prices.length > 0) {
      return Math.min(...prices);
    }
  }
  return undefined;
}

function seatsLeft(summary) {
  if (Number.isSafeInteger(summary.seatsLeft)) {
    return summary.seatsLeft;
  }
  if (Number.isSafeInteger(summary.availableSeats)) {
    return summary.availableSeats;
  }
  if (Array.isArray(summary.tiers)) {
    return summary.tiers.reduce(
      (total, tier) => total + (Number.isSafeInteger(tier.seatsLeft)
        ? tier.seatsLeft
        : Number.isSafeInteger(tier.capacity) && Number.isSafeInteger(tier.sold)
          ? tier.capacity - tier.sold
          : 0),
      0,
    );
  }
  return 0;
}

export function filterEvents(summaries, criteria = {}) {
  validateList(summaries);
  const q = criteria.q;
  const city = criteria.city;
  const from = criteria.from;
  const to = criteria.to;
  const maxPriceCents = criteria.maxPriceCents;
  const onlyAvailable = criteria.onlyAvailable;

  if (q !== undefined && typeof q !== "string") {
    throw new DomainError("VALIDATION", "q must be a string");
  }
  if (city !== undefined && typeof city !== "string") {
    throw new DomainError("VALIDATION", "city must be a string");
  }
  if (maxPriceCents !== undefined &&
      (!Number.isSafeInteger(maxPriceCents) || maxPriceCents < 0)) {
    throw new DomainError("VALIDATION", "maxPriceCents must be a whole number");
  }

  const fromTime = from === undefined ? undefined : parseIsoDate(from, "from", false);
  const toTime = to === undefined ? undefined : parseIsoDate(to, "to", true);
  if (fromTime !== undefined && toTime !== undefined && fromTime > toTime) {
    throw new DomainError("VALIDATION", "from must not be after to");
  }

  const normalizedQ = typeof q === "string" ? q.trim().toLowerCase() : "";
  const normalizedCity = typeof city === "string" ? city.trim().toLowerCase() : "";

  return summaries.filter((summary) => {
    if (normalizedQ !== "" &&
        !`${summary.title ?? ""}`.toLowerCase().includes(normalizedQ) &&
        !`${summary.venue ?? ""}`.toLowerCase().includes(normalizedQ)) {
      return false;
    }
    if (normalizedCity !== "" &&
        `${summary.city ?? ""}`.trim().toLowerCase() !== normalizedCity) {
      return false;
    }

    if (fromTime !== undefined || toTime !== undefined) {
      const dateValue = summary.startsAt ?? summary.date;
      const dateTime = parseIsoDate(dateValue, "event date", false);
      if (fromTime !== undefined && dateTime < fromTime) {
        return false;
      }
      if (toTime !== undefined && dateTime > toTime) {
        return false;
      }
    }

    if (maxPriceCents !== undefined) {
      const hasTiers = Array.isArray(summary.tiers)
        ? summary.tiers.length > 0
        : cheapestPrice(summary) !== undefined;
      if (!hasTiers) {
        return false;
      }
      const price = cheapestPrice(summary);
      if (price === undefined || price > maxPriceCents) {
        return false;
      }
    }

    if (onlyAvailable === true && seatsLeft(summary) <= 0) {
      return false;
    }
    return true;
  });
}

function compareTitles(left, right) {
  const titleResult = textCompare(`${left.title ?? ""}`, `${right.title ?? ""}`);
  if (titleResult !== 0) {
    return titleResult;
  }
  return textCompare(`${left.id ?? ""}`, `${right.id ?? ""}`);
}

export function sortEvents(summaries, sortBy = "date") {
  validateList(summaries);
  if (!["date", "price", "availability"].includes(sortBy)) {
    throw new DomainError("VALIDATION", "Unknown sortBy option");
  }

  return mergeSort(summaries, (left, right) => {
    let primary = 0;
    if (sortBy === "date") {
      const leftDate = parseIsoDate(left.startsAt ?? left.date, "event date", false);
      const rightDate = parseIsoDate(right.startsAt ?? right.date, "event date", false);
      primary = leftDate - rightDate;
    } else if (sortBy === "price") {
      const leftPrice = cheapestPrice(left);
      const rightPrice = cheapestPrice(right);
      if (leftPrice === undefined && rightPrice !== undefined) {
        primary = 1;
      } else if (leftPrice !== undefined && rightPrice === undefined) {
        primary = -1;
      } else if (leftPrice !== undefined && rightPrice !== undefined) {
        primary = leftPrice - rightPrice;
      }
    } else {
      primary = seatsLeft(right) - seatsLeft(left);
    }

    return primary === 0 ? compareTitles(left, right) : primary;
  });
}

export function searchEvents(summaries, criteria = {}, sortBy = "date") {
  validateList(summaries);
  return sortEvents(filterEvents(summaries, criteria), sortBy);
}
