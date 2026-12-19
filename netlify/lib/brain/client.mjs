// Single authenticated deployment and channel per instance. Only reviewed static
// rules are cached. Never reuse knowledge, inventory, payments or availability.
import {channels, validateRelease} from './protocol.mjs'

export function brainClient({url,channel,key,fetchImpl=fetch,timeout=3500,projectId=null}) {
  const endpoint=new URL(url)
  if (!channels.includes(channel) || !key || key.trim()!==key || key.length<24 ||
      endpoint.search || endpoint.hash || endpoint.username || endpoint.password ||
      !(endpoint.protocol==='https:' || (endpoint.protocol==='http:' && endpoint.hostname==='127.0.0.1'))) {
    throw Error('invalid Brain configuration')
  }
  endpoint.searchParams.set('channel',channel)
  if(projectId!==null) {
    if(channel!=='website'||typeof projectId!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(projectId))
      throw Error('invalid Brain project')
    endpoint.searchParams.set('project',projectId)
  }
  let active, pending
  const offline=()=>active ? {release:active,knowledge:[],offline:true} : null

  async function request() {
    const headers={'X-Brain-Key':key}
    if (active) headers['If-None-Match']=`"${active.sequence}.${active.fingerprint}"`
    let response
    try {
      response=await fetchImpl(endpoint,{headers,signal:AbortSignal.timeout(timeout),redirect:'error',cache:'no-store'})
    } catch {return offline()}
    if (response.status>=500) return offline()
    if (response.status!==200) {
      active=undefined
      return null
    }
    try {
      const {release,knowledge}=await response.json()
      if (!Array.isArray(knowledge)) throw Error('missing knowledge')
      const row=validateRelease(channel,{...release,body:release.body===undefined ? active?.body : release.body})
      if (active && (row.sequence<active.sequence ||
        (row.sequence===active.sequence && row.fingerprint!==active.fingerprint))) throw Error('stale activation')
      active=row
      return {release:active,knowledge,offline:false}
    } catch {
      active=undefined
      return null
    }
  }
  // Concurrent callers share the read only while it is in flight.
  return {read:()=>pending??=request().finally(()=>{pending=undefined})}
}
