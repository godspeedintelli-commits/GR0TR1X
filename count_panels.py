import re
with open('src/app/brainstorm/page.tsx', 'r') as f:
    content = f.read()
opens = len(re.findall(r'<Panel\b[^>]*>', content))
closes = len(re.findall(r'</Panel>', content))
print(f'Open Panels: {opens}, Close Panels: {closes}, Diff: {opens - closes}')