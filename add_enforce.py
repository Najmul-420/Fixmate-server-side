import re

with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'r', errors='ignore') as f:
    content = f.read()

# The function to add - placed before enforcePublicAuthRules or at the end
# Let me add it before the preventTechnicianBooking function

function_to_add = '''
// Always read the current account and role from MongoDB.
async function enforcePublicAuthRules(req, res, next) {
  if (req.method !== \"POST\") return next();

  const path = req.originalUrl.split(\"?\")[0].replace(\\/+\\$/, \"\");
  const body = req.body;

  if (
    typeof body !== \"object\" ||
    body === null ||
    Array.isArray(body)
  ) {
    return next();
  }

  if (
    path.endsWith(\"/update-user\") && \"role\" in body
  ) {
    return res.status(403).json({
      message: \"Account roles cannot be changed through public profile updates.\",
    });
  }

  if (
    path.endsWith(\"/sign-up/email\") &&
    \"role\" in body &&
    body.role !== \"customer\" &&
    body.role !== \"technician\"
  ) {
    return res.status(403).json({
      message: \"Public registration is limited to customer and technician accounts.\",
    });
  }

  return next();
}
'''

# Check if it already exists
if 'enforcePublicAuthRules' not in content:
    # Add the function before the preventTechnicianBooking function
    # Find the preventTechnicianBooking function
    marker = 'export function preventTechnicianBooking()'
    idx = content.find(marker)
    if idx >= 0:
        # Insert the function before preventTechnicianBooking
        content = content[:idx] + function_to_add + '\n\n' + content[idx:]
        with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'w', errors='ignore') as f:
            f.write(content)
        print('enforcePublicAuthRules function added successfully')
    else:
        # Append at the end
        content += '\n\n' + function_to_add
        with open('D:/assingment-9/assignment-9/fixmate-server/middleware/auth.middleware.js', 'w', errors='ignore') as f:
            f.write(content)
        print('enforcePublicAuthRules function added at end')
else:
    print('enforcePublicAuthRules already exists')