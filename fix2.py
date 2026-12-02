with open('D:/assingment-9/assignment-9/fixmate-server/controllers/service.controller.js', 'r') as f:
    content = f.read()

# Replace the specific problematic line
content = content.replace(
    '      page = parseInt(req.query.page as string) || "1",',
    '      page: any = req.query.page,\n      page = parseInt(page) || 1,'
)

with open('D:/assingment-9/assignment-9/fixmate-server/controllers/service.controller.js', 'w') as f:
    f.write(content)
print("Done running script")