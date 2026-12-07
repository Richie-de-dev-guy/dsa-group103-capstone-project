import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { signToken } from "../src/lib/token.js";
import { signTicketToken, verifyTicketToken } from "../src/lib/ticketToken.js";
import { createRateLimiter } from "../src/lib/rateLimit.js";
import { createMemoryRepository } from "../src/repositories/memory.js";
import { createSQLiteRepository } from "../src/repositories/sqlite.js";
import { createEventService } from "../src/services/eventService.js";
import { createBookingService } from "../src/services/bookingService.js";
import { createMockPaymentGateway } from "../src/lib/mockPaymentGateway.js";
import { createCheckinService } from "../src/services/checkinService.js";
import { createServer } from "../src/server.js";

const AUTH_SECRET = "build-9-login-secret-that-is-at-least-32-characters";
const TICKET_SECRET = "build-9-ticket-secret-that-is-at-least-32-characters";
process.env.AUTH_TOKEN_SECRET = AUTH_SECRET;

async function createPaidBooking(repository, suffix = "1") {
  const eventService = createEventService(repository);
  const bookingService = createBookingService(repository, createMockPaymentGateway());
  const event = await eventService.create({
    title: `Check-in Event ${suffix}`,
    city: "Lagos",
    venue: "Hall",
    startsAt: "2027-01-20T18:00:00Z",
  }, `organizer-${suffix}`);
  const tier = await eventService.addTier(event.id, {
    name: "General",
    priceCents: 2500,
    capacity: 1,
  }, `organizer-${suffix}`);
  await eventService.publish(event.id, `organizer-${suffix}`);
  const booking = await bookingService.book({ tierId: tier.id, quantity: 1 }, `attendee-${suffix}`);
  await bookingService.pay(booking.reference, `attendee-${suffix}`);
  return { bookingService, booking: await repository.getBookingByReference(booking.reference) };
}

