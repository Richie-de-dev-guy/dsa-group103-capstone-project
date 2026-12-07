
import test from "node:test";
import assert from "node:assert/strict";
import {
  hashPassword,
  verifyPassword,
} from "../src/lib/password.js";
import {
  signToken,
  verifyToken,
} from "../src/lib/token.js";

const secret = "test-secret-key-that-is-at-least-32-characters-long";

test("password hashing produces different salted hashes", async () => {
  const first = await hashPassword("password123");
  const second = await hashPassword("password123");

  assert.notEqual(first, second);
  assert.equal(await verifyPassword("password123", first), true);
  assert.equal(await verifyPassword("wrong-password", first), false);
});

test("password verification rejects malformed hashes", async () => {
  assert.equal(await verifyPassword("password123", "invalid-hash"), false);
});

test("token signing and verification work", () => {
  const token = signToken(
    { id: "user-1", role: "attendee" },
    { secret },
  );

  const payload = verifyToken(token, { secret });

  assert.equal(payload.id, "user-1");
  assert.equal(payload.role, "attendee");
});

test("token verification rejects edited tokens", () => {
  const token = signToken(
    { id: "user-1", role: "attendee" },
    { secret },
  );

  assert.throws(
    () => verifyToken(`${token.slice(0, -1)}x`, { secret }),
    { code: "UNAUTHENTICATED" },
  );
});

test("token verification rejects expired tokens", () => {
  const token = signToken(
    { id: "user-1", role: "attendee" },
    { secret, expiresInSeconds: 1 },
  );

  const originalNow = Date.now;
  Date.now = () => originalNow() + 2000;

  try {
    assert.throws(
      () => verifyToken(token, { secret }),
      { code: "UNAUTHENTICATED" },
    );
  } finally {
    Date.now = originalNow;
  }
});
