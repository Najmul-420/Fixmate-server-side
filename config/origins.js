function splitList(value) {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

/**
 * Normalize a configured origin. Wildcard patterns (for example
 * `https://*.vercel.app`) are kept verbatim because Better Auth and our own
 * matcher understand them; everything else is reduced to its origin.
 */
function normalizeOrigin(value) {
  const raw = String(value || "").trim();
  if (!raw) return null;
  if (raw.includes("*")) return raw;

  try {
    const url = new URL(raw);
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return url.origin;
  } catch {
    return null;
  }
}

// The canonical production frontend. Kept as a default so the deployment keeps
// working even if CLIENT_URL is missing or stale in the Vercel dashboard.
const DEFAULT_PRODUCTION_ORIGINS = [
  "https://fixmate-client-murex-gamma.vercel.app",
];

// All FixMate client preview/branch deployments follow this pattern, e.g.
// https://fixmate-client-f2yztb4yt-najmul6.vercel.app
// https://fixmate-client-git-branch-najmul6.vercel.app
//
// Scoping the wildcard to `fixmate-client-*` covers every preview of this app
// without trusting unrelated `*.vercel.app` projects. Add a broader pattern via
// TRUSTED_ORIGINS if a custom preview domain is ever needed.
const DEFAULT_PREVIEW_PATTERNS = [
  "https://fixmate-client-*.vercel.app",
  "https://fixmate-client.vercel.app",
];

function wildcardToRegExp(pattern) {
  const escaped = pattern
    .replace(/[.+?^${}()|[\]\\]/g, "\\$&")
    .replace(/\*/g, ".*");
  return new RegExp(`^${escaped}$`, "i");
}

/**
 * Collect every frontend origin that may call this API.
 *
 * Sources:
 * - `CLIENT_URL`, `FRONTEND_URL`, `TRUSTED_ORIGINS` (comma-separated)
 * - the canonical production frontend and `fixmate-client-*` previews
 * - the backend's own deployed origin
 * - local development origins
 */
export function getTrustedOrigins() {
  const configured = [
    process.env.CLIENT_URL,
    process.env.FRONTEND_URL,
    process.env.TRUSTED_ORIGINS,
    process.env.NEXT_PUBLIC_APP_URL,
    process.env.BETTER_AUTH_URL,
    process.env.VERCEL_PROJECT_PRODUCTION_URL
      ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
      : undefined,
    process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : undefined,
  ]
    .flatMap(splitList)
    .map(normalizeOrigin)
    .filter(Boolean);

  const origins = [
    ...DEFAULT_PRODUCTION_ORIGINS,
    ...DEFAULT_PREVIEW_PATTERNS,
    ...configured,
    "http://localhost:3000",
    "http://127.0.0.1:3000",
  ];

  return [...new Set(origins)];
}

/**
 * Returns true when `origin` is explicitly allowed by the API.
 *
 * Supports exact origins and wildcard patterns such as `https://*.vercel.app`.
 */
export function isTrustedOrigin(origin) {
  const value = normalizeOrigin(origin);
  if (!value) return false;

  return getTrustedOrigins().some((entry) => {
    if (!entry.includes("*")) return entry === value;
    return wildcardToRegExp(entry).test(value);
  });
}

/**
 * Report the resolved allowlist at boot to make production misconfiguration
 * obvious in the Vercel function logs.
 */
export function logTrustedOrigins() {
  const origins = getTrustedOrigins();
  console.log(`Trusted origins (${origins.length}): ${origins.join(", ")}`);
  return origins;
}
