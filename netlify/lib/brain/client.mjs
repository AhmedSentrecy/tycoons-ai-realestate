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
  function target(id) {
    if(id===null)return endpoint
    if(channel!=='website'||typeof id!=='string'||!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))
      throw Error('invalid Brain project')
    const scoped=new URL(endpoint)
    scoped.searchParams.set('project',id)
    return scoped
  }
  const home=target(projectId)
  let active, pending, generation=0
  const offline=()=>active ? {release:active,knowledge:[],offline:true} : null
  function invalidate(){
    generation++
    active=undefined
    return null
  }
  async function request(address) {
    const headers={'X-Brain-Key':key}
    const basis=active, epoch=generation
    if (basis) headers['If-None-Match']=`"${basis.sequence}.${basis.fingerprint}"`
    let response
    try {
      response=await fetchImpl(address,{headers,signal:AbortSignal.timeout(timeout),redirect:'error',cache:'no-store'})
    } catch {return epoch===generation ? offline() : null}
    if (epoch!==generation)return null
    if (response.status>=500) return offline()
    if (response.status!==200)return invalidate()
    try {
      const {release,knowledge,bindings}=await response.json()
      if(epoch!==generation)return null
      if (!Array.isArray(knowledge)) throw Error('missing knowledge')
      // A short response can reuse only the release this particular
      // request acknowledged, never the result of a concurrent read.
      if(release.body===undefined && (!basis||basis.sequence!==release.sequence||
          basis.fingerprint!==release.fingerprint))throw Error('invalid acknowledgement')
      const row=validateRelease(channel,{...release,body:release.body===undefined ? basis.body : release.body})
      if (active && row.sequence<active.sequence) {
        if(active!==basis)return null // late response, keep the newer validated body
        throw Error('stale activation')
      }
      if(active && row.sequence===active.sequence && row.fingerprint!==active.fingerprint)
        throw Error('inconsistent activation')
      const selected=address.searchParams.get('project')
      if(selected && knowledge.some(item=>item?.projectId&&item.projectId!==selected))
        throw Error('wrong project scope')
      active=row
      if(channel==='filter' && bindings!==undefined && !Array.isArray(bindings))throw Error('invalid bindings')
      return {release:active,knowledge,offline:false,...(channel==='filter' && bindings?{bindings}:{})}
    } catch {
      return epoch===generation ? invalidate() : null
    }
  }

  return {
    read:()=>pending??=request(home).finally(()=>{pending=undefined}),
    // The same authenticated static release applies across projects.
    // Every detail request has its own facts, never shared or cached.
    readProject:id=>{
      if(id==null || (projectId!==null&&projectId!==id))throw Error('invalid Brain project')
      return request(target(id))
    }
  }
}
