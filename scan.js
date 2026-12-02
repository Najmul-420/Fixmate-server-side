// Scan for TypeScript 'as' patterns and ESM issues
const fs = require('fs');
const path = require('path');

const backendDir = "D:/assingment-9/assignment-9/fixmate-server";
let jsFiles = [];

function walk(dir) {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
        const fullPath = path.join(dir, entry.name);
        if (entry.isDirectory()) {
            walk(fullPath);
        } else if (entry.name.endsWith('.js')) {
            jsFiles.push(fullPath);
        }
    }
}

walk(backendDir);

console.log(`Found ${jsFiles.length} .js files in backend\n`);

for (const filepath of jsFiles) {
    try {
        const content = fs.readFileSync(filepath, 'utf8');
        const lines = content.split('\n');
        let issues = [];
        
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            // Check for TypeScript 'as' patterns with req.query
            if (line.match(/as\s+(string|number|boolean|object|unknown|any)/) && line.includes('req.query')) {
                issues.push(`Line ${i+1}: TypeScript 'as' pattern: ${line.substring(0, 80)}`);
            }
        }
        if (issues.length > 0) {
            console.log(`--- ${path.relative(backendDir, filepath)} ---`);
            for (const issue of issues) {
                console.log(issue);
            }
        }
    } catch (e) {
        console.log(`--- ${path.relative(backendDir, filepath)} --- Error: ${e.message}`);
    }
}
PYEOF