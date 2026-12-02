with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'r', errors='ignore') as f:
    content = f.read()

# Replace the broken function with a properly escaped version
old_func = """async function enforcePublicAuthRules(req, res, next) {
  if (req.method !== "POST") return next();

  const path = req.originalUrl.split("?")[0].replace(\/+\$/, "");
  const body = req.body;"""

new_func = """async function enforcePublicAuthRules(req, res, next) {
  if (req.method !== "POST") return next();

  const path = req.originalUrl.split("?")[0].replace(/\/+/g, "");
  const body = req.body;"""

if old_func in content:
    content = content.replace(old_func, new_func)
    with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'w', errors='ignore') as f:
        f.write(content)
    print("Fixed escaping")
else:
    print("Pattern not found")