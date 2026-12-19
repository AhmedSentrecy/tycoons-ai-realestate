// Server only. No browser-accessible key, no commercial cache. client.mjs and
// protocol.mjs are the shared transport from the central runtime.
import { AsyncLocalStorage } from 'node:async_hooks'
import fields from './fields.cjs'
import {siteInputs} from './site-inputs.mjs'
import {brainClient} from './client.mjs'
import {directoryMark,directoryProject,directoryRoute,directoryReceipt} from './directory-mark.mjs'
import {digest,selectionDigest} from './protocol.mjs'

// A private symbol survives object spreads but never a JSON response.
export const reviewedWindow = Symbol("reviewed payment window")
const readers = new Map()

// Keep concurrent calls independent, including deferred reads from the
// existing CommonJS payment adapter. Only observed activation numbers
// enter diagnostics. Never hold a receipt outside one call.
const toolRead = new AsyncLocalStorage()

function observe(channel,release,quoted=[]) {
  const batch=toolRead.getStore()
  if(!batch || !['website','filter'].includes(channel))return
  const {version,sequence}=release??{}
  if(![version,sequence].every(n=>Number.isSafeInteger(n)&&n>0)){
    batch.invalid=true
    throw Error('Missing release observation')
  }
  const prior=batch.read[channel]
  if(prior && (prior.version!==version || prior.sequence!==sequence)){
    batch.changed=true
    throw Error('Release changed')
  }
  batch.read[channel]={version,sequence}
  for(const {unitId,receipt} of quoted){
    if(batch.windows.has(unitId) && batch.windows.get(unitId)!==receipt)batch.sourceChanged=true
    batch.windows.set(unitId,receipt)
  }
}

// An offer, a directory price or a statement can change without a new
// rule release. Keep only the exact scopes and their hashes in this call.
function observeContent(source,value) {
  const batch=toolRead.getStore()
  if(!batch)return
  const mark=digest(value),prior=batch.sources.get(source)
  if(prior && prior!==mark)batch.sourceChanged=true
  batch.sources.set(source,mark)
}

// Bind the new voice transport to the same committed release, names,
// pronunciations and reviewed facts used by both instruction builders.
// Nothing from the microphone, the provider or a customer enters the proof.
export function reviewedVoice(run, usage) {
  return reviewedTool(async()=>{
    const shared=await commercialRead('website')
    if(shared)observeContent('voice',shared.knowledge)
    return run(shared)
  },usage)
}

export function reviewedPage(run) {
  return reviewedTool(run,{},true)
}

export async function reviewedTool(run,usage={},page=false) {
  if(toolRead.getStore())return run()
  const {TYCOONS_BRAIN_URL:url,BRAIN_KEY_FILTER:filter,BRAIN_KEY_WEBSITE:website}=process.env
  if(!url&&!filter&&!website)return run()
  if(!url||!website)throw Error('Incomplete Brain configuration')
  const context={read:{},changed:false,invalid:false,sourceChanged:false,windows:new Map(),sources:new Map(),page}
  const {read,windows,sources}=context
  try {
    return await toolRead.run(context,async()=>{
      const result=await run()
      if(context.invalid||context.changed||context.sourceChanged)throw Error('Inconsistent tool evidence')
      if(Object.keys(read).length){
        const receipt=digest([...windows])
        const content=sources.size?{sources:[...sources.keys()],stamp:digest([...sources])}:undefined
        const proof=await verify({action:'check_tool',read,ids:[...windows.keys()],receipt,selection:context.selection,content})
        context.changed=proof?.changed===true
        context.sourceChanged=proof?.current===false&&proof.changed===false
        if(proof?.current!==true||proof.changed!==false)throw Error('Tool read changed')
      }
      return result
    })
  } finally {
    if(Object.keys(read).length)Object.assign(usage,{...read,changed:context.changed,sourceChanged:context.sourceChanged&&!context.changed})
  }
}

export async function readChannel(channel, env = process.env, fetchImpl = fetch, projectId = null) {
  const url = env.TYCOONS_BRAIN_URL
  const key = env['BRAIN_KEY_' + channel.toUpperCase()]
  if (!url && !key) return null
  if (!url || !key) throw Error('Channel unavailable')
  const scope = digest([channel, url, key])
  // One release per credential. Each project lookup checks current facts.
  let active = readers.get(channel)
  if (active?.scope !== scope || active.fetchImpl !== fetchImpl) {
    active = { scope, fetchImpl, client: brainClient({ url, key, channel, fetchImpl }) }
    readers.set(channel, active)
  }
  const snapshot = await (projectId === null ? active.client.read() : active.client.readProject(projectId))
  if (!snapshot) throw Error('Channel unavailable')
  const { release, knowledge } = snapshot
  return { ...snapshot,
    stamp: digest([release.sequence, release.fingerprint, knowledge]),
    ...siteInputs(channel,release.body,knowledge),
  }
}

