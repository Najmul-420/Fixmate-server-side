import { ObjectId } from "mongodb";
import { fromNodeHeaders } from "better-auth/node";
import { createRemoteJWKSet, jwtVerify } from "jose";
import { auth, betterAuthBaseURL } from "../config/auth.js";
import { getDatabase } from "../config/db.js";
import { isTrustedOrigin } from "../config/origins.js";
import { sendError } from "../utils/response.js";

const authBaseUrl = betterAuthBaseURL;

const jwksUrl = new URL("/api/auth/jwks", authBaseUrl);

const JWKS = createRemoteJWKSet(jwksUrl);

async function verifyBearerJwt(authHeader) {
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return null;
  }

  const token = authHeader.slice(7).trim();
  if (!token) return null;

  try {
    const { payload } = await jwtVerify(token, JWKS);
    const id = payload.id || payload.sub;

    if (!id) return null;

    return {
      id: String(id),
      name: payload.name ? String(payload.name) : "",
      email: payload.email ? String(payload.email) : "",
      role: payload.role ?? "customer",
    };
  } catch {
    return null;
  }
}

// Always read the current account and role from MongoDB.
async function getCurrentUser(userId) {
  const lookup = [{ id: userId }];

  if (ObjectId.isValid(userId)) {
    lookup.push({ _id: new ObjectId(userId) });
  }

  const record = await getDatabase()
    .collection("user")
    .findOne({ $or: lookup });

  if (!record) return null;

  return {
    id: record.id || String(record._id),
    name: record.name ?? "",
    email: record.email ?? "",
    role: record.role ?? "customer",
    phone: record.phone ?? "",
    area: record.area ?? "",
    bio: record.bio ?? "",
    image: record.image ?? null,
  };
}

// Authorize based on role
export function requireAuthUser(role, denialMessage = "Sign in to continue.") {
  return async (req, res, next) => {
    try {
      let userIdentity = await verifyBearerJwt(
        req.headers.authorization,
      );

      if (!userIdentity) {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
          query: { disableCookieCache: true },
        });

        if (session?.user) {
          userIdentity = {
            id: String(session.user.id),
            name: session.user.name ?? "",
            email: session.user.email ?? "",
          };
        }
      }

      if (!userIdentity) {
        return sendError(res, denialMessage, 401);
      }

      // Do not trust the role inside an old JWT or cached session.
      const currentUser = await getCurrentUser(userIdentity.id);

      if (!currentUser) {
        return sendError(res, "User account no longer exists.", 401);
      }

      if (role && currentUser.role !== role) {
        return sendError(res, denialMessage, 403);
      }

      req.authUser = currentUser;
      return next();
    } catch (error) {
      console.error("Authentication verification failed:", error);
      return sendError(res, "Authentication verification failed.", 500);
    }
  };
}

// Resource ownership check
export function requireSameOrigin(req, res, next) {
  const originHeader = req.headers.origin;

  // Requests without an Origin header are same-origin navigations or
  // server-to-server calls. Browsers always attach Origin to cross-origin
  // mutations, so nothing unsafe slips through here.
  if (!originHeader) {
    return next();
  }

  // Explicitly allowlisted frontend origins (production domain, *.vercel.app
  // previews, CLIENT_URL, localhost) are always valid, even though they differ
  // from the API host.
  if (isTrustedOrigin(originHeader)) {
    return next();
  }

  const forwardedHostHeader = req.headers["x-forwarded-host"];
  const forwardedHost = Array.isArray(forwardedHostHeader)
    ? forwardedHostHeader[0]
    : forwardedHostHeader;

  // x-forwarded-host can carry a comma-separated chain; the first entry is the
  // public host the client actually used.
  const host =
    String(forwardedHost || "")
      .split(",")[0]
      .trim() || req.headers.host;

  const forwardedProtocolHeader = req.headers["x-forwarded-proto"];
  const forwardedProtocol = Array.isArray(forwardedProtocolHeader)
    ? forwardedProtocolHeader[0]
    : forwardedProtocolHeader;
  const protocol =
    String(forwardedProtocol || "")
      .split(",")[0]
      .trim() || req.protocol;

  if (!host) {
    return sendError(res, "Request origin is not allowed.", 403);
  }

  try {
    const origin = new URL(originHeader);

    if (origin.host !== host || origin.protocol !== `${protocol}:`) {
      return sendError(res, "Request origin is not allowed.", 403);
    }
  } catch {
    return sendError(res, "Request origin is not allowed.", 403);
  }

  return next();
}

