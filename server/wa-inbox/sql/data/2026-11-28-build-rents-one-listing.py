# Rents, coastal season and ready resale from ONE listing and up (Ahmed, 28 Nov 2026).
import json, statistics as st
import runpy, os
_L = runpy.run_path(os.path.join(os.path.dirname(os.path.abspath(__file__)), "2026-11-28-rent-listings.py"))
CITY, COAST, F, U = _L["CITY"], _L["COAST"], _L["F"], _L["U"]
# Deep Research rows not already in the earlier rounds (furnishing "not stated" counted as unfurnished)
PP = "palm-parks--palm-hills"
PALM_PARKS = [(PP,"apt",b,f,r) for b,f,r in [
  *[(3,U,v) for v in (55000,55000,60000,55000,55000,55000,55000,55000,55000,45000,45000)],
  *[(2,U,v) for v in (65000,25000,35000,35000,35000,40000,35000,30000)], (1,U,30000), (0,U,23000), (0,U,25000),
  *[(1,F,v) for v in (43000,26000,40000,55000)],
  *[(2,F,v) for v in (45000,40000,65000,55000,40000,45000,55000,45000,65000)],
  *[(0,F,v) for v in (35000,40000,40000,35000,45000,40000,40000,35000,35000)],
  *[(3,F,v) for v in (75000,75000,65000)]]]
CITY = [(s, k, b, f, r) for s, k, b, f, r in CITY if s != PP] + PALM_PARKS + [
  ("allegria-residence--sodic","apt",3,U,90000), ("sodic-east--sodic","apt",3,U,32000),
  ("patio-prime--la-vista-developments","villa",3,U,45000), ("hydepark-new-cairo--hydepark-developments","apt",2,F,33000),
  ("bloomfields--tatweer-misr","apt",2,U,15000), ("keeva--al-ahly-sabbour","apt",3,F,35000), ("zed-east--ora","villa",3,U,90000)]
# Ready resale: (slug, area m², asking price)
RESALE = [("palm-parks--palm-hills",93,6400000),("palm-hills-new-cairo--palm-hills-developments",250,15300000),
  ("palm-hills-alexandria--palm-hills",300,19190000),("hacienda-west--palm-hills-developments",65,8500000),
  ("capital-gardens--palm-hills",160,6000000),("el-patio-oro--la-vista-developments",171,10000000),
  ("patio-casa--la-vista-developments",165,6900000),("la-vista-7--la-vista-developments",180,14950000),
  ("il-monte-galala-towers--tatweer-misr",83,4000000),("d-bay--tatweer-misr",135,11000000),
  ("keeva--al-ahly-sabbour",225,13632500),("district-5--marakez",156,10999999),("zed-east--ora",139,10703000)]
# Price per m² now (average, from the cards) for yield examples of projects that have none yet
PPSM = {"hydepark-new-cairo--hydepark-developments":{"apt":91608},"district-5--marakez":{"apt":124425},
  "villette--sodic":{"apt":195613},"allegria-residence--sodic":{"apt":249080},"bloomfields--tatweer-misr":{"apt":74128},
  "keeva--al-ahly-sabbour":{"apt":82143},"zed-east--ora":{"villa":203066},"forty-west--sodic":{"apt":192530},
  "el-patio-oro--la-vista-developments":{"apt":95000,"villa":121951},"la-vista-6--la-vista-developments":{"chalet":72692},
  "d-bay--tatweer-misr":{"chalet":145714}}
AREA = {"apt":{1:75,2:120,3:165,4:220,5:280},"villa":{3:250,4:300,5:400},"chalet":{1:70,2:100,3:135}}
LOW_N, AVG_N, HIGH_N = 109.8, 115.9, 122.0
SOKHNA = {"il-monte-galala-towers--tatweer-misr", "la-vista-6--la-vista-developments"}
YEAR_NIGHTS = 90   # season nights: Jun–Sep at 80% + Apr–May at 20% / 30% / 40%

k = lambda v: f"{round(v/1000):,} ألف"
mil = lambda v: (f"{v/1e6:.2f}".rstrip("0").rstrip(".")) + " مليون"
money = lambda v: mil(v) if v >= 1e6 else k(v)
rooms = lambda b: "استوديو" if b == 0 else "غرفة" if b == 1 else f"{b} غرف"
r1000 = lambda v: int(round(v/1000)*1000)
EVIDENCE_RENT = "متوسط الأسعار المطلوبة في السوق للإيجار في المشروع (نوفمبر 2026)"

