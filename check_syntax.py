import subprocess, os

backend_dir = "D:/assingment-9/assignment-9/fixmate-server"
js_files = []
for root, dirs, files in os.walk(backend_dir):
    for f in files:
        if f.endswith('.js') and 'node_modules' not in root:
            js_files.append(os.path.join(root, f))

js_files.sort()
print(f"Checking {len(js_files)} files with node --check...\n")

all_pass = True
for filepath in js_files:
    result = subprocess.run(['node', '--check', filepath], capture_output=True, text=True)
    filename = os.path.basename(filepath)
    if result.returncode == 0:
        print(f"  OK {filename}")
    else:
        all_pass = False
        print(f"  ERR {filename}")
        print(f"    {result.stderr[:100]}")

print(f"\n{'All files pass!' if all_pass else 'Some files have errors'}")