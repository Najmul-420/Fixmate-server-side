import os

backend_dir = "D:/assingment-9/assignment-9/fixmate-server"
js_files = []
for root, dirs, files in os.walk(backend_dir):
    for f in files:
        if f.endswith('.js') and 'node_modules' not in root:
            js_files.append(os.path.join(root, f))

js_files.sort()
print(f"Found {len(js_files)} .js files:\n")
for f in js_files:
    print(f"  {os.path.relpath(f, backend_dir)}")