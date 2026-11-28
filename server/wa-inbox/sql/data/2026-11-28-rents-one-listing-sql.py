import json
out = json.load(open("out.json"))
q = lambda v: "$j$" + json.dumps(v, ensure_ascii=False) + "$j$::jsonb"
lines = ["-- Rents (one listing and up; Palm Parks from fresh listing pages), coastal season (North Coast: summer season;",
         "-- Sokhna/Galala: about 90 nights a year), ready resale, yield examples (2026-11-28)"]
for slug, x in sorted(out.items()):
    facts = [f for f in (x.get("rent_fact"), x.get("resale_fact")) if f]
    drop = []
    if "rent_fact" in x: drop.append("^الإيجار في (الشهر|الموسم|السنة)")
    if "resale_fact" in x: drop.append("^الريسيل")
    patch = {k: x[k] for k in ("rent", "rent_season", "resale", "yield_example") if k in x}
    ev = {k2: x[k1] for k1, k2 in (("ev_rent", "rent"), ("ev_season", "rent_season"), ("ev_resale", "resale")) if k1 in x}
    card = f"jsonb_set(jsonb_set(card || {q(patch)}, '{{evidence}}', coalesce(card->'evidence','{{}}'::jsonb) || {q(ev)}), '{{summary,key_facts}}', coalesce((select jsonb_agg(f) from jsonb_array_elements_text(card->'summary'->'key_facts') f where f !~ '{'|'.join(drop)}'), '[]'::jsonb) || {q(facts)})"
    if "ask" in x:
        topic = x["ask"]["topic"]
        card = f"jsonb_set({card}, '{{ask_only_if_client_asks}}', coalesce((select jsonb_agg(a) from jsonb_array_elements(card->'ask_only_if_client_asks') a where a->>'topic' <> '{topic}'), '[]'::jsonb) || {q([x['ask']])})"
    lines.append(f"update project_experts set updated_at = now(), card = {card}\nwhere slug = '{slug}';")
lines.append("select count(*) from project_experts where updated_at > now() - interval '1 minute';")
open("/home/claude/tycoons-ai-realestate/server/wa-inbox/sql/2026-11-28-rents-one-listing-and-resale.sql", "w").write("\n".join(lines) + "\n")
print(len(lines) - 3, "updates")