// Only the filter credential can resolve a sentence. The central lookup
// keeps the project register private and uses the exact same review for a
// missing, renamed or conflicting project, even if it has no inventory.
export async function reviewedSearchScope(query,requested,env=process.env,fetchImpl=fetch,attach=false) {
  if(!env.TYCOONS_BRAIN_URL&&!env.BRAIN_KEY_FILTER&&!env.BRAIN_KEY_WEBSITE)return null
  if(!env.TYCOONS_BRAIN_URL||!env.BRAIN_KEY_FILTER)throw Error("Missing Brain filter")
  if(/[@\p{C}<>]|https?:|(?:\p{Nd}[\s().-]*){10}/iu.test(query))throw Error('Invalid search terms')
  const {scope,release}=await verify({action:'search_scope',query,requested},'filter',env,fetchImpl)
  if(!scope||typeof scope.hold!=='boolean'||(!scope.hold&&(!Array.isArray(scope.criteria?.projectIds)||
     typeof scope.criteria.query!=='string'||!Array.isArray(scope.selected)||!/^[a-f0-9]{64}$/.test(scope.stamp))))
    throw Error("Invalid project scope")
  const batch=attach&&toolRead.getStore()
  if(batch){
    observe('filter',release)
    if(!scope.hold){
      const selection={query,requested,stamp:scope.stamp}
      if(batch.selection&&digest(batch.selection)!==digest(selection))throw Error("Mixed search scopes")
      batch.selection=selection
    }
  }
  return {...scope,release,attached:Boolean(batch)}
}

// A loaded static release may support a general greeting during an outage.
// Every commercial request needs a new, authenticated observation.
export async function commercialRead(channel="website",projectId=null) {
  const current=await readChannel(channel,process.env,fetch,projectId)
  if (current?.offline) throw Error("Brain verification unavailable")
  if(current)observe(channel,current.release)
  return current
}

// Always compare the server's current price observation with the one used
// for search/terms. The Brain alone supplies any approved spoken amount.
export async function withPriceWordings(properties, byId, voice=false, limits=null) {
  if (!process.env.TYCOONS_BRAIN_URL)return properties
  const output=properties.slice()
  const pending=properties.flatMap((property,index)=>{
    if(property?.listing_verified!==true)return []
    const unitId=byId.get(property.unit_id)?.id
    if(!unitId)throw Error('Missing unit scope')
    return [{index,property,unitId}]
  })
  for(let start=0;start<pending.length;start+=20){
    const batch=pending.slice(start,start+20)
    const request=batch.map(({property,unitId})=>({unitId,unit_id:property.unit_id,receipt:property[reviewedWindow]}))
    const {items}=await verify({action:'quote',items:request,...(limits?{limits}:{}),...(voice?{voice:true}:{})})
    if(!Array.isArray(items)||items.length!==batch.length)throw Error('Unverified prices')
    batch.forEach(({property,index,unitId},i)=>{
      const {source_type,source_date,confirmed_at,valid_until=null}=property.data_provenance
      const {unit_id,starting_price_egp}=property
      const scope=byId.get(unit_id)
      const fingerprint=digest([unitId,unit_id,starting_price_egp,source_type,source_date,confirmed_at,valid_until,
        scope.project_id,scope.unit_type,scope.phase??'',scope.project_name,scope.developer])
      const {wording,unit_id:returned,fingerprint:stamp,project_spoken,developer_spoken,phase_spoken}=items[i]
      if(returned!==unit_id||fingerprint!==stamp||
          (wording!==null && (!wording?.price || !wording?.dated)))throw Error('Price or scope changed')
      const matches=[]
      if(limits){
        if(!Array.isArray(items[i].matches))throw Error('Missing terms check')
        const confirmed=property.payment_details?.confirmed_payment
        for(const side of ['base','offers']){
          const plans=confirmed?.[side]??[]
          for(const [index,plan] of plans.entries()){
            const proof=side==='base'?[side,plan,null]:[side,plan.text,plan.valid_until]
            if(items[i].matches.includes(digest(proof)))matches.push({source:side,position:index+1})
          }
        }
      }
      const {[reviewedWindow]:receipt,...publicFields}=property
      if (!receipt)throw Error('Missing payment proof')
      const presentation=fields.firstPresentation(wording,property.payment_details?.confirmed_payment)
      output[index]={...publicFields,...(limits?{payment_matches:matches}:{}),listing_observation_sha256:stamp,
        selection_sha256:selectionDigest(receipt,property),price_wording:presentation?{...wording,first_presentation:presentation}:{requires_review:true},
        ...(voice&&project_spoken?{project_spoken}:{}),...(voice&&developer_spoken?{developer_spoken}:{}),
        ...(voice&&phase_spoken?{phase_spoken}:{})}
    })
  }
  return output
}

