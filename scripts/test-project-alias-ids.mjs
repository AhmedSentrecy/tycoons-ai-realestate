import assert from 'node:assert/strict'
import { propertyNames, propertyRequest } from '../netlify/lib/brain/names.mjs'

const first = 'aaaaaaaa-0000-4000-8000-000000000001'
const second = 'aaaaaaaa-0000-4000-8000-000000000002'
const knowledge = [
  { kind: 'project', id: first, alias: 'alpha alias', name: 'Shared Project' },
  { kind: 'project', id: second, alias: 'beta alias', name: 'Shared Project' },
]
const units = [
  { project_id: first, project_name: 'Shared Project', unit_type: 'Villa' },
  { project_id: second, project_name: 'Shared Project', unit_type: 'Villa' },
]

const named = propertyRequest('alpha alias villa', knowledge)
assert.equal(named.query, 'Shared Project villa')
assert.deepEqual(named.projectIds, [first])
assert.deepEqual(units.filter(unit => named.projectIds.includes(unit.project_id)), [units[0]])
assert.equal(propertyNames('alpha alias villa', knowledge), named.query)

const selected = []
propertyRequest('alpha alias villa', knowledge, undefined, [], null, name => selected.push(name))
assert.deepEqual(selected, [{ kind: 'project', id: first, name: 'Shared Project' }])

const ambiguous = propertyRequest('shared alias villa', [
  { kind: 'project', id: first, alias: 'shared alias', name: 'Shared Project' },
  { kind: 'project', id: second, alias: 'shared alias', name: 'Shared Project' },
])
assert.deepEqual(ambiguous, { query: 'shared alias villa', projectIds: [] })

console.log('reviewed project aliases stay bound to one project ID')
