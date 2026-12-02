with open('D:/assingment-9/assignment-9/fixmate-server/controllers/service.controller.js', 'r') as f:
    content = f.read()

# Fix line by line - replace the TypeScript as string patterns
# Fix page line
content = content.replace(
    'page = parseInt(req.query.page as string) || "1",',
    'page: any = req.query.page,\n      page = parseInt(page) || 1,'
)

# Fix limit line  
content = content.replace(
    'limit = parseInt(req.query.limit as string) || 10,',
    'limit: any = req.query.limit,\n      limit = parseInt(limit) || 10,'
)

with open('D:/assingment-9/assignment-9/fixmate-server/controllers/service.controller.js', 'w') as f:
    f.write(content)
print("Fixed")