import { createHmac, timingSafeEqual } from "node:crypto";
import { DomainError } from "../domain/errors.js";

const TOKEN_PURPOSE = "event-ticket-v1";

function getSecret(secret, authSecret) {
  const value = secret ?? process.env.TICKET_TOKEN_SECRET;
  const loginSecret = authSecret ?? process.env.AUTH_TOKEN_SECRET;

  if (typeof value !== "string" || value.length < 32) {
    throw new Error("TICKET_TOKEN_SECRET must contain at least 32 characters");
  }
  if (typeof loginSecret === "string" && value === loginSecret) {
    throw new Error("TICKET_TOKEN_SECRET must differ from AUTH_TOKEN_SECRET");
  }
  return value;
}

function encode(value) {
  return Buffer.from(value).toString("base64url");
}

function signature(payloadPart, secret) {
  return createHmac("sha256", secret)
    .update(`${TOKEN_PURPOSE}.${payloadPart}`)
    .digest();
}

export function signTicketToken(bookingReference, options = {}) {
  if (typeof bookingReference !== "string" || bookingReference.trim() === "") {
    throw new TypeError("A booking reference is required");
  }
  const secret = getSecret(options.secret, options.authSecret);
  const issuedAt = options.issuedAt ?? Math.floor(Date.now() / 1000);
  if (!Number.isSafeInteger(issuedAt) || issuedAt < 0) {
    throw new TypeError("issuedAt must be a non-negative whole number");
  }

  const payload = JSON.stringify({
    bookingReference: bookingReference.trim(),
    issuedAt,
  });
  const payloadPart = encode(payload);
  return `${payloadPart}.${signature(payloadPart, secret).toString("base64url")}`;
}

export function verifyTicketToken(token, options = {}) {
  const secret = getSecret(options.secret, options.authSecret);
  try {
    if (typeof token !== "string") throw new Error();
    const parts = token.split(".");
    if (parts.length !== 2) throw new Error();
    const [payloadPart, signaturePart] = parts;
    const providedSignature = Buffer.from(signaturePart, "base64url");
    if (providedSignature.toString("base64url") !== signaturePart) throw new Error();

    const expectedSignature = signature(payloadPart, secret);
    if (providedSignature.length !== expectedSignature.length ||
        !timingSafeEqual(providedSignature, expectedSignature)) {
      throw new Error();
    }

    const decodedPayload = Buffer.from(payloadPart, "base64url");
    if (decodedPayload.toString("base64url") !== payloadPart) throw new Error();
    const payload = JSON.parse(decodedPayload.toString("utf8"));
    const keys = Object.keys(payload ?? {}).sort();
    if (keys.length !== 2 ||
        keys[0] !== "bookingReference" ||
        keys[1] !== "issuedAt" ||
        typeof payload.bookingReference !== "string" ||
        payload.bookingReference.trim() === "" ||
        !Number.isSafeInteger(payload.issuedAt) ||
        payload.issuedAt < 0) {
      throw new Error();
    }
    return payload;
  } catch {
    throw new DomainError("INVALID", "Ticket code is invalid");
  }
}

export default { signTicketToken, verifyTicketToken };
