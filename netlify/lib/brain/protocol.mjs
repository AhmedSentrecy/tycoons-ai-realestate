import {createHash} from 'node:crypto'

export const channels = Object.freeze(['call','website','whatsapp','filter','orb'])
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')
// Same byte representation as the approved static-only checkpoint in #65.
export const fingerprint = release => digest([release.channel,release.version,release.body])
export const positive = v => Number.isSafeInteger(v) && v>0
export function validateRelease(channel, row) {
  if (!channels.includes(channel) || row?.channel!==channel ||
      !positive(row.version) || !positive(row.sequence) || typeof row.body!=='string' ||
      !row.body.trim() || row.body.length>40000 || row.fingerprint!==fingerprint(row)) {
    throw Error('invalid Brain release')
  }
  return Object.freeze({channel,version:row.version,sequence:row.sequence,body:row.body,fingerprint:row.fingerprint})
}
