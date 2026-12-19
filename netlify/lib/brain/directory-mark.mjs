// A per-request check on the raw Supabase fields already read by the site.
// This value is never a public unit ID, credential, or source of prices.
import {digest} from './protocol.mjs'

export function directoryMark(row) {
  const text=value=>String(value??'').trim()
  return digest([row.id,row.project_id,row.project_name,row.developer,row.unit_type,
    text(row.phase),text(row.location),text(row.bedrooms_text),text(row.delivery_text),text(row.finishing),
    text(row.area_sqm),Number(row.starting_price),row.price_source_type,row.price_source_date,
    row.price_valid_until??null])
}

// The outer mark matches a project already read through Supabase. Bind the
// route and location separately because unit rows carry neither the project
// slug nor, necessarily, its canonical area.
export const directoryProject=(id,name,developer)=>digest([id,name,developer])
export const directoryRoute=(slug,location)=>digest([slug,String(location??'').trim()])
// Offer hints only trigger per-unit verification. Recheck offers actually
// rendered via their payment receipts, without dropping unaffected units.
export const directoryReceipt=({marks,identities,registry})=>[marks,identities,registry]