out = {}
def entry(slug): return out.setdefault(slug, {})

# city rents
by = {}
for s, kind, b, f, r in CITY: by.setdefault(s, {}).setdefault((kind, b, f), []).append(r)
for s, segs in by.items():
    rows, ev, parts = [], [], []
    for (kind, b, f), vals in sorted(segs.items(), key=lambda x: (x[0][0] != "apt", x[0][1], x[0][2])):
        seg = {"bedrooms": b, "furnished": f, "low_egp": min(vals), "average_egp": int(round(st.mean(vals), -2)), "high_egp": max(vals)}
        if kind == "villa": seg["unit_type"] = "villa"
        rows.append(seg); e = {"bedrooms": b, "furnished": f, "listings": len(vals)}
        if kind == "villa": e["unit_type"] = "villa"
        ev.append(e)
        what = ("فيلا أو تاون " if kind == "villa" else "") + rooms(b) + ((" مفروش" if b == 0 else " مفروشة") if f else " من غير فرش")
        parts.append(f"{what} حوالي {k(seg['average_egp'])}" + (f" (من {k(seg['low_egp'])} لـ {k(seg['high_egp'])})" if k(seg["low_egp"]) != k(seg["high_egp"]) else ""))
    x = entry(s); x["rent"] = {"segments": rows}; x["ev_rent"] = {"basis": EVIDENCE_RENT, "segments": ev}
    x["rent_fact"] = "الإيجار في الشهر: " + "، و".join(parts) + "."
    # yield example for projects that have none: the segment with most listings (unfurnished first)
    if s in PPSM:
        best = max(zip(rows, ev), key=lambda p: (p[1]["listings"], not p[0]["furnished"]))[0]
        kind = best.get("unit_type", "apt")
        if kind in PPSM[s] and best["bedrooms"] in AREA[kind]:
            area = AREA[kind][best["bedrooms"]]; price = r1000(PPSM[s][kind] * area)
            x["yield"] = (("فيلا أو تاون" if kind == "villa" else "شقة") + f" {rooms(best['bedrooms'])} حوالي {area}م²", price,
                          {q: best[f"{q}_egp"] * 12 for q in ("low", "average", "high")}, "إيجار السنة")

# coastal season
co = {}
for s, b, night in COAST: co.setdefault(s, {}).setdefault(b, []).append(night)
for s, units in co.items():
    rows, counts, parts = [], {}, []
    for b in sorted(units):
        v = units[b]; lo, av, hi = min(v), st.mean(v), max(v)
        n = (YEAR_NIGHTS,)*3 if s in SOKHNA else (LOW_N, AVG_N, HIGH_N)
        u = {"bedrooms": b, "night_low_egp": lo, "night_average_egp": int(round(av, -2)), "night_high_egp": hi,
             "season_low_egp": r1000(lo*n[0]), "season_average_egp": r1000(av*n[1]), "season_high_egp": r1000(hi*n[2])}
        rows.append(u); counts[str(b)] = len(v)
        rng = lambda a, b_: f" (من {a} لـ {b_})" if a != b_ else ""
        parts.append(f"شاليه {rooms(b)}: الليلة حوالي {k(u['night_average_egp'])}{rng(k(lo), k(hi))}، {'والسنة كلها' if s in SOKHNA else 'والموسم كله'} حوالي {mil(u['season_average_egp'])}{rng(mil(u['season_low_egp']), mil(u['season_high_egp']))}")
    x = entry(s)
    if s in SOKHNA:
        x["rent_season"] = {"units": rows, "period": "year", "season": "حوالي 90 ليلة في السنة متوزعة على الشتا والصيف"}
        x["ev_season"] = {"basis": "متوسط أسعار الليلة المطلوبة في السوق (2026)؛ السنة = حوالي 90 ليلة إشغال متوزعة على الشتا والصيف", "listings": counts}
        x["rent_fact"] = "الإيجار في السنة (حوالي 90 ليلة متوزعة على الشتا والصيف): " + "؛ و".join(parts) + "."
    else:
        x["rent_season"] = {"units": rows, "season": "يونيو لسبتمبر بإشغال 80%، وأبريل ومايو بإشغال 20% لـ 40%"}
        x["ev_season"] = {"basis": "متوسط أسعار الليلة المطلوبة في السوق (2026)؛ الموسم = يونيو لسبتمبر بإشغال 80% + أبريل ومايو بإشغال 20% لـ 40%", "listings": counts}
        x["rent_fact"] = "الإيجار في الموسم: " + "؛ و".join(parts) + "."
    if s in PPSM:
        best = max(rows, key=lambda u: counts[str(u["bedrooms"])])
        if best["bedrooms"] in AREA["chalet"]:
            area = AREA["chalet"][best["bedrooms"]]; price = r1000(PPSM[s]["chalet"] * area)
            x["yield"] = (f"شاليه {rooms(best['bedrooms'])} حوالي {area}م²", price,
                          {q: best[f"season_{q}_egp"] for q in ("low", "average", "high")}, "إيجار السنة" if s in SOKHNA else "إيجار الموسم")

