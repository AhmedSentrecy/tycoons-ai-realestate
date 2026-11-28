import json, re, unicodedata, collections
d = json.load(open('data.json')); P = d['projects']
def norm_key(s):  # same as aliasKey/norm in server/wa-inbox
    s = unicodedata.normalize('NFKD', (s or '').split(' @ ')[0].strip().lower())
    s = ''.join(c for c in s if not ('̀' <= c <= 'ͯ'))
    return re.sub(r'[^a-z0-9؀-ۿ]+', '', s)
def nm(s): return re.sub(r'\s+', ' ', (s or '').lower().replace('–', '-')).strip()
def one(name, dev=None, slug=True):
    rows = [p for p in P if nm(p['n']) == nm(name) and (dev is None or p['d'] == dev)]
    if slug is True: rows = [p for p in rows if p['s']]
    elif slug is False: rows = [p for p in rows if not p['s']]
    if len(rows) > 1 and slug is None: rows = sorted(rows, key=lambda p: (p['card'] is None, p['s'] is None, -p['u']))[:1]
    assert len(rows) == 1, (name, len(rows)); return rows[0]
q = lambda s: "'" + str(s).replace("'", "''") + "'"
out = ["-- Data: empty duplicates, Sarai and Taj City phases, Hyde Park New Launch, aliases, admin questions (2026-11-28)", "begin;"]
merged_names = []  # (name, master id)
# 1) duplicates: same developer + same name; the copy without page/units/card goes into the one with them
groups = collections.defaultdict(list)
for p in P: groups[(nm(p['d']), nm(p['n']))].append(p)
dups = 0
for ps in groups.values():
    if len(ps) < 2: continue
    keep = sorted(ps, key=lambda p: (p['card'] is None, p['s'] is None, -p['u']))[0]
    for p in ps:
        if p is keep: continue
        assert not p['s'] and not p['card'] and p['u'] == 0, p
        out.append(f"select merge_project({q(p['id'])}, {q(keep['id'])}, null);"); dups += 1
# 2) Sarai and Taj City: the row that holds the main page becomes the main project
def master(row, new_name, own_phase, phases):
    out.append(f"update projects set name = {q(new_name)}, last_updated_at = now() where id = {q(row['id'])};")
    out.append(f"insert into project_phases (project_id, name) values ({q(row['id'])}, {q(own_phase)}) on conflict do nothing;")
    out.append(f"update units set phase = {q(own_phase)} where project_id = {q(row['id'])} and phase is null;")
    merged_names.append((row['n'], row['id'])); merged_names.append((new_name, row['id']))
    for child, phase in phases:
        out.append(f"select merge_project({q(child['id'])}, {q(row['id'])}, {q(phase) if phase else 'null'});")
        merged_names.append((child['n'], row['id']))
MM = "Madinet Masr"
master(one("Sarai - Club Views", MM), "Sarai", "Club Views", [
    (one("Sarai - Elm Tree Park", MM), "Elm Tree Park"), (one("Sarai - ESSE Residences", MM), "ESSE Residences"),
    (one("Sarai - Royal Residence", MM), "Royal Residence"), (one("Sarai - Rai Valleys", MM), "Rai Valleys"),
    (one("Sarai - Sheya", MM), "Sheya"), (one("Sarai - S1", MM), "S1"), (one("Sarai", MM, slug=False), None)])
master(one("Taj City - Kinda Commercial", MM), "Taj City", "Kinda Commercial", [
    (one("Taj City - Kinda", MM), "Kinda"), (one("Taj City  - Origami", MM), "Origami"),
    (one("ÉTAJE - Taj City", MM), "ÉTAJE"), (one("ÉTAJE COMMERCIAL - Taj City", MM), "ÉTAJE Commercial"),
    (one("Taj City", MM, slug=False), None)])
hp = one("Hyde Park New Cairo", "Hyde Park Developments"); hpn = one("Hyde Park New Cairo – New Launch", "Hyde Park Developments", slug=None)
out.append(f"select merge_project({q(hpn['id'])}, {q(hp['id'])}, 'New Launch');"); merged_names.append((hpn['n'], hp['id']))
# 3) WhatsApp names of merged rows go to the main project
seen = set()
for name, pid in merged_names:
    k = norm_key(name)
    if not k or k in seen: continue
    seen.add(k)
    out.append(f"insert into wa_project_aliases (alias_key, alias, project_id) values ({q(k)}, {q(name)}, {q(pid)}) on conflict (alias_key) do update set project_id = excluded.project_id;")
