export type MeasuredLesson={channel:"whatsapp";reason:string;label:string};
type Sample={asked:string;rejected:string;corrected:string};

export function measuredExample(sample:Sample,measured:MeasuredLesson|null){
  const clean={asked:sample.asked.trim(),rejected:sample.rejected.trim(),corrected:sample.corrected.trim()};
  const started=Object.values(clean).some(Boolean);
  if(!started)return {example:undefined,incomplete:measured!==null};
  const incomplete=Object.values(clean).some(value=>value.length<4);
  return {example:{...clean,...(measured?{measured:{channel:measured.channel,reason:measured.reason}}:{})},incomplete};
}
