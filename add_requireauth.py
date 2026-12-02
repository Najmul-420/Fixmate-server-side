with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'r', errors='ignore') as f:
    content = f.read()

# Add requireAuthUser function before verifyAdmin
new_func = '''\n// Authorize based on role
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
}'''

# Add the function before verifyAdmin
idx = content.find('export function verifyAdmin')
if idx >= 0:
    content = content[:idx] + new_func + '\n\n' + content[idx:]
    with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'w', errors='ignore') as f:
        f.write(content)
    print('requireAuthUser function added')
else:
    print('Could not find verifyAdmin position')