with open('src/app/brainstorm/page.tsx', 'r') as f:
    c = f.read()

checks = {
    'export type Node': 'export type Node' in c,
    'export type NodeType': 'export type NodeType' in c,
    'export type Connection': 'export type Connection' in c,
    'causes': 'causes' in c,
    'leads-to': 'leads-to' in c,
    'contradicts': 'contradicts' in c,
    'implies': 'implies' in c,
    'blocks': 'blocks' in c,
    'known': 'known' in c,
    'assumptions': 'assumptions' in c,
    'discoveries': 'discoveries' in c,
    'corrections': 'corrections' in c,
    'questions': 'questions' in c,
}

for name, result in checks.items():
    status = '✅' if result else '❌'
    print(f'{status} {name}')