// Middleware: verifyToken (401 if missing/invalid)
export function verifyToken() {
  return async (req, res, next) => {
    try {
      let userIdentity = await verifyBearerJwt(
        req.headers.authorization,
      );

      if (!userIdentity) {
        const session = await auth.api.getSession({
          headers: fromNodeHeaders(req.headers),
          query: { disableCookieCache: true },
        });

        if (session?.user) {
          userIdentity = {
            id: String(session.user.id),
            name: session.user.name ?? "",
            email: session.user.email ?? "",
          };
        }
      }

      if (!userIdentity) {
        return sendError(res, "Sign in to continue.", 401);
      }

      const currentUser = await getCurrentUser(userIdentity.id);

      if (!currentUser) {
        return sendError(res, "User account no longer exists.", 401);
      }

      req.authUser = currentUser;
      return next();
    } catch (error) {
      console.error("Authentication verification failed:", error);
      return sendError(res, "Authentication verification failed.", 500);
    }
  };
}

// Middleware: verifyCustomer (403 if wrong role)
export function verifyCustomer() {
  return async (req, res, next) => {
    await verifyToken()(req, res, async () => {
      if (req.authUser?.role !== "customer") {
        return sendError(res, "Access denied. Customer role required.", 403);
      }
      next();
    });
  };
}

// Middleware: verifyTechnician (403 if wrong role)
export function verifyTechnician() {
  return async (req, res, next) => {
    await verifyToken()(req, res, async () => {
      if (req.authUser?.role !== "technician") {
        return sendError(res, "Access denied. Technician role required.", 403);
      }
      next();
    });
  };
}

// Middleware: verifyAdmin (403 if wrong role)
export function verifyAdmin() {
  return async (req, res, next) => {
    await verifyToken()(req, res, async () => {
      if (req.authUser?.role !== "admin") {
        return sendError(res, "Access denied. Admin role required.", 403);
      }
      next();
    });
  };
}

// Resource ownership verification for bookings
function isCustomerOwner(booking, user) {
  return (
    (Boolean(user.email) && booking.customerEmail === user.email) ||
    (Boolean(user.id) &&
      booking.customerId !== undefined &&
      String(booking.customerId) === String(user.id))
  );
}

function isAssignedTechnician(booking, user) {
  return (
    (Boolean(user.email) && booking.technicianEmail === user.email) ||
    (Boolean(user.id) &&
      booking.technicianId !== undefined &&
      String(booking.technicianId) === String(user.id))
  );
}

// Middleware: verifyResourceOwner (checks if user owns the booking being accessed)
export function verifyResourceOwner() {
  return async (req, res, next) => {
    // Only apply to booking-related routes with an ID
    if (!req.params.id) return next();

    try {
      const id = req.params.id;
      const lookup = [{ id }];

      if (ObjectId.isValid(id)) {
        lookup.push({ _id: new ObjectId(id) });
      }

      const booking = await getDatabase()
        .collection("bookings")
        .findOne({ $or: lookup });

      if (!booking) return sendError(res, "Booking not found.", 404);

      const user = req.authUser;

      // Admin can access any booking
      if (user.role === "admin") {
        req.booking = booking;
        return next();
      }

      // Check if customer owner or assigned technician
      const isOwner = isCustomerOwner(booking, user);
      const isTechnician = isAssignedTechnician(booking, user);

      if (isOwner || isTechnician) {
        req.booking = booking;
        return next();
      }

      return sendError(res, "Booking not found.", 404);
    } catch (error) {
      console.error("Resource ownership verification failed:", error);
      return sendError(res, "Failed to verify booking ownership.", 500);
    }
  };
}

// Middleware: prevent technicians from booking their own service
export function preventTechnicianBooking() {
  return async (req, res, next) => {
    if (req.authUser?.role === "technician") {
      return sendError(res, "Technicians cannot book their own services.", 403);
    }
    next();
  };
}

// Public auth rules - without regex complexity
export function enforcePublicAuthRules(req, res, next) {
  if (req.method !== "POST") return next();

  // Get path without query string, simple approach
  let path = req.originalUrl.split("?")[0];

  // Remove trailing slash if present
  if (path.length > 1 && path.endsWith("/")) {
    path = path.slice(0, -1);
  }

  const body = req.body;

  if (
    typeof body !== "object" ||
    body === null ||
    Array.isArray(body)
  ) {
    return next();
  }

  // Normalize email input before Better Auth validates credentials. A stray
  // space or different casing would otherwise produce a false 401 "invalid
  // credentials" response for an account that actually exists.
  if (typeof body.email === "string") {
    body.email = body.email.trim().toLowerCase();
  }

  if (
    path.endsWith("/update-user") && "role" in body
  ) {
    return res.status(403).json({
      message: "Account roles cannot be changed through public profile updates.",
    });
  }

  if (
    path.endsWith("/sign-up/email") &&
    "role" in body &&
    body.role !== "customer" &&
    body.role !== "technician"
  ) {
    // Invalid/privileged role values are downgraded to customer instead of
    // being persisted. Admin accounts are created by seeding only.
    body.role = "customer";
  }

  return next();
}

// Export all functions for use in routes