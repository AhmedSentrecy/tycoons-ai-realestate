import json, re, statistics as st
from collections import Counter, defaultdict
from names import N, PHASES, DELIVERED, LOC
rows = {r["slug"]: r for r in json.load(open("projects.json"))}
RULES = json.load(open("/home/claude/drafts/mm/card-sarai.json"))["assistant_rules"]
COAST = re.compile(r"coast|sokhna|gouna|hekma|hikma|sahel|alamein|dabaa", re.I)
COMM = re.compile(r"office|admin|clinic|commercial|shop|retail|medical", re.I)
VILLA = re.compile(r"villa|town|twin|house|quad|quadro|home|maison", re.I)
MONTHS = ["يناير","فبراير","مارس","أبريل","مايو","يونيو","يوليو","أغسطس","سبتمبر","أكتوبر","نوفمبر","ديسمبر"]
FIN = {"fully finished": "متشطب بالكامل", "core & shell": "Core & Shell", "core and shell": "Core & Shell", "semi finished": "نص تشطيب", "semi-finished": "نص تشطيب"}

def pct(v):
    m = re.search(r"[\d.]+", str(v or ""))
    if not m: return None
    x = float(m.group())
    return f"{x:g}%" if 0 <= x <= 50 else None
def years(v):
    m = re.search(r"[\d.]+", str(v or "")); return float(m.group()) if m else None
def yrs(y):
    y = int(y) if float(y).is_integer() else y
    return f"{y} {'سنة' if y > 10 else 'سنين'}" if y != 1 else "سنة"
def deliv(v):
    v = str(v or "").strip()
    m = re.match(r"(\d{4})-(\d{2})-\d{2}", v)
    if m: return f"{MONTHS[int(m.group(2))-1]} {m.group(1)}"
    m = re.match(r"(\d{1,2})/(\d{1,2})/(\d{4})", v)
    if m:
        a, b = int(m.group(1)), int(m.group(2)); mo = a if a <= 12 else b
        return f"{MONTHS[mo-1]} {m.group(3)}"
    m = re.search(r"([\d.]+)\s*year", v, re.I)
    if m:
        y = float(m.group(1)); return "بعد " + ({1: "سنة", 2: "سنتين"}.get(y) or (f"{y:g} سنين" if y <= 10 else f"{y:g} سنة"))
    if re.search(r"ready|immediate", v, re.I): return "جاهز للاستلام"
    return None
def k(x): return f"{round(x/1000):,} ألف"
def mil(x): return f"{x/1e6:.2f}".rstrip("0").rstrip(".") + " مليون"

