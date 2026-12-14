import {salesWarRoomApi as api} from "../lib/salesWarRoomApi"
import type {Lead} from "./model"

export type Agent={id:string;slug:string;name_ar?:string;name_en?:string;active:boolean}
export type Directory={team:Agent[];pipeline:Lead[]}
export const displayName=(a:Agent)=>a.name_ar||a.name_en||a.slug

// Only the owner endpoint may supply the aggregate. An agent list is not proof of ownership.
export async function ownerDirectory(token:string):Promise<Directory>{
  if(!token)throw Error("unauthorized")
  const {pipeline}=await api.getOwnerPipeline(token)
  if(!Array.isArray(pipeline))throw Error("pipeline_unavailable")
  const {agents}=await api.adminAgents(token)
  if(!Array.isArray(agents)||!agents.length)throw Error("directory_unavailable")
  return {team:agents,pipeline}
}
export function scoped(rows:Lead[],agentId:string){
  return agentId?rows.filter(x=>x.agent_id===agentId):rows
}
export function targetAgent(team:Agent[],agentId?:string){
  const a=team.find(a=>a.id===agentId)
  if(!a?.active||!a.slug)throw Error("inactive_agent")
  return a
}
// Use temporary delegation only for writes that require the agent's v3 validation.
export async function delegatedToken(token:string,a:Agent){
  const access=await api.adminAgentAccess(token,a.slug)
  if(!access.token||access.agent?.id!==a.id)throw Error("agent_mismatch")
  return access.token as string
}