export async function readGuide(slug,brain,env,fetchImpl) {
  if (!brain || brain.offline) return null
  const {sequence,fingerprint}=brain.release
  const {guide}=await verify({action:'guide',slug,sequence,fingerprint},'orb',env,fetchImpl)
  if (guide?.slug!==slug || !guide.name || !Array.isArray(guide.facts) ||
      !guide.facts.every(f=>typeof f?.statement==='string' && f.evidence?.confirmedAt))return null
  return guide
}

async function verify(input,channel='website',env=process.env,fetchImpl=fetch) {
  const url = new URL(env.TYCOONS_BRAIN_URL)
  if (url.search || url.hash || url.username || url.password ||
      !(url.protocol==='https:' || (url.protocol==='http:' && url.hostname==='127.0.0.1')))
    throw Error('Invalid Brain URL')
  url.searchParams.set('channel',channel)
  const res=await fetchImpl(url,{method:'POST',cache:'no-store',redirect:'error',
    signal:AbortSignal.timeout(2500),
    headers:{'X-Brain-Key':env['BRAIN_KEY_'+channel.toUpperCase()],'Content-Type':'application/json'},
    body:JSON.stringify(input)})
  if(!res.ok)throw Error('Brain verification unavailable')
  const data=await res.json()
  if(channel==='website' && data && input.action!=='check_tool')
    observe(channel,data.release??data,input.action==='quote'?input.items:[])
  return data
}

// Projection shared by the existing MCP and server pages.
export async function companyFaq() {
  const {answers,version,sequence}=await verify({action:'company_faq'})
  if(!Number.isSafeInteger(version)||!Number.isSafeInteger(sequence)||!Array.isArray(answers)||
     !answers.every(r=>typeof r?.question==='string' && typeof r.answer==='string' &&
       r.evidence?.sourceType==='owner' && r.evidence.sourceDate && r.evidence.confirmedAt))
    throw Error('Company review unavailable')
  observeContent("faq",answers)
  return {answers,release:{version,sequence}}
}

// One request only. Raw rows stay on the existing inventory path.
export async function directoryRows(rows) {
  const proof=await verify({action:'directory_proof'})
  const {marks,offers,version,sequence,identities,registry}=proof
  if(!Number.isSafeInteger(version)||!Number.isSafeInteger(sequence)||!Array.isArray(marks)||!Array.isArray(offers))
    throw Error('Directory verification unavailable')
  if(!Array.isArray(registry)|| !identities || Array.isArray(identities) || typeof identities!=='object')throw Error('Directory identity unavailable')
  observeContent("directory",directoryReceipt(proof))
  const allowed=new Set(marks),candidates=new Set(offers),reserved=new Set(registry)
  return rows.flatMap(row=>{
    if(row.availability_status!=='available')return []
    const mark=directoryMark(row)
    if(!allowed.has(mark))return []
    allowed.delete(mark)
    const current=identities[directoryProject(row.project_id,row.project_name,row.developer)]
    if(!Array.isArray(current)||current.length!==5)return []
    const [route,slug,name_ar,logo_path,logo_on_dark]=current
    return [{row,offer:candidates.has(mark),
      developer:slug?Object.freeze({name:row.developer,slug,name_ar,logo_path,logo_on_dark}):null,
      conflicts:other=>other!==slug && reserved.has(digest(other)),
      belongs:project=>directoryRoute(project.slug,project.location)===route}]
  })
}

// Keep the reviewed inventory UUID on this server. A raw client-supplied
// name or developer name must never choose an alternative project by rank.
export async function namedProject(requested) {
  const {project}=await verify({action:'project_by_name',requested})
  if(project===null)return null
  if(project?.requested!==requested || !project.projectId || !project.name || !project.developer)
    throw Error('Unverified project')
  return project
}