def build(main):
    slugs = [main] + PHASES.get(main, [])
    units = [u for s in slugs if s in rows for u in rows[s]["units"]]
    r = rows[main]; name_ar, aliases = N[main]
    coast = bool(COAST.search(r["location"] or ""))
    flat_label = "الشاليهات والشقق" if coast else "الشقق"
    groups = defaultdict(list)
    for t, area, price, dp, yr, dl, fin in units:
        if not area or not price or float(area) < 20: continue
        kind = "comm" if COMM.search(t or "") else "villa" if VILLA.search(t or "") else "flat"
        groups[kind].append(float(price) / float(area))
    facts = []
    plans = Counter()
    delivery_of = defaultdict(Counter)
    for t, area, price, dp, yr, dl, fin in units:
        p, y = pct(dp), years(yr)
        if p and y: plans[(p, y)] += 1; d = deliv(dl); delivery_of[(p, y)][d] += 1 if d else 0
    top = [pl for pl, _ in plans.most_common(3)]
    phases = []
    for p, y in top:
        d = next((x for x, _ in delivery_of[(p, y)].most_common() if x), None)
        phases.append({"phase": "كل الوحدات" if len(top) == 1 else f"نظام {len(phases)+1}", "down_payment": p, "years": int(y) if y.is_integer() else y, **({"delivery": d} if d else {})})
    if phases:
        facts.append("أنظمة السداد دلوقتي: " + "، أو ".join(f"{ph['down_payment']} مقدم على {yrs(ph['years'])}" for ph in phases) + ".")
    dels = Counter(d for u in units if (d := deliv(u[5])))
    fins = Counter(FIN.get(str(u[6] or "").strip().lower()) for u in units if FIN.get(str(u[6] or "").strip().lower()))
    delivery = None
    if dels:
        ds = [d for d, _ in dels.most_common(3)]
        delivery = ds[0] if len(ds) == 1 else "، ".join(ds) + " حسب المرحلة"
    fin = fins.most_common(1)[0][0] if fins else None
    line = []
    if delivery: line.append(f"الاستلام: {delivery}")
    if fin: line.append(f"التشطيب: {fin}")
    if line: facts.append("، و".join(line) + ".")
    labels = {"flat": flat_label, "villa": "الفلل والتاون", "comm": "التجاري والإداري"}
    ppm = {}
    for kind in ("flat", "villa", "comm"):
        v = sorted(groups.get(kind, []))
        if not v: continue
        med = st.median(v); lo, hi = (v[0], v[-1]) if len(v) < 5 else (v[max(0, len(v)//10)], v[min(len(v)-1, len(v)*9//10)])
        ppm[kind] = {"average": round(med), "low": round(lo), "high": round(hi), "units": len(v)}
    pp = [f"{labels[kd]} حوالي {k(x['average'])}" + (f" (من {k(x['low'])} لـ {k(x['high'])})" if x['high'] - x['low'] > 3000 else "") for kd, x in ppm.items()]
    if pp: facts.append("سعر المتر دلوقتي: " + "، و".join(pp) + ".")
    cheapest = min(((float(u[2]), u[0], u[1]) for u in units if u[2]), default=None)
    if cheapest: facts.append(f"الأسعار بتبدأ من حوالي {mil(cheapest[0])}.")
    status = DELIVERED.get(main)
    if status == "yes": facts.append("المشروع متسلم وفيه سكان.")
    elif status == "partial": facts.append("فيه مراحل اتسلمت وفيها سكان.")
    elif status == "no": facts.append("لسه ما اتسلمش.")
    best = min(phases, key=lambda ph: (float(ph["down_payment"].rstrip("%")), -ph["years"])) if phases else None
    adv = (f"مقدم {best['down_payment']}{' بس' if float(best['down_payment'].rstrip('%')) <= 5 else ''} على {yrs(best['years'])}") if best else ""
    if status in ("yes", "partial"): adv += ("، و" if adv else "") + ("المشروع متسلم وفيه سكان" if status == "yes" else "فيه مراحل متسلمة وفيها سكان")
    if status == "no": dis = "لسه ما اتسلمش" + (f"، والاستلام {delivery}" if delivery else "") + "، ومفيش إيجار مؤكد نقدر نحسب منه عائد."
    elif fin == "Core & Shell": dis = "الوحدات Core & Shell، يعني محتاجة تشطيب على حسابك، ومفيش إيجار مؤكد نحسب منه عائد لسه."
    else: dis = "مفيش أرقام إيجار مؤكدة للمشروع لسه، فمتوعدش بعائد."
    card = {
        "card_version": "2026-11-28",
        "project": {"slug": main, "name_en": r["name"], "name_ar": name_ar, "developer": r["developer"],
                    "location": LOC.get(r["location"], r["location"]), "aliases": sorted(set([name_ar] + aliases)),
                    **({"phase_slugs": PHASES[main]} if main in PHASES else {}), **({"delivered": status} if status else {})},
        "summary": {"key_facts": facts, "advantage": (adv + ".") if adv else "", "disadvantage": {"text": dis, "say_only_if_client_asks": True}},
        "assistant_rules": RULES,
        "payment_plans": {"source": "مخزون Tycoons، نوفمبر 2026", "phases": phases, **({"delivery": delivery} if delivery else {}),
                          "not_in_source": "قيم الأقساط بعد المقدم مش مكتوبة؛ متقسمش على أقساط متساوية من غير جدول الوحدة"},
        **({"price_per_sqm_now": {labels[kd]: {kk: x[kk] for kk in ("average", "low", "high")} for kd, x in ppm.items()}} if ppm else {}),
        "ask_only_if_client_asks": [{"topic": "التشطيب", "answer": f"التشطيب في المشروع: {fin}."}] if fin else [],
        "evidence": {"price_per_sqm": {"basis": "الوحدات المتاحة في مخزون Tycoons (نوفمبر 2026)", **{labels[kd]: x["units"] for kd, x in ppm.items()}},
                     "key_facts_sources": ["مخزون Tycoons، نوفمبر 2026"] + (["حالة التسليم: مراجعة نوفمبر 2026"] if status else [])},
    }
    return card

mains = [s for s in N if s in rows and not any(s in v for v in PHASES.values())]
cards = [build(s) for s in mains]
# O West: rent with enough listings + yield example
ow = next(c for c in cards if c["project"]["slug"] == "o-west--orascom")
ow["rent"] = {"segments": [{"bedrooms": 2, "furnished": False, "average_egp": 42500, "low_egp": 25000, "high_egp": 75000},
                           {"bedrooms": 3, "furnished": False, "average_egp": 35000, "low_egp": 27000, "high_egp": 40000}]}
ow["evidence"]["rent"] = {"basis": "متوسط الأسعار المطلوبة في السوق لإيجار شقق أو ويست (نوفمبر 2026)، الفرش مش مذكور",
                          "segments": [{"bedrooms": 2, "furnished": False, "listings": 4}, {"bedrooms": 3, "furnished": False, "listings": 3}]}
ow["summary"]["disadvantage"]["text"] = "التشطيب بيختلف من وحدة للتانية، وأغلب الوحدات المتاحة Core & Shell، فلازم تراجع تشطيب الوحدة قبل الحجز."
ow["summary"]["key_facts"].append("إيجار الشقة 2 غرف متوسط حوالي 42,500 في الشهر (من 25 لـ 75 ألف)، والـ 3 غرف حوالي 35 ألف (من 27 لـ 40 ألف).")
json.dump(cards, open("cards.json", "w"), ensure_ascii=False, indent=1)
bad = ["إعلان", "اتقفلت", "مطلوبة في", "listings", "confidence"]
for c in cards:
    sales = json.dumps({k: v for k, v in c.items() if k not in ("evidence", "assistant_rules")}, ensure_ascii=False)
    hits = [w for w in bad if w in sales]
    print(c["project"]["slug"], len(c["summary"]["key_facts"]), hits or "")
print(len(cards))
