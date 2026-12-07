
import { DomainError } from "../domain/errors.js";
import {
  addTier as addTierRule,
  createEvent as createEventRule,
  listEventSummaries,
  publishEvent as publishEventRule,
  unpublishEvent as unpublishEventRule,
} from "../domain/inventory.js";
import { searchEvents } from "../domain/eventSearch.js";
import { loadDomainStore } from "./domainStore.js";

function requireUserId(userId) {
  if (typeof userId !== "string" || userId.trim() === "") {
    const error = new DomainError(
      "UNAUTHENTICATED",
      "Authentication is required",
    );
    error.statusCode = 401;
    throw error;
  }
  return userId.trim();
}

function requireOwner(event, userId) {
  if (event.organizerId !== userId) {
    const error = new DomainError(
      "FORBIDDEN",
      "Only the event organizer can change this event",
    );
    error.statusCode = 403;
    throw error;
  }
}

function parseSearchCriteria(query) {
  const criteria = {};

  for (const name of ["q", "city", "from", "to"]) {
    if (query[name] !== undefined) {
      criteria[name] = query[name];
    }
  }

  if (query.maxPriceCents !== undefined) {
    criteria.maxPriceCents = Number(query.maxPriceCents);
  }

  if (query.onlyAvailable !== undefined) {
    if (
      query.onlyAvailable !== "true" &&
      query.onlyAvailable !== "false"
    ) {
      throw new DomainError(
        "VALIDATION",
        "onlyAvailable must be 'true' or 'false'",
      );
    }

    criteria.onlyAvailable = query.onlyAvailable === "true";
  }

  return criteria;
}

export function createEventService(repository) {
  if (!repository) {
    throw new TypeError("An event repository is required");
  }

  return {
    async get(eventId) {
      const event = await repository.getEvent(eventId);
      if (!event || event.status !== "published") {
        throw new DomainError("NOT_FOUND", `Event '${eventId}' was not found`);
      }
      const store = await loadDomainStore(repository);
      return listEventSummaries(store).find((summary) => summary.id === eventId) ?? null;
    },
    async create(input, organizerId) {
      const ownerId = requireUserId(organizerId);
      const store = await loadDomainStore(repository);
      const event = createEventRule(store, input);

      return repository.createEvent({
        ...event,
        organizerId: ownerId,
      });
    },

    async addTier(eventId, input, organizerId) {
      const ownerId = requireUserId(organizerId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError(
          "NOT_FOUND",
          `Event '${eventId}' was not found`,
        );
      }

      requireOwner(event, ownerId);

      const store = await loadDomainStore(repository);
      const tier = addTierRule(store, eventId, input);
      const saved = await repository.createTier(tier);

      return {
        ...saved,
        seatsLeft: saved.capacity - saved.sold,
      };
    },

    async publish(eventId, organizerId) {
      const ownerId = requireUserId(organizerId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError(
          "NOT_FOUND",
          `Event '${eventId}' was not found`,
        );
      }

      requireOwner(event, ownerId);

      const store = await loadDomainStore(repository);
      const published = publishEventRule(store, eventId);

      return repository.updateEvent({
        ...published,
        organizerId: ownerId,
      });
    },

    async unpublish(eventId, organizerId) {
      const ownerId = requireUserId(organizerId);
      const event = await repository.getEvent(eventId);

      if (!event) {
        throw new DomainError(
          "NOT_FOUND",
          `Event '${eventId}' was not found`,
        );
      }

      requireOwner(event, ownerId);

      const store = await loadDomainStore(repository);
      const unpublished = unpublishEventRule(store, eventId);

      return repository.updateEvent({
        ...unpublished,
        organizerId: ownerId,
      });
    },

    async listForOrganizer(organizerId) {
      const ownerId = requireUserId(organizerId);
      const store = await loadDomainStore(repository);

      return listEventSummaries(store, { publishedOnly: false })
        .filter((event) => {
          const storedEvent = store.events.get(event.id);
          return storedEvent?.organizerId === ownerId;
        });
    },

    async search(query = {}) {
      const store = await loadDomainStore(repository);
      const summaries = listEventSummaries(store);
      const criteria = parseSearchCriteria(query);

      return searchEvents(summaries, criteria, query.sort ?? "date");
    },
  };
}

export default createEventService;
