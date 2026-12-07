import { openDatabase } from "../db/connection.js";

function mapUser(row) {
  if (!row) return undefined;

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    passwordHash: row.password_hash,
    role: row.role,
  };
}

function mapEvent(row) {
  if (!row) return undefined;

  return {
    id: row.id,
    title: row.title,
    city: row.city,
    venue: row.venue,
    startsAt: row.starts_at,
    status: row.status,
    organizerId: row.organizer_id,
  };
}

function mapTier(row) {
  if (!row) return undefined;

  return {
    id: row.id,
    eventId: row.event_id,
    name: row.name,
    priceCents: row.price_cents,
    capacity: row.capacity,
    sold: row.sold,
  };
}

function mapBooking(row) {
  if (!row) return undefined;

  return {
    id: row.id,
    eventId: row.event_id,
    tierId: row.tier_id,
    reference: row.reference,
    quantity: row.quantity,
    amountCents: row.amount_cents,
    status: row.status,
    ...(row.created_at === null || row.created_at === undefined ? {} : { createdAt: row.created_at }),
    ...(row.hold_expires_at === null || row.hold_expires_at === undefined ? {} : { holdExpiresAt: row.hold_expires_at }),
    ...(row.checked_in_at === null || row.checked_in_at === undefined ? {} : { checkedInAt: row.checked_in_at }),
    ...(row.attendee_name === null ? {} : { attendeeName: row.attendee_name }),
    ...(row.attendee_id === null ? {} : { attendeeId: row.attendee_id }),
  };
}

export class SQLiteRepository {
  constructor(database = openDatabase()) {
    this.database = database;
  }

