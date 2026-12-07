export function createRateLimiter({
  limit = 10,
  windowMs = 60_000,
  now = () => Date.now(),
} = {}) {
  if (!Number.isSafeInteger(limit) || limit < 1 ||
      !Number.isSafeInteger(windowMs) || windowMs < 1 ||
      typeof now !== "function") {
    throw new TypeError("A positive limit, windowMs and clock function are required");
  }

  const attempts = new Map();

  return {
    consume(key) {
      if (typeof key !== "string" || key === "") {
        throw new TypeError("A rate-limit key is required");
      }

      const currentTime = now();
      const record = attempts.get(key);
      if (!record || record.resetAt <= currentTime) {
        const nextRecord = { count: 1, resetAt: currentTime + windowMs };
        attempts.set(key, nextRecord);
        return {
          allowed: true,
          remaining: limit - 1,
          retryAfterMs: 0,
        };
      }

      if (record.count >= limit) {
        return {
          allowed: false,
          remaining: 0,
          retryAfterMs: Math.max(0, record.resetAt - currentTime),
        };
      }

      record.count += 1;
      return {
        allowed: true,
        remaining: limit - record.count,
        retryAfterMs: 0,
      };
    },
  };
}

export default createRateLimiter;
