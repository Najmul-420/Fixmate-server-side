import os, re

backend_dir = "D:/assingment-9/assignment-9/fixmate-server"
js_files = []
for root, dirs, files in os.walk(backend_dir):
    for f in files:
        if f.endswith('.js') and 'node_modules' not in root:
            js_files.append(os.path.join(root, f))

js_files.sort()

print(f"Scanning {len(js_files)} files for issues...\n")

for filepath in js_files:
    try:
        with open(filepath, 'r', errors='ignore') as f:
            content = f.read()
        
        rel_path = os.path.relpath(filepath, backend_dir)
        
        # Check for TypeScript 'as' patterns in the source (not comments)
        ts_as_patterns = re.findall(r'as\s+(string|number|boolean|object|unknown|any)', content)
        
        # Check for listAccounts issue - referenced but listAdminUsers not exported
        has_list_accounts = 'listAccounts' in content and 'listAdminUsers' not in content
        
        # Check for listAdminTransactions issue  
        has_list_transactions = 'listAdminTransactions' in content and 'listAdminPayments' not in content
        
        has_issues = ts_as_patterns or has_list_accounts or has_list_transactions
        
        if has_issues:
            print(f"--- {rel_path} ---")
            if ts_as_patterns:
                print(f"  TypeScript 'as' patterns found: {ts_as_patterns[:3]}")
            if has_list_accounts:
                print(f"  ISSUE: 'listAccounts' referenced but 'listAdminUsers' not exported")
            if has_list_transactions:
                print(f"  ISSUE: 'listAdminTransactions' referenced but 'listAdminPayments' not exported")
    except Exception as e:
        print(f"Error scanning {filepath}: {e}")

print("\nDone scanning")