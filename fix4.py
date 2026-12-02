with open('D:/assingment-9/assignment-9/fixmate-server/controllers/service.controller.js', 'r') as f:
    content = f.read()

old_block = """    const {
      page: any = req.query.page,
      page = parseInt(page) || 1,
      limit: any = req.query.limit,
      limit = parseInt(limit) || 10,
      search,
      category,
    } = req.query;"""

new_block = """    const {
      page: pageParam = req.query.page,
      limit: limitParam = req.query.limit,
      search: searchParam = undefined,
      category: categoryParam = undefined,
      serviceMode: serviceModeParam = undefined,
      sort: sortParam = undefined,
    } = req.query;"""

if old_block in content:
    content = content.replace(old_block, new_block)
    with open('D:/assingment-9/assignment-9/fixmate-server/controllers/service.controller.js', 'w') as f:
        f.write(content)
    print("Block replaced successfully")
else:
    print("Block not found")
    # Show lines 20-25
    lines = content.split('\n')
    for i in range(19, 26):
        print(f"{i+1}: {lines[i]}")