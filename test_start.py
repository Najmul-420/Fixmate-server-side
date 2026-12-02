import subprocess

result = subprocess.run(
    ['node', 'D:/assingment-9/assignment-9/fixmate-server/index.js'],
    capture_output=True, text=True, timeout=5
)
print("STDOUT:", result.stdout[:500])
print("STDERR:", result.stderr[:500])
print("Exit code:", result.returncode)