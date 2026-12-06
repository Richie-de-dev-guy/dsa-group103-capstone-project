import { Router } from "./router.js";

function userId(request) {
  return request.headers["x-user-id"];
}

export function createApiRouter({ eventService, bookingService }) {
  const router = new Router();

  router.get("/health", () => ({ status: "ok" }));
  router.post("/api/events", async (request, response, _params, body) => {
    response.statusCode = 201;
    return eventService.create(body, userId(request));
  });
  router.post("/api/events/:id/tiers", async (request, response, params, body) => {
    response.statusCode = 201;
    return eventService.addTier(params.id, body, userId(request));
  });
  router.post("/api/events/:id/publish", async (request, _response, params) =>
    eventService.publish(params.id, userId(request)));
  router.post("/api/events/:id/unpublish", async (request, _response, params) =>
    eventService.unpublish(params.id, userId(request)));
  router.get("/api/events", (request) =>
    eventService.search(Object.fromEntries(new URL(request.url, "http://localhost").searchParams)));
  router.post("/api/bookings", async (request, response, _params, body) => {
    response.statusCode = 201;
    return bookingService.book(body, userId(request));
  });
  router.post("/api/bookings/:reference/pay", (request, _response, params, body) =>
    bookingService.pay(params.reference, userId(request), { decline: body?.decline }));
  router.post("/api/bookings/:reference/cancel", (request, _response, params) =>
    bookingService.cancel(params.reference, userId(request)));

  return router;
}
