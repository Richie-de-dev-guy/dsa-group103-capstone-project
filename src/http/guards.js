import { DomainError } from "../domain/errors.js";
import { verifyToken } from "../lib/token.js";

function unauthenticated() {
  const error = new DomainError("UNAUTHENTICATED", "A valid bearer token is required");
  error.statusCode = 401;
  throw error;
}

export function requireUser(request) {
  const authorization = request.headers.authorization;

  if (typeof authorization !== "string" || !authorization.startsWith("Bearer ")) {
    unauthenticated();
  }

  const token = authorization.slice(7).trim();

  if (!token) unauthenticated();

  try {
    const payload = verifyToken(token);

    if (typeof payload.sub !== "string" || !payload.sub ||
        typeof payload.role !== "string") {
      unauthenticated();
    }

    return { id: payload.sub, role: payload.role };
  } catch {
    unauthenticated();
  }
}

export function requireRole(user, ...roles) {
  if (!user || !roles.includes(user.role)) {
    const error = new DomainError("FORBIDDEN", "You do not have permission to perform this action");
    error.statusCode = 403;
    throw error;
  }

  return user;
}