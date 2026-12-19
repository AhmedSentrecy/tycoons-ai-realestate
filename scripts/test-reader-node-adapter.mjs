import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
const root=process.cwd();
const env=new Map();
globalThis.Deno={env:{get:k=>env.get(k),set:(k,v)=>env.set(k,v)},serve:()=>{throw Error("Unexpected server")},exit:code=>{if(code)process.exitCode=code;}};
registerHooks({resolve(specifier,context,next){
 const map={"npm:@supabase/supabase-js@2":"fake-supabase.ts","npm:xlsx@0.18.5":"fake-xlsx.ts"};
 if(map[specifier])return {url:pathToFileURL(root+"/scripts/wa-import-readings/"+map[specifier]).href,shortCircuit:true};
 return next(specifier,context);
}});
