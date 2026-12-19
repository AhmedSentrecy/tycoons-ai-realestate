// Apply reviewed aliases from one response to property criteria only. An
// ambiguous name remains a question for the user. Never rewrite IDs or numbers.
export function propertyNames(query, knowledge) {
  const names = new Map()
  for (const row of knowledge) {
    if (!['area','project','unit_type','developer','phase','areas','project_names','unit_types','developer_names'].includes(row?.kind) ||
        !row.alias?.trim() || !row.name?.trim() || !/\p{L}/u.test(row.alias)) continue
    const key = row.alias.toLowerCase()
    names.set(key, names.has(key) && names.get(key) !== row.name ? null : row.name)
  }
  if (!names.size || names.size>1000) return query
  const keys = [...names.keys()].sort((a,b)=>b.length-a.length)
    .map(s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'))
  const regex = new RegExp('(?<![\\p{L}\\p{N}_])(?:' + keys.join('|') + ')(?![\\p{L}\\p{N}_])','giu')
  const result = query.replace(regex, s=>names.get(s.toLowerCase()) || s)
  return result.length<=300 ? result : query
}
