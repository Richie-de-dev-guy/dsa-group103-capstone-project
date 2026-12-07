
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
import { createClock } from "./lib/clock.js";
import { createWaitlistService } from "./services/waitlistService.js";
import { runMaintenance } from "./jobs/maintenance.js";
import { createCheckinService } from "./services/checkinService.js";

export function createServer(options = {}) {
  const repository = options.repository ?? createSQLiteRepository({
    filename: options.databasePath,
  });

  const paymentGateway =
    options.paymentGateway ?? createMockPaymentGateway();
  const clock = options.clock ?? createClock();

  const eventService =
    options.eventService ?? createEventService(repository);

  const bookingService =
    options.bookingService ??
    createBookingService(repository, paymentGateway, {
      clock,
      holdTimeMs: options.holdTimeMs,
      offerTimeMs: options.offerTimeMs,
    });

  const waitlistService =
    options.waitlistService ??
    createWaitlistService(repository, {
      clock,
      offerTimeMs: options.offerTimeMs,
    });

  const checkinService =
    options.checkinService ??
    createCheckinService(repository, {
      secret: options.ticketTokenSecret,
      authSecret: options.authSecret,
      clock,
    });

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
      waitlistService,
      checkinService,
    });

  const app = createApp({ router });
  app.ticketingRepository = repository;
  app.ticketingClock = clock;
  app.waitlistService = waitlistService;
  app.checkinService = checkinService;
  return app;
}

export function startServer(options = {}) {
  const port = options.port ?? loadConfig().port;
  const host = options.host ?? "0.0.0.0";
  const app = options.app ?? createServer(options);

  app.listen(port, host, () => {
    console.log(`Event Ticketing API running at http://${host}:${port}`);
  });
  const maintenanceInterval = setInterval(() => {
    runMaintenance({
      repository: app.ticketingRepository,
      clock: app.ticketingClock,
    }).catch((error) => console.error("Maintenance job failed:", error));
  }, options.maintenanceIntervalMs ?? 30 * 1000);
  maintenanceInterval.unref();
  app.once("close", () => clearInterval(maintenanceInterval));

  return app;
}

const entryPath = process.argv[1]
  ? path.resolve(process.argv[1])
  : "";

if (entryPath && import.meta.url === pathToFileURL(entryPath).href) {
  startServer();
}