# ready resale
for s, area, price in RESALE:
    v = r1000(price/area)
    x = entry(s); x["resale"] = {"price_per_sqm_egp": {"low": v, "average": v, "high": v}, "note": "وحدة جاهزة"}
    x["ev_resale"] = {"basis": "سعر البيع المطلوب لوحدة جاهزة في المشروع (نوفمبر 2026)", "listings": 1}
    x["resale_fact"] = f"الريسيل الجاهز: حوالي {k(v)} للمتر."

IL = "il-monte-galala-towers--tatweer-misr"
three = next(u for u in out[IL]["rent_season"]["units"] if u["bedrooms"] == 3)
out[IL]["yield"] = ("شاليه 3 غرف 136م²", 21200000, {q: three[f"season_{q}_egp"] for q in ("low", "average", "high")}, "إيجار السنة")
out[IL]["paid"] = (4240000, "10% مقدم والباقي على 9 سنين بأقساط متساوية (افتراض)، والاستلام بعد سنة")

seg3 = next(x for x in out[PP]["rent"]["segments"] if x["bedrooms"] == 3 and not x["furnished"])
out[PP]["yield"] = ("وحدة 170م²", 22105000, {q: seg3[f"{q}_egp"] * 12 for q in ("low", "average", "high")}, "إيجار السنة")
out[PP]["paid"] = (7901000, "5% مقدم والباقي على 8 سنين بأقساط متساوية (افتراض)، والاستلام بعد 2.6 سنين")

# yield objects
for s, x in out.items():
    if "yield" not in x: continue
    unit, price, rent, what = x.pop("yield")
    g = {q: f"{rent[q]/price*100:.1f}%" for q in rent}
    x["yield_example"] = {"unit": f"{unit} بـ {price:,}", "price_egp": price, "annual_rent_egp": rent, "gross_yield": g,
        "spoken": f"مثال: {unit} بـ {mil(price)}. {what} حوالي {money(rent['average'])}" + (f" (من {money(rent['low'])} لـ {money(rent['high'])})" if rent['low'] != rent['high'] else "") + f"، يعني العائد على سعر الوحدة حوالي {g['average']} في السنة" + (f" (من {g['low']} لـ {g['high']})" if g['low'] != g['high'] else "") + ".",
        "price_basis": "سعر المتر دلوقتي × مساحة تقريبية"}
    if "paid" in x:
        paid, basis = x.pop("paid"); del x["yield_example"]["price_basis"]
        share = {q: f"{rent[q]/paid*100:.0f}%" for q in rent}
        x["yield_example"]["rent_vs_paid_until_handover"] = {"paid_until_handover_egp": paid, "paid_basis": basis, "share": share,
            "note": "دي نسبة إيجار السنة للمدفوع لحد الاستلام، مش عائد؛ متتقالش إلا لو العميل سأل"}
        x["ask"] = {"topic": "الإيجار قصاد المدفوع لحد الاستلام",
            "answer": f"لحد الاستلام هتكون دافع حوالي {mil(paid)}، و{what} بيساوي حوالي {share['average']} من المبلغ ده (من {share['low']} لـ {share['high']}). ده مش العائد؛ العائد على سعر الوحدة حوالي {g['average']}."}
json.dump(out, open("out.json", "w"), ensure_ascii=False, indent=1)
for s, x in sorted(out.items()):
    print(s, "|", x.get("rent_fact", ""), "|", x.get("resale_fact", ""), "|", x.get("yield_example", {}).get("gross_yield", {}).get("average", ""))