// The Brain attests to this exact source observation. A new quote cannot
// be paired with a previous RPC result, even if its public unit id survived.
export async function verifyPaymentWindow(unitId,raw) {
  const win=raw?.payment_window
  if(!Array.isArray(win?.base) || !Array.isArray(win.offers))return null
  const fingerprint=digest(raw)
  const check=await verify({action:'verify_window',unitId,fingerprint})
  const listing=check?.listing, paymentReceipt=check?.receipt
  if(!/^[a-f0-9]{64}$/.test(paymentReceipt)) throw Error("Missing payment evidence")
  if(listing?.id!==unitId || !listing.project_id || !listing.unit_type)throw Error('Missing listing scope')
  // A server-rendered page does not request spoken quote wording.
  // Bind the original payment receipt directly for its final check.
  if(toolRead.getStore()?.page)observe('website',check.release,[{unitId,receipt:paymentReceipt}])
  if(!win.base.length && check?.fingerprint===fingerprint && !check.base?.length && !check.offers?.length)
    return {...raw,listing,paymentReceipt,payment_window:{...win,offers:[]}}
  if(check?.fingerprint!==fingerprint || !Array.isArray(check.base) || !Array.isArray(check.offers) ||
    check.base.length!==win.base.length || check.offers.length!==win.offers?.length ||
    !check.base.every(row=>row?.confirmed_at))throw Error('Unverified plan')
  const base=win.base.map((row,i)=>({...row,evidence:check.base[i]}))
  const offers=win.offers.flatMap((row,i)=>check.offers[i]?.confirmed_at?[{...row,evidence:check.offers[i]}]:[])
  return {...raw,listing,paymentReceipt,payment_window:{...win,base,offers},offerReview:offers.length!==win.offers.length}
}

// Selected properties only. A missing, inconsistent or merged project never
// authorizes data from a static card. Its unit may still pass its own check.
export async function projectContext(unit) {
  if (!unit?.project_id)return {}
  const scoped=await commercialRead("website",unit.project_id)
  if (!scoped)return {}
  observeContent("detail:"+unit.project_id,scoped.knowledge)
  return scopedContext(unit,scoped)
}

// A project page is a separate scope from an individual listing. The same
// filter as unit details, without any unselected phase, price or payment.
export async function projectPage(slug) {
  const scoped=await verify({action:'project_brief',slug})
  if(!scoped?.id || !Array.isArray(scoped.knowledge) || !scoped.release?.sequence || !scoped.release?.version)return null
  observeContent("project:"+slug,{id:scoped.id,knowledge:scoped.knowledge})
  const file=scoped.knowledge.find(row=>row.kind==='project_file' && row.projectId===scoped.id)
  if(!file?.name||!file.developer||file.slug!==slug)return null
  const context=scopedContext({project_id:scoped.id,project_slug:slug,project_name:file.name,developer:file.developer},scoped)
  if(!context.reviewed_project)return null
  return {...context.reviewed_project,name:file.name,reviewed_facts:context.reviewed_facts??[],
    ...(context.project_expert?{project_expert:context.project_expert}:{})}
}

function scopedContext(unit,scoped) {
  const files=scoped.knowledge.filter(row=>row.kind==="project_file" && row.projectId===unit.project_id)
  if (files.length!==1)return {}
  const {slug,name,developer,expert,phases}=files[0]
  if (!slug || unit.project_slug!==slug || !name || unit.project_name!==name || !developer || unit.developer!==developer)return {}
  const phase=Array.isArray(phases) && phases.find(row=>unit.phase && row.name===unit.phase)
  const facts=scoped.knowledge.filter(row=>row.kind==="track_record" &&
    ((row.scope==="project" && row.projectId===unit.project_id) ||
     (row.scope==="phase" && phase && row.phaseId===phase.id && row.projectId===unit.project_id) ||
     (row.scope==="developer" && row.developer===developer) || row.scope==="company") &&
    typeof row.statement==="string" && row.evidence?.confirmedAt)
    .map(({scope,topic,statement,evidence})=>({scope,topic,statement,evidence,...(scope==="phase"?{phase:phase.name}:{})}))
  const reviewed_project={project_id:unit.project_id,slug,developer,
    version:scoped.release.version,sequence:scoped.release.sequence}
  return {reviewed_project,...(facts.length?{reviewed_facts:facts}:{}),...(phase?{phase:phase.name}:{}),
    ...(expert?{project_expert:expert}:{})}
}
