# (slug, kind, bedrooms, furnished, rent) — monthly city rents from research rounds 28 Nov 2026 (deduped)
# kind: apt (apartment/duplex/penthouse/studio), villa (villa/townhouse/twin)
F, U = True, False
CITY = [
# Badya
*[("badya--palm-hills-developments","apt",b,f,r) for b,f,r in [(3,U,23000),(2,U,17000),(4,U,25000),(2,U,20000),(3,U,30000),(1,F,16000),(2,U,20000),(3,U,18000),(3,U,25000),(1,U,14000),(2,U,28000),(2,F,35000)]],
# PHNC
*[("palm-hills-new-cairo--palm-hills-developments","apt",b,f,r) for b,f,r in [(2,F,45000),(3,U,59000),(3,U,50000),(3,U,40000),(3,U,40000),(3,U,38000),(4,F,75000),(3,F,75000)]],
# Palm Parks (studios counted as 1)
*[("palm-parks--palm-hills","apt",b,f,r) for b,f,r in [(3,U,55000),(3,U,50000),(1,F,39500),(1,F,35000),(1,F,26000),(1,F,40000),(3,U,60000),(3,U,45000),(3,F,65000),(3,U,45000),(3,U,50000),(1,F,65000)]],
# Capital Gardens
*[("capital-gardens--palm-hills","apt",b,f,r) for b,f,r in [(3,U,30000),(2,U,28000),(2,U,28000),(3,U,23000),(2,U,25000),(3,U,50000),(3,U,20000),(3,F,65000),(3,F,62400),(2,F,50000),(2,U,27000),(3,U,30000)]],
# Forty West
*[("forty-west--sodic","apt",b,f,r) for b,f,r in [(4,F,183000),(4,U,190000),(4,U,188000),(2,F,90000),(2,F,80000),(2,F,90000),(2,U,75000),(2,U,70000),(4,U,90000),(3,F,120000)]],
# SODIC East
*[("sodic-east--sodic","apt",b,f,r) for b,f,r in [(3,F,105000),(2,F,80000),(2,U,23000),(2,U,22000),(2,U,25000)]],
("sodic-east--sodic","villa",5,F,130000),("sodic-east--sodic","apt",5,U,48000),
# Hyde Park New Cairo
*[("hydepark-new-cairo--hydepark-developments","apt",b,f,r) for b,f,r in [(3,F,80000),(2,F,70000),(3,U,65000),(1,F,50000),(3,F,100000),(1,U,28000)]],
*[("hydepark-new-cairo--hydepark-developments","villa",b,f,r) for b,f,r in [(4,U,155000),(5,F,285000),(3,F,60000),(3,U,110000)]],
# El Patio Oro
*[("el-patio-oro--la-vista-developments","apt",b,f,r) for b,f,r in [(3,U,60000),(3,U,54000),(2,U,45000),(2,U,45000),(3,U,75000),(2,U,40000),(3,U,45000),(3,F,55000),(3,F,75000)]],
# O West (round 1 ChatGPT 7 + research 9; drop the 195m/50k duplicate counted once)
*[("o-west--orascom","apt",b,f,r) for b,f,r in [(2,U,23000),(3,U,35000),(2,U,25000),(3,U,40000),(3,U,50000),(2,U,25000),(1,U,17000),(2,U,35000),(3,U,40000)]],
# District 5 (2 rows without bedrooms dropped)
*[("district-5--marakez","apt",b,f,r) for b,f,r in [(2,U,38000),(2,U,65000),(3,F,75000),(3,U,60000),(3,U,55000)]],
# Villette
*[("villette--sodic","apt",b,f,r) for b,f,r in [(3,U,90000),(1,F,60000),(2,U,65000),(2,F,70000),(2,U,85000),(2,F,95000)]],
# Allegria villas
*[("allegria-residence--sodic","villa",b,f,r) for b,f,r in [(5,F,260000),(5,U,210000),(5,F,388556),(5,U,250000),(3,F,150000),(5,F,250000),(4,U,303000),(4,U,250000)]],
]
# Coastal daily rents (EGP per night)
COAST = [
*[("il-monte-galala-towers--tatweer-misr",3,r) for r in [7350,7000,9500,8000,8000,10000,10000,11000]],
("il-monte-galala-towers--tatweer-misr",2,5250),("il-monte-galala-towers--tatweer-misr",1,4000),("il-monte-galala-towers--tatweer-misr",1,3938),
*[("fouka-bay--tatweer-misr",3,r) for r in [13500,16000,10000,15000,15000,17000,17000,13000]],
*[("fouka-bay--tatweer-misr",2,r) for r in [16000,14000,16800]],
("la-vista-6--la-vista-developments",3,7900),("la-vista-6--la-vista-developments",3,5000),("la-vista-6--la-vista-developments",2,6100),
("d-bay--tatweer-misr",3,14000),("caesar--sodic",3,24000),
]
# The Polygon offices: (area m², monthly rent)
POLYGON = [(180,180000),(130,130000),(335,335000),(309,300000),(135,125000),(144,144000),(296,290000),(550,550000),(310,290000),(70,72000),(262,314400),(292,379600)]
