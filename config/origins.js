function splitList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Collect the frontend origins that are allowed to call this API.
 *
 * `CLIENT_URL` may contain a single origin or a comma-separated list. Extra
 * origins (preview deployments, custom domains) can be provided through
 * `FRONTEND_URL` and `TRUSTED_ORIGINS`.
 */
export function getTrustedOrigins() {
  const origins = [
    process.env.CLIENT_URL,
    process.env.FRONTEND_URL,
    process.env.TRUSTED_ORIGINS,
  ].flatMap(splitList);

  if (process.env.NODE_ENV !== "production") {
    origins.push("http://localhost:3000");
  }

  return [...new Set(origins)];
}
