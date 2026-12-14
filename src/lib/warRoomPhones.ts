export type Contact = {phone?: string | null, crm_phones?: string[] | null}

const callingCodes:Record<string,string>={EG:"20",SA:"966",AE:"971",KW:"965",QA:"974",BH:"973",OM:"968",US:"1",CA:"1",GB:"44",UK:"44"}

function clean(value: unknown) {
  const raw = String(value ?? "").normalize("NFKC")
    .replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/[\u061c\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g,"")
    .replace(/^\s*(?:tel:|https?:\/\/wa\.me\/)/i,"").trim()
  const prefix = raw.match(/^([a-z]{2})[\s:-]+(.+)$/i)
  const code = prefix && callingCodes[prefix[1].toUpperCase()]
  if (!prefix || !code) return raw
  const number=prefix[2].replace(/^00/,"+")
  if (number.startsWith("+")) return number
  const digits=number.replace(/\D/g,"")
  return "+"+(digits.startsWith(code) && digits.length>10 ? digits : code+digits.replace(/^0/,""))
}

export function phoneDigits(value: unknown) {
  return clean(value).replace(/\D/g,"")
}

export function phoneQuery(value: unknown) {
  const text = clean(value)
  return /^[\d\s+()./‐-―-]+$/.test(text) && phoneDigits(text).length >= 5
}

// Keep explicit international numbers intact, including non-Egyptian contacts.
export function dialDigits(value: unknown) {
  const s = clean(value)
  const d = phoneDigits(s).replace(/^00(?=\d{8})/,"")
  if (/^(20|966|971|44)0\d{9,10}$/.test(d)) return d.replace(/^(20|966|971|44)0/,"$1")
  if (/^01[0125]\d{8}$/.test(d)) return "2"+d
  if (/^1[0125]\d{8}$/.test(d) && !/^(?:\+|00)/.test(s)) return "20"+d
  return d
}

export function contactPhones(row: Contact) {
  const seen = new Set<string>()
  return [row.phone || "", ...(Array.isArray(row.crm_phones) ? row.crm_phones : [])].filter(p => {
    const key = dialDigits(p)
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export function matchesPhone(row: Contact, query: unknown, suffixOnly = false) {
  if (!phoneQuery(query)) return false
  const raw = phoneDigits(query)
  const q = dialDigits(query)
  const local = raw.replace(/^0/,"")
  return contactPhones(row).some(p => {
    const d = dialDigits(p)
    if (d === q || phoneDigits(p) === raw) return true
    if (raw.length <= 8) return suffixOnly ? d.endsWith(raw) : d.includes(raw)
    if (/^(?:\+|00)/.test(clean(query))) return false
    return d.endsWith(raw) || (local.length >= 8 && d.endsWith(local) && d.length-local.length<=3)
  })
}
