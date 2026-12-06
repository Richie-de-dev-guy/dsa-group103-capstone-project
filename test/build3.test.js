import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { DomainError } from "../src/domain/errors.js";
import {
  states,
  allowedTransitions,
  canTransition,
  assertTransition,
} from "../src/domain/bookingStateMachine.js";
import { Router } from "../src/http/router.js";
import { createApp } from "../src/http/app.js";
import { getPort } from "../src/config.js";

test("booking state machine allows every allowed move", () => {
  for (const [from, destinations] of Object.entries(allowedTransitions)) {
    for (const to of destinations) {
      assert.equal(canTransition(from, to), true);
      assert.equal(assertTransition(from, to), true);
    }
  }
});

test("booking state machine rejects every illegal move", () => {
  for (const from of Object.values(states)) {
    for (const to of Object.values(states)) {
      if (!allowedTransitions[from].includes(to)) {
        assert.equal(canTransition(from, to), false);
        assert.throws(
          () => assertTransition(from, to),
          (error) =>
            error instanceof DomainError &&
            error.code === "INVALID_TRANSITION",
        );
      }
    }
  }
});

test("router matches methods, exact paths and params", () => {
  const router = new Router();
  router.get("/events/:eventId", () => "event");

  assert.equal(router.match("POST", "/events/42"), null);
  assert.equal(router.match("GET", "/events"), null);
  const match = router.match("GET", "/events/42");
  assert.equal(match.params.eventId, "42");
  assert.equal(match.handler(), "event");
});

test("router supports a registered health route", () => {
  const router = new Router();
  router.get("/health", () => ({ status: "ok" }));
  assert.deepEqual(router.match("GET", "/health").handler(), { status: "ok" });
});

function listen(server) {
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve(server.address().port));
  });
}

function request(port, pathname, options = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: "127.0.0.1",
      port,
      path: pathname,
      method: options.method ?? "GET",
      headers: options.headers,
    }, (res) => {
      let raw = "";
      res.setEncoding("utf8");
      res.on("data", (chunk) => {
        raw += chunk;
      });
      res.on("end", () => {
        resolve({ status: res.statusCode, headers: res.headers, raw });
      });
    });
    req.on("error", reject);
    if (options.body !== undefined) {
      req.end(options.body);
    } else {
      req.end();
    }
  });
}

test("real HTTP /health returns JSON and unknown API paths use the error shape", async () => {
  const server = createApp();
  const port = await listen(server);
  try {
    const health = await request(port, "/health");
    assert.equal(health.status, 200);
    assert.deepEqual(JSON.parse(health.raw), { status: "ok" });

    const missing = await request(port, "/api/not-a-route");
    assert.equal(missing.status, 404);
    assert.deepEqual(JSON.parse(missing.raw), {
      error: { code: "NOT_FOUND", message: "Unknown API path" },
    });
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("bad JSON is a 400 with the standard error shape", async () => {
  const server = createApp();
  const port = await listen(server);
  try {
    const response = await request(port, "/api/test", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{",
    });
    assert.equal(response.status, 400);
    const body = JSON.parse(response.raw);
    assert.deepEqual(Object.keys(body), ["error"]);
    assert.equal(body.error.code, "BAD_JSON");
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("static files are served but encoded traversal is rejected", async () => {
  const publicDir = await mkdtemp(path.join(os.tmpdir(), "ticketing-public-"));
  await writeFile(path.join(publicDir, "hello.txt"), "hello");
  const server = createApp({ publicDir });
  const port = await listen(server);
  try {
    const file = await request(port, "/hello.txt");
    assert.equal(file.status, 200);
    assert.equal(file.raw, "hello");

    const escaped = await request(port, "/%2e%2e/package.json");
    assert.equal(escaped.status, 404);
    assert.equal(JSON.parse(escaped.raw).error.code, "NOT_FOUND");
  } finally {
    await new Promise((resolve) => server.close(resolve));
    await rm(publicDir, { recursive: true, force: true });
  }
});

test("config defaults the port and accepts valid environment ports", () => {
  assert.equal(getPort({}), 3000);
  assert.equal(getPort({ PORT: "8080" }), 8080);
  assert.equal(getPort({ PORT: "invalid" }), 3000);
});