function request(port, pathname, { token, body, method = "POST" } = {}) {
  return new Promise((resolve, reject) => {
    const headers = body === undefined ? {} : { "content-type": "application/json" };
    if (token) headers.authorization = `Bearer ${token}`;
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: pathname,
      method,
      headers,
    }, (response) => {
      let raw = "";
      response.setEncoding("utf8");
      response.on("data", (chunk) => { raw += chunk; });
      response.on("end", () => resolve({
        status: response.statusCode,
        headers: response.headers,
        body: JSON.parse(raw),
      }));
    });
    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

test("ticket token contains only a booking reference and issue time", () => {
  const token = signTicketToken("TICKET01", {
    secret: TICKET_SECRET,
    authSecret: AUTH_SECRET,
    issuedAt: 123,
  });
  assert.deepEqual(verifyTicketToken(token, {
    secret: TICKET_SECRET,
    authSecret: AUTH_SECRET,
  }), { bookingReference: "TICKET01", issuedAt: 123 });
  assert.throws(
    () => signTicketToken("TICKET01", {
      secret: AUTH_SECRET,
      authSecret: AUTH_SECRET,
    }),
    /must differ/,
  );
});

test("edited ticket tokens are rejected as INVALID", async () => {
  const repository = createMemoryRepository();
  const service = createCheckinService(repository, { secret: TICKET_SECRET, authSecret: AUTH_SECRET });
  const forged = signTicketToken("MADEUP01", { secret: TICKET_SECRET, authSecret: AUTH_SECRET })
    .replace(".", "x");
  await assert.rejects(
    service.checkIn(forged, "event-1"),
    { code: "INVALID" },
  );
});

test("duplicate check-in reports the timestamp of the first scan", async () => {
  const repository = createMemoryRepository();
  const { booking } = await createPaidBooking(repository);
  let now = Date.parse("2026-12-07T12:00:00Z");
  const service = createCheckinService(repository, {
    secret: TICKET_SECRET,
    authSecret: AUTH_SECRET,
    clock: { now: () => now },
  });
  const code = service.issueTicketToken(booking);
  await assert.rejects(
    service.checkIn(code, "different-event"),
    { code: "WRONG_EVENT" },
  );
  const first = await service.checkIn(code, booking.eventId);
  now += 60_000;

  await assert.rejects(
    service.checkIn(code, booking.eventId),
    (error) => error.code === "DUPLICATE" &&
      error.message.includes(new Date(first.checkedInAt).toISOString()),
  );
});

test("cancelled and refunded booking ticket codes are rejected", async () => {
  const repository = createMemoryRepository();
  const { bookingService, booking } = await createPaidBooking(repository);
  const service = createCheckinService(repository, { secret: TICKET_SECRET, authSecret: AUTH_SECRET });
  const code = service.issueTicketToken(booking);
  await bookingService.cancel(booking.reference, "attendee-1");

  await assert.rejects(
    service.checkIn(code, booking.eventId),
    { code: "BOOKING_NOT_ACTIVE" },
  );
  await repository.updateBooking({ ...booking, status: "cancelled" });
  await assert.rejects(
    service.checkIn(code, booking.eventId),
    { code: "BOOKING_NOT_ACTIVE" },
  );
});

test("attendees are forbidden from the staff check-in API and security headers are present", async () => {
  const server = createServer({
    repository: createMemoryRepository(),
    authSecret: AUTH_SECRET,
    ticketTokenSecret: TICKET_SECRET,
  });
  const port = await listen(server);
  try {
    const token = signToken({ sub: "attendee-1", role: "attendee" }, { secret: AUTH_SECRET });
    const result = await request(port, "/api/checkin", {
      token,
      body: { eventId: "event-1", code: "invalid" },
    });
    assert.equal(result.status, 403);
    assert.equal(result.body.error.code, "FORBIDDEN");
    assert.equal(result.headers["x-content-type-options"], "nosniff");
    assert.equal(result.headers["referrer-policy"], "strict-origin-when-cross-origin");
    assert.match(result.headers["content-security-policy"], /script-src 'self'/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("attendees can retrieve only their paid ticket code and staff can check in through the API", async () => {
  const repository = createMemoryRepository();
  const { booking } = await createPaidBooking(repository, "api");
  const server = createServer({
    repository,
    authSecret: AUTH_SECRET,
    ticketTokenSecret: TICKET_SECRET,
  });
  const port = await listen(server);
  try {
    const attendeeToken = signToken(
      { sub: "attendee-api", role: "attendee" },
      { secret: AUTH_SECRET },
    );
    const codeResponse = await request(
      port,
      `/api/bookings/${booking.reference}/ticket-code`,
      { token: attendeeToken, method: "GET" },
    );
    assert.equal(codeResponse.status, 200);
    const payload = verifyTicketToken(codeResponse.body.code, {
      secret: TICKET_SECRET,
      authSecret: AUTH_SECRET,
    });
    assert.equal(payload.bookingReference, booking.reference);

    const staffToken = signToken(
      { sub: "staff-api", role: "staff" },
      { secret: AUTH_SECRET },
    );
    const checkedIn = await request(port, "/api/checkin", {
      token: staffToken,
      body: { eventId: booking.eventId, code: codeResponse.body.code },
    });
    assert.equal(checkedIn.status, 200);
    assert.equal(checkedIn.body.status, "checked_in");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("two simultaneous SQLite scans admit exactly one staff request", async () => {
  const directory = await mkdtemp(path.join(os.tmpdir(), "ticketing-checkin-"));
  const repository = createSQLiteRepository({
    filename: path.join(directory, "ticketing.db"),
  });
  try {
    const { booking } = await createPaidBooking(repository, "simultaneous");
    const service = createCheckinService(repository, {
      secret: TICKET_SECRET,
      authSecret: AUTH_SECRET,
      clock: { now: () => Date.parse("2026-12-07T12:00:00Z") },
    });
    const code = service.issueTicketToken(booking);
    const outcomes = await Promise.allSettled([
      service.checkIn(code, booking.eventId),
      service.checkIn(code, booking.eventId),
    ]);

    assert.equal(outcomes.filter((outcome) => outcome.status === "fulfilled").length, 1);
    const duplicate = outcomes.find((outcome) => outcome.status === "rejected");
    assert.equal(duplicate.reason.code, "DUPLICATE");
    assert.equal((await repository.getBookingByReference(booking.reference)).status, "checked_in");
  } finally {
    repository.close();
    await rm(directory, { recursive: true, force: true });
  }
});

test("rate limiter enforces a window independently per client IP", () => {
  let now = 1000;
  const limiter = createRateLimiter({ limit: 2, windowMs: 100, now: () => now });
  assert.equal(limiter.consume("127.0.0.1").allowed, true);
  assert.equal(limiter.consume("127.0.0.1").allowed, true);
  assert.equal(limiter.consume("127.0.0.1").allowed, false);
  assert.equal(limiter.consume("127.0.0.2").allowed, true);
  now += 100;
  assert.equal(limiter.consume("127.0.0.1").allowed, true);
});
