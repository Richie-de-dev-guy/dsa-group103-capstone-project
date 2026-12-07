
import {
  createHmac,
  timingSafeEqual,
} from "node:crypto";

function getSecret(secret) {
  const value = secret ?? process.env.AUTH_TOKEN_SECRET;

  if (typeof value !== "string" || value.length < 32) {
    throw new Error("AUTH_TOKEN_SECRET must contain at least 32 characters");
  }

  return value;
}

function encode(value) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function createSignature(input, secret) {
  return createHmac("sha256", secret)
    .update(input)
    .digest();
}

export function signToken(payload, options = {}) {
  const secret = getSecret(options.secret);
  const expiresInSeconds = options.expiresInSeconds ?? 3600;

  if (
    !Number.isInteger(expiresInSeconds) ||
    expiresInSeconds <= 0
  ) {
    throw new TypeError("Token expiry must be a positive integer");
  }

  if (!payload || typeof payload !== "object" || Array.isArray(payload)) {
    throw new TypeError("Token payload must be an object");
  }

  const now = Math.floor(Date.now() / 1000);

  const header = encode({
    alg: "HS256",
    typ: "JWT",
  });

  const body = encode({
    ...payload,
    iat: now,
    exp: now + expiresInSeconds,
  });

  const unsignedToken = `${header}.${body}`;
  const signature = createSignature(unsignedToken, secret).toString("base64url");

  return `${unsignedToken}.${signature}`;
}

export function verifyToken(token, options = {}) {
  const secret = getSecret(options.secret);

  try {
    if (typeof token !== "string") {
      throw new Error();
    }

    const parts = token.split(".");

    if (parts.length !== 3) {
      throw new Error();
    }

    const [encodedHeader, encodedPayload, encodedSignature] = parts;

    const header = JSON.parse(
      Buffer.from(encodedHeader, "base64url").toString("utf8"),
    );

    if (header.alg !== "HS256" || header.typ !== "JWT") {
      throw new Error();
    }

    const expectedSignature = createSignature(
      `${encodedHeader}.${encodedPayload}`,
      secret,
    );

    const actualSignature = Buffer.from(encodedSignature, "base64url");

    // Reject non-canonical Base64URL signatures.
    if (actualSignature.toString("base64url") !== encodedSignature) {
      throw new Error();
    }

    if (
      actualSignature.length !== expectedSignature.length ||
      !timingSafeEqual(actualSignature, expectedSignature)
    ) {
      throw new Error();
    }

    const payload = JSON.parse(
      Buffer.from(encodedPayload, "base64url").toString("utf8"),
    );

    const now = Math.floor(Date.now() / 1000);

    if (
      !payload ||
      typeof payload !== "object" ||
      !Number.isInteger(payload.exp) ||
      payload.exp <= now
    ) {
      throw new Error();
    }

    return payload;
  } catch {
    const error = new Error("Authentication token is invalid or expired");
    error.code = "UNAUTHENTICATED";
    error.statusCode = 401;
    throw error;
  }
}
