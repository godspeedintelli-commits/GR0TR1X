import re

# Check Brainstorm page for node/connection types
with open('src/app/brainstorm/page.tsx', 'r') as f:
    content = f.read()

print("=== Brainstorm Types Validation ===")
for pattern in ['Node', 'NodeType', 'Connection', 'causes', 'leads-to', 'contradicts', 'implies', 'blocks', 'known', 'assumptions', 'discoveries', 'corrections', 'questions']:
    if pattern in content:
        print(f'✅ {pattern} found in Brainstorm page')
    else:
        print(f'❌ {pattern} NOT found in Brainstorm page')

print()
print("=== Forge Page Validation ===")
with open('src/app/forge/page.tsx', 'r') as f:
    forge_content = f.read()

for pattern in ['personalityName', 'personalityRole', 'personalityTraits', 'mode', 'version history', 'restore']:
    if pattern in forge_content:
        print(f'✅ {pattern} found in Forge page')
    else:
        print(f'❌ {pattern} NOT found in Forge page')