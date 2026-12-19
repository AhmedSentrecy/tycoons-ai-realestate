"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {firstPresentation}=require("../netlify/lib/brain/fields.cjs");
const wording={before_price:"أول اختيار مناسب",price:"تبدأ من 9 مليون و600",
  dated:"السعر ده بتاريخ 19/12/2026"};

test("first price presentation keeps Arabic quote framing and the exact confirmed payment text",()=>{
  for(const spoken of [
    "مقدم 5% + 5% بعد 3 شهور. الباقي على 8 سنين!",
    "5% down + 5% after 3 months; remaining balance over 8 years.",
  ]){
    const line=firstPresentation(wording,{spoken});
    assert.ok(line);
    assert.ok(line.includes(spoken));
    assert.match(line,/^أول اختيار مناسب\. تبدأ من 9 مليون و600\./);
    assert.match(line,/السعر ده بتاريخ 19\/12\/2026\.$/);
  }
  assert.equal(firstPresentation({...wording,price:"Starting at 9.6 million"},null),null);
  assert.equal(firstPresentation({...wording,dated:"Price confirmed 19/12/2026"},null),null);
  assert.equal(firstPresentation(wording,{spoken:" مقدم 5%"}),null);
  assert.equal(firstPresentation(wording,{spoken:""}),null);
});
