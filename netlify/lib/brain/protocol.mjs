import {createHash} from 'node:crypto'

// Same Arabic character equivalences on the server and in the Brain.
// Keep punctuation, prices and units intact while matching reviewed labels.
export const foldSpelling = value => String(value ?? '')
  .replace(/[\p{M}ـ\u200b-\u200f\u202a-\u202e\u2066-\u2069]/gu,'')
  .replace(/[أإآٱ]/gu,'ا').replace(/ى/gu,'ي').replace(/ة/gu,'ه')
  .replace(/[٠-٩۰-۹]/gu,n=>String(n.charCodeAt(0)&15))

export const channels = Object.freeze(['call','website','whatsapp','filter','orb'])
export const digest = value => createHash('sha256').update(JSON.stringify(value)).digest('hex')

// Binds the MCP text to the exact current unit and evidence used to render
// it. Not a bearer token or a persistent ID. Both servers re-read their
// own trusted sources. The private window receipt never leaves the servers.
export function selectionDigest(receipt, row) {
  const terms=row.payment_details,confirmed=terms?.confirmed_payment,rough=terms?.rough_monthly
  const evidence=row.data_provenance
  return digest([receipt,row.unit_id,row.project,row.developer,row.unit_type,row.area_sqm,
    row.delivery,row.finishing,row.listing_verified,row.availability,row.starting_price_egp,
    evidence?.source_type,evidence?.source_date,evidence?.confirmed_at,evidence?.valid_until,
    evidence?.verification_status,!!confirmed,confirmed?.spoken,confirmed?.valid_until,
    rough?.status,rough?.reason,rough?.spoken,rough?.monthly_egp])
}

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
