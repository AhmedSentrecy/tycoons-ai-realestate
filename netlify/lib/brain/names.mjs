import {foldSpelling} from './protocol.mjs'
const termKey = value => foldSpelling(value).trim().toLowerCase().replace(/[\s-]+/gu,' ')

// Resolve reviewed aliases for property criteria. Project aliases keep their
// canonical project ID so a shared display name cannot widen a named search.
export function propertyRequest(query, knowledge, onProject, bindings = [], projectId = null, onName = null) {
  const names = new Map()
  for (const row of [...knowledge,...bindings]) {
    if (row?.kind === 'hold' && typeof row.alias === 'string') {
      names.set(termKey(row.alias), null)
      continue
    }
    if (!['area','project','unit_type','developer','phase','areas','project_names','unit_types','developer_names'].includes(row?.kind) ||
        !row.alias?.trim() || !row.name?.trim() || !/\p{L}/u.test(row.alias)) continue
    const target = { name: row.name, kind: row.kind, id: typeof row.id === 'string' ? row.id : null }
    const labels = ['project','developer','phase','area','unit_type'].includes(target.kind) ? [row.alias,row.name] : [row.alias]
    for (const label of labels) {
      const key = termKey(label)
      if (target.kind === 'phase' && projectId && row.projectId !== projectId &&
          bindings.some(b => b.kind === 'phase' && b.projectId === projectId &&
            [b.alias,b.name].some(term => termKey(term) === key))) continue
      const previous = names.get(key)
      if (previous && (previous.name !== target.name || previous.kind !== target.kind || previous.id !== target.id)) {
        names.set(key, null)
      } else if (previous !== null) {
        names.set(key, target)
      }
    }
  }
  if (names.size > 1000 && onProject) throw Error("Cannot verify project aliases")
  if (!names.size || names.size > 1000) return { query, projectIds: [] }
  const keys = [...names.keys()].sort((a,b)=>b.length-a.length)
    .map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&').replace(/ /g,'[\\s-]+'))
  const regex = new RegExp('(?<![\\p{L}\\p{N}_])(?:' + keys.join('|') + ')(?![\\p{L}\\p{N}_])','giu')
  const projectIds = new Set()
  const scopes = new Map()
  let matched = false
  const result = foldSpelling(query).replace(regex, s => {
    matched = true
    const target = names.get(termKey(s))
    if (!target) {
      if (onProject) scopes.set('hold', {kind:'hold'})
      return s
    }
    onName?.({kind:target.kind,id:target.id,name:target.name})
    if (target.kind === 'project') onProject?.(s)
    if (onProject && ['phase','developer','area','unit_type'].includes(target.kind)) {
      const scope = bindings.find(b => b.kind === target.kind && b.id === target.id && b.name === target.name)
      if (!scope) scopes.set('hold', {kind:'hold'})
      else scopes.set(scope.kind+':'+scope.id,scope)
    }
    if (target.kind === 'project' && target.id) projectIds.add(target.id)
    return target.name
  })
  return { query: matched && result.length <= 300 ? result : query, projectIds: [...projectIds],
    ...(scopes.size ? { scopes:[...scopes.values()] } : {}) }
}

// The Brain supplies the entire allowed group. Never infer that a similar
// type, a neighbouring area or a word in the description qualifies.
export function scopedProperty(unit, scopes) {
  return scopes.every(scope => {
    if (scope.kind === "developer") return scope.projectIds.includes(unit.project_id) && scope.name === unit.developer
    if (scope.kind === "phase") return scope.projectId === unit.project_id && scope.project === unit.project_name &&
      scope.developer === unit.developer && scope.name === unit.phase
    if (scope.kind !== "area" && scope.kind !== "unit_type") return false
    const value = scope.kind === "area" ? unit.location : unit.unit_type
    return !!value && scope.values.some(label => termKey(label) === termKey(value))
  })
}

export function selectedTerms(scopes) {
  const terms = scopes.filter(s => s.kind === 'area' || s.kind === 'unit_type')
  return terms.length ? Object.fromEntries(terms.map(s => [s.kind,{label:s.name,aliases:s.values}])) : undefined
}

// Backwards-compatible spelling-only helper for non-inventory callers.
export function propertyNames(query, knowledge) {
  return propertyRequest(query, knowledge).query
}
