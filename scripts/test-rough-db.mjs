// Run offline with @electric-sql/pglite@0.3.14 installed in an isolated NODE_PATH.
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const { PGlite } = createRequire(import.meta.url)('@electric-sql/pglite');

export async function openLocalDb() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role;
    create table public.units (
      id uuid primary key, availability_status text, starting_price numeric, down_payment_text text,
      installments_text text, payment_plans jsonb, win jsonb
    );
    create function public.unit_payment_now(uuid) returns jsonb language sql stable as
      $$ select win from public.units where id = $1 $$;
    grant select on public.units to service_role;
  `);
  await db.exec(await readFile(new URL('../supabase/sql/unit_price_evidence.sql',import.meta.url),'utf8'));
  // Only the local fixture owner supplies evidence. The migration sets no defaults.
  await db.exec("alter table units alter column price_source_type set default 'owner', alter column price_source_date set default '2025-01-01', alter column price_confirmed_at set default clock_timestamp()");
  await db.exec(await readFile(new URL('../supabase/sql/unit_rough_monthly.sql',import.meta.url),'utf8'));
  return db;
}

async function checks(db) {
  const id = '10000000-0000-4000-8000-000000000001';
  const clear = { base: [], phase_unknown: false, price_settled: true };
  const standard = { price: 10550000, dp: '5% + 5% after 3 months', term: '8 years', plans: [], win: clear };
  let count = 0;
  async function check(data, expected) {
    const {price,dp,term,plans,win} = {...standard, ...data};
    await db.query(`insert into units values ($1,'available',$2,$3,$4,$5,$6)
      on conflict (id) do update set starting_price=excluded.starting_price,
      down_payment_text=excluded.down_payment_text, installments_text=excluded.installments_text,
      payment_plans=excluded.payment_plans, win=excluded.win, price_confirmed_at=clock_timestamp()`, [id, price, dp, term, JSON.stringify(plans), JSON.stringify(win)]);
    const { rows: [{ v }] } = await db.query('select public.unit_rough_monthly($1) as v',[id]);
    if (typeof expected === 'number') {
      assert.equal(v.status, 'ok');
      assert.equal(v.reason, null);
      assert.equal(v.monthly_egp, expected);
      assert.equal(v.spoken, 'حوالي ' + (expected / 1000) + ' ألف في الشهر تقريباً لو الأقساط متساوية، ودي هنظبطها مع بعض بالظبط في الميتنج');
    } else {
      assert.equal(v.status, 'no_estimate',JSON.stringify(data));
      assert.equal(v.reason, expected);
      assert.equal(v.monthly_egp, null);
      assert.equal(v.spoken, null);
    }
    count++;
    return v;
  }

  const perms = (await db.query(`select rolname,has_function_privilege(rolname,'public.unit_rough_monthly(uuid)','EXECUTE') as ok
    from pg_roles where rolname in ('anon','authenticated','service_role') order by rolname`)).rows;
  assert.deepEqual(perms.map(r => r.ok), [false,false,true]);
  await db.exec('set role service_role');
  assert.equal((await db.query('select public.unit_rough_monthly($1) as v',[id])).rows[0].v.reason, 'unit_unavailable');
  await db.exec('reset role');
  console.log('iCity (two deposits):', (await check({},99000)).spoken);
  const single = {price:10542560, dp:'5%'};
  console.log('iCity (one deposit):', (await check(single,104000)).spoken);
  for (const [dp,amount] of [['10%',90000],['1.5%',99000],['2.50%',98000],['0%',100000],['05%',95000],['21.73%',78000]]) {
    await check({price:12000000, term:'10 years', dp},amount);
  }
  const selected = {kind:'installment',down_payment_pct:5,years:8,price:10542560,discount_pct:0,later:''};
  const alt = {...selected,years:5,discount_pct:20,price:8434048};
  await check({...single,plans:[alt,selected]},104000);
  await check({...single,plans:[selected,alt,{kind:'cash'}]},104000);
  await check({...single,plans:[{...selected,down_payment_pct:'5.00',price:'10542560.00'}]},104000);
  for (const later of ['Equal installments','Equal installments over 8 years','Remaining balance in equal installments over 8 years','Remaining 10,015,432 EGP over 8 years']) {
    await check({...single,plans:[{...selected,later},alt]},104000);
  }
  for (const later of ['5% after 3 months','5% on delivery','end-of-year payments','Special offer','Equal installments over 9 years','Remaining 10,015,431 EGP over 8 years','Remaining 10,015,432 EGP over 7 years','Remaining 10,01,5432 EGP over 8 years']) {
    await check({...single,plans:[{...selected,later}]},'unclear_schedule');
  }
  for (const plans of [[alt],[selected,selected],[selected,{...selected,later:'5% on delivery'}],
    [{...selected,price:10542561}],[{...selected,discount_pct:1}],[{...selected,price:null}],
    [{...selected,years:'unknown'}],[{...selected,down_payment_pct:null}]]) {
    await check({...single,plans},'unclear_schedule');
  }
  for (const later of ['Q: 140,765','Q= 476,000','355,266 every 3 months']) {
    await check({...single,plans:[{...selected,later}]},'developer_installment');
  }
  await check({...single,plans:[{kind:'cash'}]},'cash_only');
  await check({...single,plans:[null]},'invalid_plans');
  await check({...single,term:null},'missing_years');
  await check({...single,price:null},'missing_price');
  await check({...single,win:{...clear,base:[{spoken:'مؤكد'}]}},'confirmed_payment');
  await check({price: 12000000, term: '10 years', dp: '1.5% + 1.5% after 1 month'},97000);
  await check({price: 12000000, term: '10 years', dp: '2.5% + 5% after 6 months + 5% on delivery'},88000);
  for (const dp of ['10% + 10% on delivery','10% + 10% after 3 months']) {
    await check({price: 12000000, term: '10 years', dp},80000);
  }
  const confirmed = await check({price: 2679110,term:'10 years',win:{ ...clear, base: [{ spoken:'المقدم 5%، وبعد 3 شهور 5%، والباقي أقساط متساوية على 10 سنين، والقسط حوالي 20 ألف في الشهر' }]}}, 'confirmed_payment');
  console.log('Illume:',confirmed.status,confirmed.reason);
  for (const dp of ['5',' 5%','5% ','1.555%','100%','5% + 95% after 3 months','110%','2,5%','٢٫٥٪','5% أو 10%',null, standard.dp+' ']) {
    await check({dp}, 'unsupported_down_payment');
  }
  for (const price of [null,0,-1]) await check({price},'missing_price');
  for (const term of [null,'','0 years','8 months','8 or 10 years','99 years']) await check({term},'missing_years');
  for (const plan of [{later:'EGP 20K Monthly Installments'},{later:'قسط ٣٠ ألف'},{monthly_egp:20000},{later:'Quarterly 30000'}]) {
    await check({plans:[plan]},'developer_installment');
  }
  await check({plans:[{kind:'cash'}]},'cash_only');
  await check({plans:[{kind:'cash'},{kind:'installment',years:8,down_payment_pct:5,later:'5% after 3 months'}]},99000);
  for (const plan of [{years:12},{down_payment_pct:10},{price:12000000},{later:'5% on delivery'},{discount_pct:10}]) {
    await check({plans:[plan]},'unclear_schedule');
  }
  await check({plans:{}},'invalid_plans');
  for (const win of [null,{}, {...clear,base:{} },{...clear,base:[{}]}]) await check({win},'window_unavailable');
  await check({win:{ ...clear,price_settled:false }}, 'unsettled_price');
  await check({win:{ ...clear,phase_unknown:true }}, 'unknown_phase');
  console.log(count+' SQL scenarios passed, plus role and missing-unit checks');
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const db = await openLocalDb();
  try { await checks(db); } finally { await db.close(); }
}
