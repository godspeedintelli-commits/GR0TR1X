import re

# Check Brainstorm page for node/connection types
with open('src/app/brainstorm/page.tsx', 'r') as f:
    content = f.read()

print("=== Brainstorm Types Validation ===")
# Look for export type Node, export type NodeType, export type Connection
patterns = [r'export type Node', r'export type NodeType', r'export type Connection']
for p in patterns:
    matches = re.findall(p, content)
    if matches:
        print(f'✅ {p} found ({len(matches)} match(es))')
    else:
        print(f'❌ {p} NOT found')

# Look for connection kinds
kind_patterns = [r'"causes"', r'"leads-to"', r'"contradicts"', r'"implies"', r'"blocks"']
for p in kind_patterns:
    if re.search(p, content):
        print(f'✅ {p} found in Brainstorm page')
    else:
        print(f'❌ {p} NOT found in Brainstorm page')

# Look for note sections
section_patterns = [r'"known"', r'"assumptions"', r'"discoveries"', r'"corrections"', r'"questions"']
for p in section_patterns:
    if re.search(p, content):
        print(f'✅ {p} found in Brainstorm page')
    else:
        print(f'❌ {p} NOT found in Brainstorm page')

print()
print("=== Forge Page Validation ===")
with open('src/app/forge/page.tsx', 'r') as f:
    forge_content = f.read()

forge_patterns = ['personalityName', 'personalityRole', 'personalityTraits', 'mode']
for p in forge_patterns:
    if re.search(p, forge_content):
        print(f'✅ {p} found in Forge page')
    else:
        print(f'❌ {p} NOT found in Forge page')

# Check for version history / restore
if 'restore' in forge_content:
    print('✅ restore found in Forge page')
else:
    print('❌ restore NOT found in Forge page')