
import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { jwt } from "better-auth/plugins";

import { getDatabase, mongoClient } from "./db.js";
import { getTrustedOrigins } from "./origins.js";

const trustedOrigins = getTrustedOrigins();

/**
 * Resolve the public URL of this API.
 *
 * `BETTER_AUTH_URL` is authoritative when set. Otherwise fall back to the
 * stable Vercel production domain / deployment URL so a missing env var does
 * not silently point production auth at localhost.
 */
function resolveBaseURL() {
  const explicit = String(process.env.BETTER_AUTH_URL || "").trim();
  if (explicit) return explicit.replace(/\/+$/, "");

  const vercelHost =
    process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  if (vercelHost) {
    const host = String(vercelHost)
      .replace(/^https?:\/\//, "")
      .replace(/\/+$/, "");
    return `https://${host}`;
  }

  return "http://localhost:5000";
}

const baseURL = resolveBaseURL();
const secureCookies = baseURL.startsWith("https://");

console.log(`Better Auth baseURL: ${baseURL}`);

export { baseURL as betterAuthBaseURL };

export const auth = betterAuth({
  baseURL,

  // Better Auth default basePath is /api/auth
  secret: process.env.BETTER_AUTH_SECRET,

  database: mongodbAdapter(getDatabase(), {
    client: mongoClient,
  }),

  advanced: {
    trustedProxyHeaders: true,
    // Cross-site (frontend and API on different Vercel domains) cookies need
    // SameSite=None + Secure. Local http development keeps Lax so the cookie
    // is still stored by the browser.
    useSecureCookies: secureCookies,
    defaultCookieAttributes: {
      sameSite: secureCookies ? "none" : "lax",
      secure: secureCookies,
      httpOnly: true,
      path: "/",
    },
  },

  trustedOrigins,

  user: {
    additionalFields: {
      role: {
        type: ["customer", "technician", "admin"],
        required: true,
        defaultValue: "customer",
        input: true,
        returned: true,
      },
      phone: {
        type: "string",
        required: false,
        defaultValue: "",
        input: true,
        returned: true,
      },
      area: {
        type: "string",
        required: false,
        defaultValue: "",
        input: true,
        returned: true,
      },
      bio: {
        type: "string",
        required: false,
        defaultValue: "",
        input: true,
        returned: true,
      },
    },
  },

  databaseHooks: {
    user: {
      create: {
        before: async (user) => {
          // Public registration may only create customer/technician accounts.
          const requestedRole =
            typeof user.role === "string" ? user.role : "customer";
          const role =
            requestedRole === "technician" ? "technician" : "customer";

          return {
            data: {
              ...user,
              role,
              phone: typeof user.phone === "string" ? user.phone : "",
              area: typeof user.area === "string" ? user.area : "",
              bio: typeof user.bio === "string" ? user.bio : "",
            },
          };
        },
      },
    },
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },

  plugins: [
    jwt({
      jwt: {
        definePayload: ({ user }) => ({
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role ?? "customer",
        }),
      },
    }),
  ],

  session: {
    cookieCache: {
      enabled: true,
      maxAge: 30 * 24 * 60 * 60,
    },
  },
});
