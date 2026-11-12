print("=" * 60)
print("FINAL VALIDATION OF GR0TR1X UPGRADE")
print("=" * 60)

# 1. Validate Absorb types
print("\n--- Absorb Types in types.ts ---")
with open('src/lib/types.ts', 'r') as f:
    types_content = f.read()

absorb_types = ['LessonPart', 'QuizQuestion', 'QuizResult', 'LearnedPart', 'AbsorbRoadmap']
for t in absorb_types:
    found = f'export type {t}' in types_content
    print(f"  {'OK' if found else 'MISSING'} {t}")

# 2. Validate session record fields
print("\n--- Absorb Session Record Fields ---")
roadmap_found = 'roadmap' in types_content
learnedparts_found = 'learnedParts' in types_content
print(f"  {'OK' if roadmap_found else 'MISSING'} roadmap field")
print(f"  {'OK' if learnedparts_found else 'MISSING'} learnedParts field")

# 3. Validate Brainstorm types
print("\n--- Brainstorm Types in page.tsx ---")
with open('src/app/brainstorm/page.tsx', 'r') as f:
    bs_content = f.read()

bs_checks = {
    'Node type': 'export type Node' in bs_content,
    'NodeType type': 'export type NodeType' in bs_content,
    'Connection type': 'export type Connection' in bs_content,
    'causes kind': 'causes' in bs_content,
    'leads-to kind': 'leads-to' in bs_content,
    'contradicts kind': 'contradicts' in bs_content,
    'implies kind': 'implies' in bs_content,
    'blocks kind': 'blocks' in bs_content,
    'known section': 'known' in bs_content,
    'assumptions section': 'assumptions' in bs_content,
    'discoveries section': 'discoveries' in bs_content,
    'corrections section': 'corrections' in bs_content,
    'questions section': 'questions' in bs_content,
}
print("  Type definitions and sections:")
for name, result in bs_checks.items():
    status = "OK" if result else "MISSING"
    print(f"    {status}: {name}")

# 4. Validate JSX Panel structure
print("\n--- Brainstorm Panel Structure ---")
import re
opens = len(re.findall(r'<Panel\b[^>]*>', bs_content))
closes = len(re.findall(r'</Panel>', bs_content))
diff = opens - closes
balance = "OK" if diff == 0 else "MISSING"
print(f"  Open Panels: {opens}")
print(f"  Close Panels: {closes}")
print(f"  Panel balance: {balance} (depth={diff})")

# 5. Validate Forge page
print("\n--- Forge Page ---")
with open('src/app/forge/page.tsx', 'r') as f:
    f_content = f.read()

forge_checks = {
    'personalityName': 'personalityName' in f_content,
    'personalityRole': 'personalityRole' in f_content,
    'personalityTraits': 'personalityTraits' in f_content,
    'mode': 'mode' in f_content,
    'restore': 'restore' in f_content,
}
print("  Key features:")
for name, result in forge_checks.items():
    status = "OK" if result else "MISSING"
    print(f"    {status}: {name}")

# 6. TypeScript compilation check
print("\n--- TypeScript Check ---")
import subprocess
result = subprocess.run(['npx', 'tsc', '--noEmit'], capture_output=True, text=True, cwd='C:\\Users\\admin\\GR0TR1X')
brainstorm_errors = result.stderr.count('brainstorm') if result.stderr else 0
ts_ok = "OK" if brainstorm_errors == 0 else "HAISSER"
print(f"  Brainstorm TS errors: {brainstorm_errors} - {ts_ok}")

print("\n" + "=" * 60)
print("VALIDATION COMPLETE")
print("=" * 60)