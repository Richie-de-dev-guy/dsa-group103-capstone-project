
import { pathToFileURL } from "node:url";
import path from "node:path";
import { createApp } from "./http/app.js";
import { loadConfig } from "./config.js";
import { createSQLiteRepository } from "./repositories/sqlite.js";
import { createEventService } from "./services/eventService.js";
import { createBookingService } from "./services/bookingService.js";
import { createAuthService } from "./services/authService.js";
import { createMockPaymentGateway } from "./lib/mockPaymentGateway.js";
import { createApiRouter } from "./http/routes.js";

export function createServer(options = {}) {
  const repository = options.repository ?? createSQLiteRepository({
    filename: options.databasePath,
  });

  const paymentGateway =
    options.paymentGateway ?? createMockPaymentGateway();

  const eventService =
    options.eventService ?? createEventService(repository);

  const bookingService =
    options.bookingService ??
    createBookingService(repository, paymentGateway);

  const authService =
    options.authService ??
    createAuthService(repository, {
      secret: options.authSecret,
      expiresInSeconds: options.tokenExpiresInSeconds,
    });

  const router =
    options.router ??
    createApiRouter({
      eventService,
      bookingService,
      authService,
    });

  return createApp({ router });
}

export function startServer(options = {}) {
  const port = options.port ?? loadConfig().port;
  const host = options.host ?? "0.0.0.0";
  const app = options.app ?? createServer(options);

  app.listen(port, host, () => {
    console.log(`Event Ticketing API running at http://${host}:${port}`);
  });

  return app;
}

const entryPath = process.argv[1]
  ? path.resolve(process.argv[1])
  : "";

if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  startServer();
}
