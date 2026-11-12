with open('src/app/brainstorm/page.tsx', 'r') as f:
    lines = f.readlines()

# Insert </Panel> after line 456 (index 455) to close the Thinking Canvas Panel at depth 1
lines.insert(457, '              </Panel>\n')

with open('src/app/brainstorm/page.tsx', 'w') as f:
    f.writelines(lines)

print("Inserted </Panel> after line 456")