# 4) questions for the admin («ربط المراحل»)
def ask(kind, child, mast, phase, text, master_name=None, note=None, child_name=None):
    out.append("insert into project_link_questions (kind, child_id, child_name, master_id, master_name, phase, question, note) values ("
      f"{q(kind)}, {q(child['id']) if child else 'null'}, {q(child_name or (child['n'] if child else ''))}, {q(mast['id']) if mast else 'null'}, {q(master_name or mast['n'])}, "
      f"{q(phase) if phase else 'null'}, {q(text)}, {q(note) if note else 'null'}) on conflict (child_name, master_name) do nothing;")
HA, LV = "Hassan Allam", "La Vista Developments"
ask("new_master", one("The Selina Swan Lake Residences", HA, slug=None), None, "Selina", "Selina مرحلة جوه Swan Lake Residence (التجمع)؟", master_name="Swan Lake Residence", note="لو اه: هيتعمل مشروع Swan Lake Residence ويبقى Selina مرحلة فيه")
ask("phase", one("Acasa Alma", slug=None), one("Acasa", slug=True), "Alma", "Acasa Alma مرحلة من Acasa؟")
ask("phase", one("Acasa Mia", slug=None), one("Acasa", slug=True), "Mia", "Acasa Mia مرحلة من Acasa؟")
ask("phase", one("ETAPA Square", slug=None), one("ETAPA", slug=True), "Square", "ETAPA Square مرحلة من ETAPA (زايد)؟")
ask("phase", one("Saada Boutique", slug=None), one("Saada", slug=True), "Boutique", "Saada Boutique مرحلة من Saada؟")
ask("phase", one("The Estates Residence", slug=None), one("The Estates", slug=None), "Residence", "The Estates Residence مرحلة من The Estates (نيو زايد)؟")
ask("phase", one("La Vista Ras El Hikma Lagoona", LV, slug=True), one("La Vista Ras El Hikma", LV, slug=True), "Lagoona", "La Vista Ras El Hikma Lagoona مرحلة من La Vista Ras El Hikma؟", note="لو اه: كارت Lagoona يتقفل ويفضل كارت La Vista Ras El Hikma")
ask("phase", one("Ever New Cairo", slug=None), one("Ever", slug=None), "New Cairo", "Ever New Cairo مرحلة من Ever؟ (Ever في أكتوبر وده في التجمع)")
ask("same", one("Mindset", slug=None), one("Mindset Residences", slug=None), None, "Mindset وMindset Residences نفس المشروع؟", note="Mindset مالوش صفحة ولا وحدات")
ask("phase", one("Campus District 5", slug=None), one("DISTRICT 5", slug=None), "Campus", "Campus District 5 مرحلة من District 5؟")
ask("same", one("Mountain View Grand Valleys", slug=None), one("Grand Valleys", slug=None), None, "Mountain View Grand Valleys هو نفسه Grand Valleys؟")
ask("phase", one("N Line - Nest Residence", slug=None), one("Nest", slug=None), "N Line", "N Line - Nest Residence تبع Nest؟")
ask("phase", one("Crown Plaza – Yellow Residence Y21", slug=None), one("Yellow Residence", slug=None), "Y21", "Crown Plaza – Yellow Residence Y21 مرحلة من Yellow Residence؟")
chill = one("Mountain View Chillout", "Mountain View", slug=True)
ask("alias", None, chill, None, child_name="Chillout Park", text= "«Chillout Park» في رسايل الواتساب هو Mountain View Chillout؟", note="لو اه: أي رسالة فيها Chillout Park تروح على Mountain View Chillout")
out.append("commit;")
open('/home/claude/tycoons-ai-realestate/server/wa-inbox/sql/2026-11-28-project-phases-data.sql', 'w').write("\n".join(out) + "\n")
print("duplicates", dups, "| aliases", len(seen), "| lines", len(out))
