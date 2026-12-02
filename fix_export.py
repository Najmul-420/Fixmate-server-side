with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'r', errors='ignore') as f:
    content = f.read()

# Replace the enforcePublicAuthRules function definition
old = 'export function enforcePublicAuthRules(req, res, next) {'
new = 'export const enforcePublicAuthRules = async function(req, res, next) {'

if old in content:
    content = content.replace(old, new)
    with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'w', errors='ignore') as f:
        f.write(content)
    print("Fixed enforcePublicAuthRules syntax")
else:
    print("Pattern not found")