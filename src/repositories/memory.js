function copy(value) {
  return value === undefined ? undefined : structuredClone(value);
}

export class MemoryRepository {
  #users = new Map();
  #usersByEmail = new Map();
  #events = new Map();
  #tiers = new Map();
  #bookings = new Map();

  async createUser(user) {
    const saved = copy(user);
    this.#users.set(saved.id, saved);
    this.#usersByEmail.set(saved.email, saved.id);
    return copy(saved);
  }

  async getUserById(id) {
    return copy(this.#users.get(id));
  }

  async getUserByEmail(email) {
    const id = this.#usersByEmail.get(email);
    return copy(id ? this.#users.get(id) : undefined);
  }

  async createEvent(event) {
    const saved = copy(event);
    this.#events.set(saved.id, saved);
    return copy(saved);
  }

  async getEvent(id) {
    return copy(this.#events.get(id));
  }

  async listEvents() {
    return [...this.#events.values()].map(copy);
  }

  async updateEvent(event) {
    if (!this.#events.has(event.id)) return undefined;
    this.#events.set(event.id, copy(event));
    return copy(event);
  }

  async createTier(tier) {
    const saved = copy(tier);
    this.#tiers.set(saved.id, saved);
    return copy(saved);
  }

  async getTier(id) {
    return copy(this.#tiers.get(id));
  }

  async listTiers() {
    return [...this.#tiers.values()].map(copy);
  }

  async updateTier(tier) {
    if (!this.#tiers.has(tier.id)) return undefined;
    this.#tiers.set(tier.id, copy(tier));
    return copy(tier);
  }

  async reserveSeats(tierId, quantity) {
    const tier = this.#tiers.get(tierId);
    if (!tier || tier.sold + quantity > tier.capacity) return 0;

    this.#tiers.set(tierId, { ...tier, sold: tier.sold + quantity });
    return 1;
  }

  async createBooking(booking) {
    const saved = copy(booking);
    this.#bookings.set(saved.reference, saved);
    return copy(saved);
  }

  async getBookingByReference(reference) {
    return copy(this.#bookings.get(reference));
  }

  async listBookings() {
    return [...this.#bookings.values()].map(copy);
  }

  async updateBooking(booking) {
    if (!this.#bookings.has(booking.reference)) return undefined;
    this.#bookings.set(booking.reference, copy(booking));
    return copy(booking);
  }

  async updateBookingIfStatus(reference, expectedStatus, changes) {
    const booking = this.#bookings.get(reference);
    if (!booking || booking.status !== expectedStatus) return 0;
    const updated = { ...booking, ...changes };
    this.#bookings.set(reference, copy(updated));
    return 1;
  }

  async releaseSeats(tierId, quantity) {
    const tier = this.#tiers.get(tierId);
    if (!tier || tier.sold - quantity < 0) return 0;
    this.#tiers.set(tierId, { ...tier, sold: tier.sold - quantity });
    return 1;
  }

  async checkInBooking(reference, eventId, checkedInAt) {
    const booking = this.#bookings.get(reference);
    if (!booking || booking.eventId !== eventId || booking.status !== "paid") {
      return undefined;
    }

    const updated = { ...booking, status: "checked_in", checkedInAt };
    this.#bookings.set(reference, copy(updated));
    return copy(updated);
  }
}

export function createMemoryRepository() {
  return new MemoryRepository();
}

export default createMemoryRepository;