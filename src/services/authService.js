import { DomainError } from "../domain/errors.js";
import { newId } from "../domain/ids.js";
import { hashPassword, verifyPassword } from "../lib/password.js";
import { signToken } from "../lib/token.js";


function fail(code, message, statusCode) {
  const error = new DomainError(code, message);
  error.statusCode = statusCode;
  throw error;
}

function publicUser(user) {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
  };
}

export function createAuthService(repository, options = {}) {
  if (!repository) {
    throw new TypeError("An authentication repository is required");
  }

  const tokenOptions = {
    secret: options.secret,
    expiresInSeconds: options.expiresInSeconds ?? 3600,
  };

  return {
    async signup(input) {
      if (!input || typeof input !== "object" || Array.isArray(input)) {
        fail("VALIDATION", "A signup request object is required", 400);
      }

      const name = typeof input.name === "string" ? input.name.trim() : "";
      const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
      const password = input.password;
      const role = "attendee";

      if (!name) fail("VALIDATION", "Name is required", 400);
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        fail("VALIDATION", "A valid email address is required", 400);
      }
      if (typeof password !== "string" || password.length < 8) {
        fail("VALIDATION", "Password must be at least 8 characters", 400);
      }
    
      if (await repository.getUserByEmail(email)) {
        fail("EMAIL_TAKEN", "An account with this email already exists", 409);
      }

      const user = await repository.createUser({
        id: newId(),
        name,
        email,
        passwordHash: await hashPassword(password),
        role,
      });

      const token = signToken(
        { sub: user.id, role: user.role },
        tokenOptions,
      );

      return { user: publicUser(user), token };
    },

    async login(input) {
      const email = typeof input?.email === "string"
        ? input.email.trim().toLowerCase()
        : "";
      const password = input?.password;

      const user = await repository.getUserByEmail(email);

      if (!user || !(await verifyPassword(password, user.passwordHash))) {
        fail("INVALID_CREDENTIALS", "Email or password is incorrect", 401);
      }

      const token = signToken(
        { sub: user.id, role: user.role },
        tokenOptions,
      );

      return { user: publicUser(user), token };
    },

    async getCurrentUser(userId) {
      const user = await repository.getUserById(userId);

      if (!user) {
        fail("UNAUTHENTICATED", "User account was not found", 401);
      }

      return publicUser(user);
    },
  };
}

export default createAuthService;