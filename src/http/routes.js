
import { Router } from "./router.js";
import { requireUser, requireRole } from "./guards.js";

export function createApiRouter({ eventService, bookingService, authService, waitlistService }) {
  const router = new Router();

  router.get("/health", () => ({ status: "ok" }));

  // Authentication
  router.post("/api/auth/signup", async (_request, response, _params, body) => {
    response.statusCode = 201;
    return authService.signup(body);
  });

  router.post("/api/auth/login", (_request, _response, _params, body) =>
    authService.login(body));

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

  return router;
}

export default createApiRouter;
