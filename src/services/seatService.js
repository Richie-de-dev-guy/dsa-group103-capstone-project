import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";

export const DEFAULT_OFFER_TIME_MS = 15 * 60 * 1000;

export function offerNextWaitlistPerson(store, tierId, options = {}) {
  if (!store?.tiers || !store.waitlists) {
    throw new DomainError("VALIDATION", "A valid ticket store is required");
  }

  const tier = store.tiers.get(tierId);
  if (!tier) throw new DomainError("NOT_FOUND", `Tier '${tierId}' was not found`);

  const queue = store.waitlists.get(tierId);
  if (!queue || queue.size === 0) return null;

  const entry = queue.dequeue();
  const now = typeof options.now === "function" ? options.now() : (options.now ?? Date.now());
  const offerTimeMs = options.offerTimeMs ?? DEFAULT_OFFER_TIME_MS;
  const offer = {
    id: newId(),
    tierId,
    entryId: entry.id,
    attendeeId: entry.attendeeId,
    name: entry.name,
    quantity: 1,
    status: "offered",
    offeredAt: now,
    expiresAt: now + offerTimeMs,
  };

  if (!store.waitlistOffers) store.waitlistOffers = new Map();
  store.waitlistOffers.set(offer.id, offer);

  // The offered seat remains unavailable while its hold is active.
  if (tier.sold < tier.capacity) tier.sold += 1;
  return offer;
}

export function releaseSeats(store, tierId, quantity, options = {}) {
  if (!Number.isSafeInteger(quantity) || quantity < 1) {
    throw new DomainError("VALIDATION", "quantity must be a positive whole number");
  }

  const tier = store?.tiers?.get(tierId);
  if (!tier) throw new DomainError("NOT_FOUND", `Tier '${tierId}' was not found`);
  if (tier.sold < quantity) throw new DomainError("INVALID_STATE", "Cannot release more seats than are sold");

  tier.sold -= quantity;

  let offered = null;
  let remaining = quantity;
  while (remaining > 0) {
    offered = offerNextWaitlistPerson(store, tierId, options) ?? offered;
    remaining -= offered ? 1 : 0;
    if (!offered || remaining <= 0) break;
  }
  return offered;
}

export function expireWaitlistOffers(store, options = {}) {
  if (!store?.waitlistOffers) return [];
  const now = typeof options.now === "function" ? options.now() : (options.now ?? Date.now());
  const passed = [];

  for (const [offerId, offer] of [...store.waitlistOffers]) {
    if (offer.status !== "offered" || offer.expiresAt > now) continue;
    offer.status = "expired";
    const tier = store.tiers.get(offer.tierId);
    if (tier && tier.sold > 0) tier.sold -= 1;
    const next = offerNextWaitlistPerson(store, offer.tierId, { ...options, now });
    passed.push({ expired: offer, next });
  }
  return passed;
}

export default {
  releaseSeats,
  offerNextWaitlistPerson,
  expireWaitlistOffers,
};
