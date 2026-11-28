import json, re, collections
d = json.load(open('data.json'))
P = d['projects']; byid = {p['id']: p for p in P}
def norm(s): 
    s = (s or '').lower().replace('–','-').replace('é','e').replace('É','e')
    s = re.sub(r'[^a-z0-9؀-ۿ\- ]', ' ', s); return re.sub(r'\s+', ' ', s).strip()
dev = lambda p: norm(p['d'])
# 1) duplicates: same developer + same name
groups = collections.defaultdict(list)
for p in P: groups[(dev(p), norm(p['n']))].append(p)
keep = lambda ps: sorted(ps, key=lambda p: (p['card'] is None, p['s'] is None, -p['u']))[0]
dups = {k: ps for k, ps in groups.items() if len(ps) > 1}
masters = {k: keep(ps) for k, ps in groups.items()}  # one row per name
# 2) phases by name: "Master - Phase", "Phase - Master", or name that starts with / contains another name of the same developer
names_by_dev = collections.defaultdict(list)
for (dv, nm), p in masters.items(): names_by_dev[dv].append(nm)
auto, ask = [], []
for (dv, nm), p in masters.items():
    others = [o for o in names_by_dev[dv] if o != nm and len(o) >= 4]
    parts = [x.strip() for x in nm.split(' - ') if x.strip()]
    hit = None
    if len(parts) == 2:
        for i in (0, 1):
            if parts[i] in others: hit = (parts[i], parts[1-i], 'dash'); break
    if not hit:
        pre = [o for o in others if nm.startswith(o + ' ')]
        if pre: m = max(pre, key=len); hit = (m, nm[len(m):].strip(' -'), 'prefix')
    if not hit:
        inside = [o for o in others if (' ' + o + ' ') in (' ' + nm + ' ') and not nm.startswith(o)]
        if inside: m = max(inside, key=len); hit = (m, nm.replace(m, '').strip(' -'), 'inside')
    if hit:
        row = {'project': p['n'], 'developer': p['d'], 'master': masters[(dv, hit[0])]['n'], 'phase': hit[1], 'how': hit[2], 'units': p['u'], 'card': p['card']}
        (auto if hit[2] in ('dash', 'prefix') else ask).append(row)
# 3) phases seen only in WhatsApp names "Master - Phase" (not projects themselves)
seen = collections.Counter()
allnames = {norm(p['n']): p for p in P}
for r in d['raw']:
    parts = [x.strip() for x in norm(r['n']).split(' - ')]
    if len(parts) == 2 and parts[0] in allnames and parts[1] and norm(r['n']) not in allnames:
        seen[(allnames[parts[0]]['n'], parts[1])] += r['c']
# 4) names that look like a phase of a compound that is not in our projects (e.g. "The Selina Swan Lake Residences")
missing = []
for p in P:
    nm = norm(p['n'])
    for key in ('swan lake residence', 'swan lake residences'):
        if key in nm and nm != key: missing.append({'project': p['n'], 'developer': p['d'], 'master': 'Swan Lake Residence (مش موجود عندنا)', 'units': p['u']})
json.dump({'dups': [[{'n': x['n'], 'id': x['id'], 'u': x['u'], 's': x['s'], 'card': x['card']} for x in ps] for ps in dups.values()],
           'auto': auto, 'ask': ask, 'wa_phases': [{'master': m, 'phase': ph, 'units': c} for (m, ph), c in seen.most_common()], 'missing': missing},
          open('proposal.json', 'w'), ensure_ascii=False, indent=1)
print('duplicate groups', len(dups), 'rows to merge', sum(len(v)-1 for v in dups.values()))
print('auto phases', len(auto)); print('ask', len(ask)); print('wa-only phases', len(seen)); print('missing master', len(missing))
for r in auto: print(' A', r['master'], '<-', r['project'])
for r in ask: print(' Q', r['master'], '<-', r['project'])
for (m, ph), c in seen.most_common(40): print(' W', m, '|', ph, c)
