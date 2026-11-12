import re
with open("src/app/brainstorm/page.tsx", "r") as f:
    lines = f.readlines()
depth = 0
for i, line in enumerate(lines):
    open_match = re.search(r"<Panel\b[^>]*>", line)
    close_match = re.search(r"</Panel>", line)
    if open_match:
        depth += 1
        print(f"Line {i+1}: OPEN depth={depth} - {line.strip()[:80]}")
    if close_match:
        if depth > 0:
            depth -= 1
        old_depth = depth + 1
        print(f"Line {i+1}: CLOSE depth={old_depth} - {line.strip()[:80]}")
print(f"Final depth: {depth}")