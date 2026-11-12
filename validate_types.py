with open('src/lib/types.ts', 'r') as f:
    content = f.read()

for type_name in ['LessonPart', 'QuizQuestion', 'QuizResult', 'LearnedPart', 'AbsorbRoadmap']:
    if f'export type {type_name}' in content:
        print(f'✅ {type_name} found in types.ts')
    else:
        print(f'❌ {type_name} NOT found in types.ts')

print()
print('Checking session record fields...')
if 'roadmap' in content:
    print('✅ roadmap field found')
else:
    print('❌ roadmap field NOT found')

if 'learnedParts' in content:
    print('✅ learnedParts field found')
else:
    print('❌ learnedParts field NOT found')