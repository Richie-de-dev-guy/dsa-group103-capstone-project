
import { Router } from "./router.js";
import { requireUser, requireRole } from "./guards.js";
import { DomainError } from "../domain/errors.js";
import { createRateLimiter } from "../lib/rateLimit.js";

function enforceRateLimit(limiter, request, response) {
  const result = limiter.consume(request.socket?.remoteAddress ?? "unknown");
  if (result.allowed) return;
  response.setHeader("Retry-After", String(Math.ceil(result.retryAfterMs / 1000)));
  const error = new DomainError("RATE_LIMITED", "Too many attempts. Try again later.");
  error.statusCode = 429;
  throw error;
}

export function createApiRouter({
  eventService,
  bookingService,
  authService,
  waitlistService,
  checkinService,
  loginLimiter = createRateLimiter({ limit: 5, windowMs: 15 * 60 * 1000 }),
  checkinLimiter = createRateLimiter({ limit: 30, windowMs: 60 * 1000 }),
}) {
  const router = new Router();

  router.get("/health", () => ({ status: "ok" }));

  // Authentication
  router.post("/api/auth/signup", async (_request, response, _params, body) => {
    response.statusCode = 201;
    return authService.signup(body);
  });

  router.post("/api/auth/login", (request, response, _params, body) => {
    enforceRateLimit(loginLimiter, request, response);
    return authService.login(body);
  });

  router.get("/api/auth/me", async (request) => {
    const user = requireUser(request);
    return authService.getCurrentUser(user.id);
  });

  // Public event discovery
  router.get("/api/events", (request) =>
    eventService.search(
      Object.fromEntries(new URL(request.url, "http://localhost").searchParams),
    ));
  router.get("/api/events/:id", (request, _response, params) => {
    if (typeof eventService.get !== "function") {
      throw new Error("Event detail service is not configured");
    }
    return eventService.get(params.id);
  });

  // Organizer-only event management
  router.get("/api/organizer/events", (request) => {
    const user = requireRole(requireUser(request), "organizer");
    return eventService.listForOrganizer(user.id);
  });

  router.post("/api/events", async (request, response, _params, body) => {
    const user = requireRole(requireUser(request), "organizer");
    response.statusCode = 201;
    return eventService.create(body, user.id);
  });

  router.post("/api/events/:id/tiers", async (request, response, params, body) => {
    const user = requireRole(requireUser(request), "organizer");
    response.statusCode = 201;
    return eventService.addTier(params.id, body, user.id);
  });

  router.post("/api/events/:id/publish", (request, _response, params) => {
    const user = requireRole(requireUser(request), "organizer");
    return eventService.publish(params.id, user.id);
  });

  router.post("/api/events/:id/unpublish", (request, _response, params) => {
    const user = requireRole(requireUser(request), "organizer");
    return eventService.unpublish(params.id, user.id);
  });

  // Attendee-only booking actions
  router.post("/api/bookings", async (request, response, _params, body) => {
    const user = requireRole(requireUser(request), "attendee");
    response.statusCode = 201;
    return bookingService.book(body, user.id);
  });

  router.get("/api/bookings", (request) => {
    const user = requireRole(requireUser(request), "attendee");
    return bookingService.listMine(user.id);
  });

  router.get("/api/bookings/:reference", (request, _response, params) => {
    const user = requireRole(requireUser(request), "attendee");
    return bookingService.getMine(params.reference, user.id);
  });

  router.post("/api/bookings/:reference/pay", (request, _response, params, body) => {
    const user = requireRole(requireUser(request), "attendee");
    return bookingService.pay(params.reference, user.id, {
      decline: body?.decline,
    });
  });

  router.post("/api/bookings/:reference/cancel", (request, _response, params) => {
    const user = requireRole(requireUser(request), "attendee");
    return bookingService.cancel(params.reference, user.id);
  });

  router.get("/api/bookings/:reference/ticket-code", async (request, _response, params) => {
    const user = requireRole(requireUser(request), "attendee");
    const booking = await bookingService.getMine(params.reference, user.id);
    if (!checkinService) throw new Error("Check-in service is not configured");
    return { code: checkinService.issueTicketToken(booking) };
  });

  router.get("/api/bookings/:reference/refund-preview", (request, _response, params) => {
    const user = requireRole(requireUser(request), "attendee");
    if (typeof bookingService.getRefundPreview !== "function") {
      return { refundCents: 0 };
    }
    return bookingService.getRefundPreview(params.reference, user.id);
  });

  router.post("/api/waitlist", async (request, response, _params, body) => {
    const user = requireRole(requireUser(request), "attendee");
    response.statusCode = 201;
    if (!waitlistService) {
      throw new Error("Waitlist service is not configured");
    }
    return waitlistService.join(body, user.id);
  });

  router.post("/api/waitlist/offers/:offerId/accept", (request, _response, params) => {
    const user = requireRole(requireUser(request), "attendee");
    if (!waitlistService) {
      throw new Error("Waitlist service is not configured");
    }
    return waitlistService.accept(params.offerId, user.id);
  });

  router.get("/api/waitlist/offers", (request) => {
    const user = requireRole(requireUser(request), "attendee");
    if (!waitlistService) throw new Error("Waitlist service is not configured");
    return waitlistService.listMine(user.id);
  });

  router.post("/api/checkin", async (request, _response, _params, body) => {
    enforceRateLimit(checkinLimiter, request, _response);
    const user = requireRole(requireUser(request), "staff");
    if (!checkinService) throw new Error("Check-in service is not configured");
    return checkinService.checkIn(body?.code, body?.eventId);
  });

  return router;
}

export default createApiRouter;
