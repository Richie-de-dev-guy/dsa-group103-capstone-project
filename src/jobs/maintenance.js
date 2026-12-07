import { loadDomainStore } from "../services/domainStore.js";
import { releaseSeats } from "../services/seatService.js";

export const DEFAULT_HOLD_TIME_MS = 15 * 60 * 1000;

export async function runMaintenance(input = {}, maybeOptions = {}) {
  const looksLikeStore = input?.events instanceof Map &&
    input?.tiers instanceof Map &&
    input?.bookings instanceof Map;

  if (looksLikeStore) {
    const store = input;
    const options = maybeOptions;
    const clock = options.clock ?? { now: () => Date.now() };
    const holdTimeMs = options.holdTimeMs ?? DEFAULT_HOLD_TIME_MS;
    const now = typeof clock.now === "function" ? clock.now() : clock.now;
    const cancelled = [];

    for (const booking of store.bookings.values()) {
      if (booking.status !== "pending") continue;
      const createdAt = booking.createdAt ?? booking.holdExpiresAt - holdTimeMs;
      const expiresAt = booking.holdExpiresAt ?? (createdAt + holdTimeMs);
      if (expiresAt > now) continue;

      booking.status = "cancelled";
      releaseSeats(store, booking.tierId, booking.quantity, {
        now,
        offerTimeMs: options.offerTimeMs,
      });
      cancelled.push(booking);
    }
    return cancelled;
  }

  const repository = input.repository;
  if (!repository) throw new TypeError("A repository is required");
  const clock = input.clock ?? maybeOptions.clock ?? { now: () => Date.now() };
  const holdTimeMs = input.holdTimeMs ?? maybeOptions.holdTimeMs ?? DEFAULT_HOLD_TIME_MS;
  const offerTimeMs = input.offerTimeMs ?? maybeOptions.offerTimeMs;
  const now = typeof clock.now === "function" ? clock.now() : clock.now;
  const store = await loadDomainStore(repository);
  const cancelled = [];

  for (const booking of store.bookings.values()) {
    if (booking.status !== "pending") continue;
    const createdAt = booking.createdAt;
    const expiresAt = booking.holdExpiresAt ??
      (createdAt === undefined ? undefined : createdAt + holdTimeMs);
    if (expiresAt === undefined || expiresAt > now) continue;

    const cas = typeof repository.updateBookingIfStatus === "function"
      ? await repository.updateBookingIfStatus(booking.reference, "pending", { status: "cancelled" })
      : await repository.updateBooking({ ...booking, status: "cancelled" });
    if (!cas) continue;

    const tier = store.tiers.get(booking.tierId);
    if (tier) {
      if (typeof repository.releaseSeats === "function") {
        await repository.releaseSeats(tier.id, booking.quantity);
      } else {
        await repository.updateTier({ ...tier, sold: Math.max(0, tier.sold - booking.quantity) });
      }
    }
    booking.status = "cancelled";
    releaseSeats(store, booking.tierId, booking.quantity, { now, offerTimeMs });
    if (typeof repository.updateTier === "function") {
      await repository.updateTier(store.tiers.get(booking.tierId));
    }
    cancelled.push(booking);
  }
  return cancelled;
}

export const maintenanceJob = runMaintenance;
export default runMaintenance;
