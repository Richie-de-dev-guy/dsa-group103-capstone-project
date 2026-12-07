import { signToken } from "../src/lib/token.js";
import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createServer } from "../src/server.js";
import { createMemoryRepository } from "../src/repositories/memory.js";

const TEST_SECRET = "build-7-test-secret-key-at-least-32-characters";
process.env.AUTH_TOKEN_SECRET = TEST_SECRET;

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}



function request(port, pathname, { method = "GET", userId, body } = {}) {
  return new Promise((resolve, reject) => {
    const headers = {};

    if (userId) {
      const role = userId.startsWith("organizer-")
        ? "organizer"
        : "attendee";

      const token = signToken(
        { sub: userId, role },
        { secret: TEST_SECRET },
      );

      headers.authorization = `Bearer ${token}`;
    }

    if (body !== undefined) {
      headers["content-type"] = "application/json";
    }

    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: pathname,
      method,
      headers,
    }, (response) => {
      let raw = "";

      response.setEncoding("utf8");
      response.on("data", (chunk) => {
        raw += chunk;
      });

      response.on("end", () => {
        resolve({
          status: response.statusCode,
          body: raw === "" ? undefined : JSON.parse(raw),
        });
      });
    });

    req.on("error", reject);
    req.end(body === undefined ? undefined : JSON.stringify(body));
  });
}



test("REST API supports event publishing, search, booking, payment and cancellation", async () => {
  const repository = createMemoryRepository();
  const chargeInputs = [];
  const paymentGateway = {
    async charge(input) {
      chargeInputs.push(input);
      return input.decline ? { success: false } : { success: true };
    },
  };
  const server = createServer({ repository, paymentGateway });
  const port = await listen(server);

  try {
    const created = await request(port, "/api/events", {
      method: "POST",
      userId: "organizer-1",
      body: {
        title: "Lagos Jazz Night",
        city: "Lagos",
        venue: "Civic Hall",
        startsAt: "2027-01-05T19:00:00Z",
      },
    });
    assert.equal(created.status, 201);
    assert.equal(created.body.status, "draft");
    assert.equal(created.body.organizerId, "organizer-1");

    const eventId = created.body.id;
    const tierResult = await request(port, `/api/events/${eventId}/tiers`, {
      method: "POST",
      userId: "organizer-1",
      body: { name: "General", priceCents: 2500, capacity: 3 },
    });
    assert.equal(tierResult.status, 201);
    assert.equal(tierResult.body.seatsLeft, 3);

    const hidden = await request(port, "/api/events");
    assert.deepEqual(hidden.body, []);

    const published = await request(port, `/api/events/${eventId}/publish`, {
      method: "POST",
      userId: "organizer-1",
    });
    assert.equal(published.body.status, "published");

    const search = await request(port, "/api/events?q=JAZZ&city=lagos&sort=price");
    assert.equal(search.status, 200);
    assert.equal(search.body.length, 1);
    assert.equal(search.body[0].title, "Lagos Jazz Night");
    assert.equal(search.body[0].cheapestPriceCents, 2500);

    const unpublished = await request(port, `/api/events/${eventId}/unpublish`, {
      method: "POST",
      userId: "organizer-1",
    });
    assert.equal(unpublished.body.status, "draft");
    assert.deepEqual((await request(port, "/api/events")).body, []);
    await request(port, `/api/events/${eventId}/publish`, {
      method: "POST",
      userId: "organizer-1",
    });

    const bookingResult = await request(port, "/api/bookings", {
      method: "POST",
      userId: "attendee-1",
      body: { tierId: tierResult.body.id, quantity: 2 },
    });
    assert.equal(bookingResult.status, 201);
    assert.equal(bookingResult.body.status, "pending");
    assert.equal(bookingResult.body.amountCents, 5000);
    const reference = bookingResult.body.reference;

    const declined = await request(port, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: { decline: true },
    });
    assert.equal(declined.status, 402);
    assert.equal(declined.body.error.code, "PAYMENT_DECLINED");
    assert.equal((await repository.getBookingByReference(reference)).status, "pending");

    const wrongAttendee = await request(port, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-2",
      body: {},
    });
    assert.equal(wrongAttendee.status, 403);
    assert.equal(wrongAttendee.body.error.code, "FORBIDDEN");

    const paid = await request(port, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: {},
    });
    assert.equal(paid.status, 200);
    assert.equal(paid.body.status, "paid");

    const paidAgain = await request(port, `/api/bookings/${reference}/pay`, {
      method: "POST",
      userId: "attendee-1",
      body: {},
    });
    assert.equal(paidAgain.body.error.code, "INVALID_TRANSITION");
    assert.equal(chargeInputs.length, 2);
    assert.deepEqual(chargeInputs, [{ decline: true }, { decline: false }]);

    const cancelledPaid = await request(port, `/api/bookings/${reference}/cancel`, {
      method: "POST",
      userId: "attendee-1",
    });
    assert.equal(cancelledPaid.status, 200);
    assert.equal(cancelledPaid.body.status, "refunded");
    assert.equal(cancelledPaid.body.refundCents, 5000);

    const pending = await request(port, "/api/bookings", {
      method: "POST",
      userId: "attendee-1",
      body: { tierId: tierResult.body.id, quantity: 1 },
    });
    const cancelled = await request(port, `/api/bookings/${pending.body.reference}/cancel`, {
      method: "POST",
      userId: "attendee-1",
    });
    assert.equal(cancelled.body.status, "cancelled");
    assert.equal((await repository.getTier(tierResult.body.id)).sold, 0);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("API validates input and requires the caller identity", async () => {
  const server = createServer();
  const port = await listen(server);
  try {
    const missingIdentity = await request(port, "/api/events", {
      method: "POST",
      body: { title: "Show", city: "Lagos", venue: "Hall", startsAt: "2027-01-05" },
    });
    assert.equal(missingIdentity.status, 401);
    assert.equal(missingIdentity.body.error.code, "UNAUTHENTICATED");

    const invalidEvent = await request(port, "/api/events", {
      method: "POST",
      userId: "organizer-1",
      body: { title: "", city: "Lagos", venue: "Hall", startsAt: "2027-01-05" },
    });
    assert.equal(invalidEvent.status, 400);
    assert.equal(invalidEvent.body.error.code, "VALIDATION");

    const badSearch = await request(port, "/api/events?maxPriceCents=4.5");
    assert.equal(badSearch.status, 400);
    assert.equal(badSearch.body.error.code, "VALIDATION");

    const unknown = await request(port, "/api/events/missing/publish", {
      method: "POST",
      userId: "organizer-1",
    });
    assert.equal(unknown.status, 404);
    assert.equal(unknown.body.error.code, "NOT_FOUND");

    const unsupportedMethod = await request(port, "/not-a-route", {
      method: "POST",
    });
    assert.equal(unsupportedMethod.status, 404);
    assert.equal(unsupportedMethod.body.error.code, "NOT_FOUND");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
