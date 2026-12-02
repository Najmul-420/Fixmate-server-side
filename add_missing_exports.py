with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'r', errors='ignore') as f:
    content = f.read()

# Add requireAuthUser and requireSameOrigin functions before verifyAdmin
new_funcs = '''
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
  const forwardedHost = req.headers["x-forwarded-host"];
  const host = Array.isArray(forwardedHost)
    ? forwardedHost[0]
    : forwardedHost || req.headers.host;

  const forwardedProtocol = req.headers["x-forwarded-proto"];
  const protocol = Array.isArray(forwardedProtocol)
    ? forwardedProtocol[0]
    : forwardedProtocol || req.protocol;

  if (!originHeader || !host) {
    return sendError(res, "Request origin is not allowed.", 403);
  }

  try {
    const origin = new URL(originHeader);

    if (
      origin.host !== host || origin.protocol !== `${protocol}:`
    ) {
      return sendError(res, "Request origin is not allowed.", 403);
    }
  } catch {
    return sendError(res, "Request origin is not allowed.", 403);
  }

  return next();
}'''

# Add the functions before verifyAdmin
idx = content.find('export function verifyAdmin')
if idx >= 0:
    content = content[:idx] + new_funcs + '\n\n' + content[idx:]
    with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'w', errors='ignore') as f:
        f.write(content)
    print('Added requireAuthUser and requireSameOrigin functions')
else:
    print('Could not find verifyAdmin position')