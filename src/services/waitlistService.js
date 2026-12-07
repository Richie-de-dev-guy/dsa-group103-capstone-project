import { DomainError } from "../domain/errors.js";
import { Queue } from "../domain/waitlistQueue.js";
import { newId } from "../domain/ids.js";
import { loadDomainStore } from "./domainStore.js";
import { expireWaitlistOffers, offerNextWaitlistPerson } from "./seatService.js";

export function joinWaitlist(store, tierIdOrInput, attendeeIdOrName, maybeName) {
  const input = typeof tierIdOrInput === "object" && tierIdOrInput !== null
    ? tierIdOrInput
    : { tierId: tierIdOrInput, attendeeId: attendeeIdOrName, name: maybeName };
  const tier = store.tiers.get(input.tierId);
  if (!tier) throw new DomainError("NOT_FOUND", `Tier '${input.tierId}' was not found`);
  if (tier.sold < tier.capacity) {
    throw new DomainError("NOT_SOLD_OUT", "The tier is not sold out");
  }

  if (!store.waitlists.has(input.tierId)) {
    store.waitlists.set(input.tierId, new Queue());
  }
  if (!store.waitlistEntriesByTier) store.waitlistEntriesByTier = new Map();
  if (!store.waitlistEntriesByTier.has(input.tierId)) {
    store.waitlistEntriesByTier.set(input.tierId, []);
  }

  const entries = store.waitlistEntriesByTier.get(input.tierId);
  const attendeeId = input.attendeeId ?? input.userId;
  const name = input.name ?? input.attendeeName ?? attendeeId;
  if (entries.some((entry) =>
    (attendeeId && entry.attendeeId === attendeeId) ||
    (name && entry.name?.toLowerCase() === String(name).toLowerCase()))) {
    throw new DomainError("ALREADY_ON_WAITLIST", "Attendee is already on the waitlist");
  }

  const entry = {
    id: newId(),
    attendeeId,
    name,
  };
  entries.push(entry);
  store.waitlists.get(input.tierId).enqueue(entry);
  return entry;
}

export function acceptOffer(store, offerId, attendeeId, options = {}) {
  const offer = store.waitlistOffers?.get(offerId);
  if (!offer) throw new DomainError("NOT_FOUND", "Offer was not found");
  if (attendeeId && offer.attendeeId && offer.attendeeId !== attendeeId) {
    throw new DomainError("FORBIDDEN", "This offer belongs to another attendee");
  }

  const now = typeof options.now === "function" ? options.now() : (options.now ?? Date.now());
  if (offer.status === "expired" || offer.expiresAt <= now) {
    if (offer.status !== "expired") {
      expireWaitlistOffers(store, { ...options, now });
    }
    throw new DomainError("OFFER_EXPIRED", "The waitlist offer has expired");
  }
  if (offer.status !== "offered") {
    throw new DomainError("INVALID_STATE", "This waitlist offer is no longer active");
  }

  offer.status = "accepted";
  offer.acceptedAt = now;
  return offer;
}

export function createWaitlistService(repository, options = {}) {
  if (!repository) throw new TypeError("A waitlist repository is required");
  const clock = options.clock ?? { now: () => Date.now() };
  const offerTimeMs = options.offerTimeMs ?? 15 * 60 * 1000;
  const waitlistStates = new Map();
  const offerStates = new Map();
  const waitlistEntries = new Map();

  function hydrate(store) {
    for (const [tierId, queue] of waitlistStates) {
      store.waitlists.set(tierId, queue);
    }
    for (const [tierId, entries] of waitlistEntries) {
      store.waitlistEntriesByTier = store.waitlistEntriesByTier ?? new Map();
      store.waitlistEntriesByTier.set(tierId, entries);
    }
    for (const [offerId, offer] of offerStates) {
      store.waitlistOffers.set(offerId, offer);
    }
  }

  function remember(store) {
    for (const [tierId, queue] of store.waitlists) waitlistStates.set(tierId, queue);
    for (const [tierId, entries] of store.waitlistEntriesByTier ?? []) {
      waitlistEntries.set(tierId, entries);
    }
    for (const [offerId, offer] of store.waitlistOffers) offerStates.set(offerId, offer);
  }

  return {
    async listMine(attendeeId) {
      return [...offerStates.values()].filter(
        (offer) => offer.attendeeId === attendeeId && offer.status === "offered",
      );
    },
    async join(input, attendeeId) {
      const store = await loadDomainStore(repository);
      hydrate(store);
      const entry = joinWaitlist(store, {
        tierId: input?.tierId,
        attendeeId,
        name: input?.name ?? attendeeId,
      });
      remember(store);
      return entry;
    },

    async accept(offerId, attendeeId) {
      const store = await loadDomainStore(repository);
      hydrate(store);
      const result = acceptOffer(store, offerId, attendeeId, { now: () => clock.now() });
      remember(store);
      return result;
    },

    async expireOffers() {
      const store = await loadDomainStore(repository);
      hydrate(store);
      const result = expireWaitlistOffers(store, {
        now: () => clock.now(),
        offerTimeMs,
      });
      remember(store);
      return result;
    },

    async offerNext(tierId) {
      const store = await loadDomainStore(repository);
      hydrate(store);
      const result = offerNextWaitlistPerson(store, tierId, {
        now: () => clock.now(),
        offerTimeMs,
      });
      remember(store);
      if (result && typeof repository.updateTier === "function") {
        await repository.updateTier(store.tiers.get(tierId));
      }
      return result;
    },
  };
}

export { offerNextWaitlistPerson, expireWaitlistOffers };
