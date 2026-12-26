# Gera o instantâneo do catálogo public-apis (licença MIT) em JSON compacto.
import json, re, sys
src, out = sys.argv[1], sys.argv[2]
lines = open(src, encoding='utf-8').read().split('\n')
start = next(i for i, l in enumerate(lines) if l.strip() == '## Index')
cat, rows, cats = None, [], []
for l in lines[start:]:
    if l.startswith('## License'): break
    if l.startswith('### '):
        cat = l[4:].strip(); cats.append(cat); continue
    m = re.match(r'^\|\s*\[([^\]]+)\]\(([^)]+)\)\s*\|(.*)$', l)
    if not m or not cat: continue
    cells = [c.strip() for c in m.group(3).strip().strip('|').split('|')]
    if len(cells) < 4: continue
    desc, auth, https, cors = cells[0], cells[1].strip('`'), cells[2], cells[3]
    if not m.group(2).startswith('http'): continue
    rows.append([cats.index(cat), m.group(1).strip(), m.group(2).strip(), desc, '' if auth.lower() == 'no' else auth, https.lower() == 'yes', cors.lower()])
json.dump({'source': 'https://github.com/public-apis/public-apis', 'licence': 'MIT', 'categories': cats, 'apis': rows}, open(out, 'w', encoding='utf-8'), ensure_ascii=False, separators=(',', ':'))
print(len(cats), 'categorias', len(rows), 'APIs')
