import os, re

backend_dir = "D:/assingment-9/assignment-9/fixmate-server"
js_files = []
for root, dirs, files in os.walk(backend_dir):
    for f in files:
        if f.endswith('.js'):
            js_files.append(os.path.join(root, f))

ts_patterns_found = 0
for filepath in js_files:
    try:
        with open(filepath, 'r', errors='ignore') as f:
            content = f.read()
        # Check for TypeScript 'as' patterns that shouldn't be in Node.js JS files
        matches = re.findall(r'as\s+(string|number|boolean|object|unknown|any)', content)
        if matches:
            ts_patterns_found += len(matches)
            print(f"--- {filepath} has {len(matches)} TypeScript 'as' patterns ---")
            # Find lines with these patterns
            lines = content.split('\n')
            for i, line in enumerate(lines, 1):
                if re.search(r'as\s+(string|number|boolean|object|unknown|any)', line):
                    print(f"  Line {i}: {line.strip()[:80]}")
    except Exception as e:
        print(f"Error scanning {filepath}: {e}")

print(f"\nTotal TypeScript 'as' patterns found: {ts_patterns_found}")