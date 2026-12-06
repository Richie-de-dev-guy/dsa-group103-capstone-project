import http from "node:http";
import { readFile, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { Router } from "./router.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const defaultPublicDir = path.join(projectRoot, "public");

const mimeTypes = new Map([
  [".html", "text/html; charset=utf-8"],
  [".css", "text/css; charset=utf-8"],
  [".js", "text/javascript; charset=utf-8"],
  [".json", "application/json; charset=utf-8"],
  [".txt", "text/plain; charset=utf-8"],
  [".svg", "image/svg+xml"],
  [".png", "image/png"],
  [".jpg", "image/jpeg"],
  [".jpeg", "image/jpeg"],
  [".ico", "image/x-icon"],
]);

function sendJson(response, statusCode, body) {
  const payload = JSON.stringify(body);
  response.statusCode = statusCode;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.setHeader("Content-Length", Buffer.byteLength(payload));
  response.end(payload);
}

function sendError(response, statusCode, code, message) {
  sendJson(response, statusCode, { error: { code, message } });
}

async function readJsonBody(request) {
  let raw = "";
  for await (const chunk of request) {
    raw += chunk;
  }
  if (raw.trim() === "") {
    return {};
  }
  try {
    return JSON.parse(raw);
  } catch {
    const error = new Error("Request body contains invalid JSON");
    error.code = "BAD_JSON";
    error.statusCode = 400;
    throw error;
  }
}

function publicCandidate(publicDir, pathname) {
  let decoded;
  try {
    decoded = decodeURIComponent(pathname);
  } catch {
    return null;
  }

  const relative = decoded.replace(/^\/+/, "");
  if (relative.includes("\0")) {
    return null;
  }
  const root = path.resolve(publicDir);
  const candidate = path.resolve(root, relative || "index.html");
  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
    return null;
  }
  return candidate;
}

async function serveStatic(request, response, publicDir) {
  if (request.method !== "GET" && request.method !== "HEAD") {
    return false;
  }

  let pathname;
  try {
    pathname = new URL(request.url ?? "/", "http://localhost").pathname;
  } catch {
    sendError(response, 400, "BAD_REQUEST", "Invalid request path");
    return true;
  }

  const candidate = publicCandidate(publicDir, pathname);
  if (!candidate) {
    sendError(response, 404, "NOT_FOUND", "File not found");
    return true;
  }

  try {
    const fileStats = await stat(candidate);
    const filePath = fileStats.isDirectory() ? path.join(candidate, "index.html") : candidate;
    const realPublicDir = await realpath(path.resolve(publicDir)).catch(() => path.resolve(publicDir));
    const realFilePath = await realpath(filePath);
    if (realFilePath !== realPublicDir &&
        !realFilePath.startsWith(`${realPublicDir}${path.sep}`)) {
      sendError(response, 404, "NOT_FOUND", "File not found");
      return true;
    }

    const data = await readFile(filePath);
    const extension = path.extname(filePath).toLowerCase();
    response.statusCode = 200;
    response.setHeader("Content-Type", mimeTypes.get(extension) ?? "application/octet-stream");
    response.setHeader("Content-Length", Buffer.byteLength(data));
    response.end(request.method === "HEAD" ? undefined : data);
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") {
      sendError(response, 404, "NOT_FOUND", "File not found");
    } else {
      sendError(response, 500, "INTERNAL_ERROR", "An unexpected error occurred");
    }
  }
  return true;
}

export function createApp(options = {}) {
  const publicDir = path.resolve(options.publicDir ?? defaultPublicDir);
  const router = options.router instanceof Router ? options.router : new Router();

  if (!options.router) {
    router.get("/health", (_request, _response, _params) => ({
      status: "ok",
    }));
  }

  return http.createServer(async (request, response) => {
    try {
      const url = new URL(request.url ?? "/", "http://localhost");
      if (
        (url.pathname === "/api" || url.pathname.startsWith("/api/")) &&
        ["POST", "PUT", "PATCH", "DELETE"].includes(request.method ?? "") &&
        request.headers["content-type"]?.includes("application/json")
      ) {
        request._jsonBody = await readJsonBody(request);
      }
      const route = router.match(request.method ?? "GET", url.pathname);

      if (route) {
        let body;
        if (["POST", "PUT", "PATCH", "DELETE"].includes(request.method ?? "")) {
          if (request._jsonBody !== undefined) {
            body = request._jsonBody;
          } else if (!request.headers["content-type"]?.includes("application/json")) {
            body = {};
          } else {
            body = await readJsonBody(request);
          }
        }
        const result = await route.handler(request, response, route.params, body);
        if (!response.writableEnded) {
          if (result === undefined) {
            response.end();
          } else if (typeof result === "object") {
            sendJson(response, response.statusCode || 200, result);
          } else {
            response.setHeader("Content-Type", "text/plain; charset=utf-8");
            response.end(String(result));
          }
        }
        return;
      }

      if (url.pathname === "/api" || url.pathname.startsWith("/api/")) {
        sendError(response, 404, "NOT_FOUND", "Unknown API path");
        return;
      }

      const served = await serveStatic(request, response, publicDir);
      if (!served) {
        sendError(response, 404, "NOT_FOUND", "Route not found");
      }
    } catch (error) {
      if (error.code === "BAD_JSON" && error.statusCode === 400) {
        sendError(response, 400, "BAD_JSON", "Request body contains invalid JSON");
        return;
      }
      if (error instanceof Error && typeof error.code === "string" && typeof error.message === "string") {
        const statusCode = Number.isInteger(error.statusCode)
          ? error.statusCode
          : error.code === "NOT_FOUND"
            ? 404
            : ["VALIDATION", "INVALID_TRANSITION", "ALREADY_CANCELLED", "INVALID_STATE", "SOLD_OUT"].includes(error.code)
              ? 400
              : error.code === "CONFLICT"
                ? 409
                  : error.code === "UNAUTHENTICATED"
                    ? 401
                    : error.code === "FORBIDDEN"
                      ? 403
                      : error.code === "PAYMENT_DECLINED"
                        ? 402
                : 500;
        const code = statusCode >= 500 ? "INTERNAL_ERROR" : error.code;
        sendError(response, statusCode, code, statusCode >= 500 ? "An unexpected error occurred" : error.message);
        return;
      }
      sendError(response, 500, "INTERNAL_ERROR", "An unexpected error occurred");
    }
  });
}

export const createServer = createApp;
export default createApp;