  #ensureUser(id, name = id) {
    this.database.prepare(`
      INSERT INTO users (id, name, email)
      VALUES (?, ?, ?)
      ON CONFLICT(id) DO NOTHING
    `).run(id, name, null);
  }

  async createUser(user) {
    this.database.prepare(`
      INSERT INTO users (id, name, email, password_hash, role)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      user.id,
      user.name,
      user.email,
      user.passwordHash,
      user.role,
    );

    return mapUser(
      this.database.prepare("SELECT * FROM users WHERE id = ?").get(user.id),
    );
  }

  async getUserById(id) {
    return mapUser(
      this.database.prepare("SELECT * FROM users WHERE id = ?").get(id),
    );
  }

  async getUserByEmail(email) {
    return mapUser(
      this.database.prepare("SELECT * FROM users WHERE email = ?").get(email),
    );
  }

  async createEvent(event) {
    this.#ensureUser(event.organizerId);

    this.database.prepare(`
      INSERT INTO events (id, title, city, venue, starts_at, status, organizer_id)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      event.id,
      event.title,
      event.city,
      event.venue,
      event.startsAt,
      event.status,
      event.organizerId,
    );

    return mapEvent(
      this.database.prepare("SELECT * FROM events WHERE id = ?").get(event.id),
    );
  }

  async getEvent(id) {
    return mapEvent(
      this.database.prepare("SELECT * FROM events WHERE id = ?").get(id),
    );
  }

  async listEvents() {
    return this.database.prepare("SELECT * FROM events ORDER BY rowid").all().map(mapEvent);
  }

  async updateEvent(event) {
    const result = this.database.prepare(`
      UPDATE events
      SET title = ?, city = ?, venue = ?, starts_at = ?, status = ?, organizer_id = ?
      WHERE id = ?
    `).run(
      event.title,
      event.city,
      event.venue,
      event.startsAt,
      event.status,
      event.organizerId,
      event.id,
    );

    return result.changes === 0 ? undefined : mapEvent(await this.getEvent(event.id));
  }

  async createTier(tier) {
    this.database.prepare(`
      INSERT INTO ticket_tiers (id, event_id, name, price_cents, capacity, sold)
      VALUES (?, ?, ?, ?, ?, ?)
    `).run(tier.id, tier.eventId, tier.name, tier.priceCents, tier.capacity, tier.sold);

    return mapTier(
      this.database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(tier.id),
    );
  }

  async getTier(id) {
    return mapTier(this.database.prepare("SELECT * FROM ticket_tiers WHERE id = ?").get(id));
  }

  async listTiers() {
    return this.database.prepare("SELECT * FROM ticket_tiers ORDER BY rowid").all().map(mapTier);
  }

  async updateTier(tier) {
    const result = this.database.prepare(`
      UPDATE ticket_tiers
      SET event_id = ?, name = ?, price_cents = ?, capacity = ?, sold = ?
      WHERE id = ?
    `).run(tier.eventId, tier.name, tier.priceCents, tier.capacity, tier.sold, tier.id);

    return result.changes === 0 ? undefined : mapTier(await this.getTier(tier.id));
  }

  async reserveSeats(tierId, quantity) {
    const result = this.database.prepare(`
      UPDATE ticket_tiers
      SET sold = sold + ?
      WHERE id = ? AND sold + ? <= capacity
    `).run(quantity, tierId, quantity);

    return result.changes;
  }

  async createBooking(booking) {
    if (booking.attendeeId !== undefined) {
      this.#ensureUser(booking.attendeeId, booking.attendeeName ?? booking.attendeeId);
    }

    this.database.prepare(`
      INSERT INTO bookings (
        id, event_id, tier_id, reference, quantity, amount_cents, status,
        created_at, hold_expires_at, attendee_name, attendee_id
      )
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      booking.id,
      booking.eventId,
      booking.tierId,
      booking.reference,
      booking.quantity,
      booking.amountCents,
      booking.status,
      booking.createdAt ?? Date.now(),
      booking.holdExpiresAt ?? ((booking.createdAt ?? Date.now()) + 15 * 60 * 1000),
      booking.attendeeName ?? null,
      booking.attendeeId ?? null,
    );

    return mapBooking(
      this.database.prepare("SELECT * FROM bookings WHERE reference = ?").get(booking.reference),
    );
  }

  async getBookingByReference(reference) {
    return mapBooking(
      this.database.prepare("SELECT * FROM bookings WHERE reference = ?").get(reference),
    );
  }

  async listBookings() {
    return this.database.prepare("SELECT * FROM bookings ORDER BY rowid").all().map(mapBooking);
  }

  async updateBooking(booking) {
    const result = this.database.prepare(`
      UPDATE bookings
      SET event_id = ?, tier_id = ?, quantity = ?, amount_cents = ?, status = ?,
          created_at = ?, hold_expires_at = ?, attendee_name = ?, attendee_id = ?
      WHERE reference = ?
    `).run(
      booking.eventId,
      booking.tierId,
      booking.quantity,
      booking.amountCents,
      booking.status,
      booking.createdAt ?? Date.now(),
      booking.holdExpiresAt ?? ((booking.createdAt ?? Date.now()) + 15 * 60 * 1000),
      booking.attendeeName ?? null,
      booking.attendeeId ?? null,
      booking.reference,
    );

    return result.changes === 0
      ? undefined
      : mapBooking(
        this.database.prepare("SELECT * FROM bookings WHERE reference = ?").get(booking.reference),
      );
  }

  async updateBookingIfStatus(reference, expectedStatus, changes) {
    const allowed = new Set(["pending", "paid", "cancelled", "refunded", "checked_in"]);
    if (!allowed.has(changes.status)) return 0;
    const result = this.database.prepare(`
      UPDATE bookings SET status = ?
      WHERE reference = ? AND status = ?
    `).run(changes.status, reference, expectedStatus);
    return result.changes;
  }

  async releaseSeats(tierId, quantity) {
    const result = this.database.prepare(`
      UPDATE ticket_tiers
      SET sold = sold - ?
      WHERE id = ? AND sold - ? >= 0
    `).run(quantity, tierId, quantity);
    return result.changes;
  }

  async checkInBooking(reference, eventId, checkedInAt) {
    const row = this.database.prepare(`
      UPDATE bookings
      SET status = 'checked_in', checked_in_at = ?
      WHERE reference = ? AND event_id = ? AND status = 'paid'
      RETURNING *
    `).get(checkedInAt, reference, eventId);
    return mapBooking(row);
  }

  close() {
    this.database.close();
  }
}

export function createSQLiteRepository(options = {}) {
  return new SQLiteRepository(openDatabase(options.filename));
}

export default createSQLiteRepository;