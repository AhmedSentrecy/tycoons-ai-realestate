import assert from "node:assert/strict";
import {measuredExample,type MeasuredLesson} from "../src/lib/brainMeasuredLesson";

const empty={asked:"",rejected:"",corrected:""};
const selected:MeasuredLesson={channel:"whatsapp",reason:"promise_or_guarantee",label:"وعد أو ضمان"};
assert.deepEqual(measuredExample(empty,null),{example:undefined,incomplete:false});
assert.deepEqual(measuredExample(empty,selected),{example:undefined,incomplete:true});
assert.equal(measuredExample({...empty,asked:"سؤال"},selected).incomplete,true);
assert.deepEqual(measuredExample({asked:" سؤال تجريبي ",rejected:" رد مرفوض ",corrected:" رد مصحح "},selected),{
  incomplete:false,example:{asked:"سؤال تجريبي",rejected:"رد مرفوض",corrected:"رد مصحح",
    measured:{channel:"whatsapp",reason:"promise_or_guarantee"}},
});
console.log("Measured lesson UI: exact reason and channel require a complete fictional example");
