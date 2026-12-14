import assert from "node:assert/strict"
import {matchesPhone,contactPhones,dialDigits} from "../src/lib/warRoomPhones.ts"
const card={phone:"+20 100 123 4567",crm_phones:["+201001234567","+201224567891","+966551112222","+971501112233"]}
assert.equal(contactPhones(card).length,4)
for (const q of ["01001234567","201001234567","٠١٠٠ ١٢٣ ٤٥٦٧","۱۰۰۱۲۳۴۵۶۷","0020 (0) 100-123-4567","01224567891","4567891","٠٠٢٠١٢٢٤٥٦٧٨٩١","‏+٩٦٦ ٥٥ ١١١ ٢٢٢٢","0551112222","00971501112233","tel:+971501112233","https://wa.me/201224567891","0501112233"]) assert(matchesPhone(card,q),q)
for (const q of ["","-","20000 abc","12345670","+441001234567","001234567890123"]) assert(!matchesPhone(card,q),q)
assert.equal(dialDigits("٠١٢٢ ٤٥٦٧٨٩١"),"201224567891")
assert(matchesPhone({phone:"01001234567"},"+201001234567"))
assert(matchesPhone({phone:null,crm_phones:["+201001234567"]},"01001234567"))
assert(!matchesPhone({phone:"01001234567"},"1001234",true))
console.log("Phone normalization and search passed")
for(const [raw,full] of [["SA 551112222","+966551112222"],["KW 51112222","+96551112222"],["EG 01001234567","+201001234567"],["AE 501112233","+971501112233"]]){
  const lead={phone:raw,crm_phones:[full]}
  assert.equal(contactPhones(lead).length,1)
  assert(matchesPhone(lead,raw))
  assert(matchesPhone(lead,full))
}
