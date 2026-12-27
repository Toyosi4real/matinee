export interface Mine { name: string; url: string }

/** A media server at home: this device, a .local name, or a private address. The whole name has to match, so "10.example.com" is not one. */
const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|[\w-]+\.local|10(\.\d{1,3}){3}|172\.(1[6-9]|2\d|3[01])(\.\d{1,3}){2}|192\.168(\.\d{1,3}){2})$/

/** Only real web addresses are kept, and nothing that could run as a script. */
export function valid(url: string): boolean {
  try { const u = new URL(url.replaceAll('{title}', 'x').replaceAll('{year}', '1')); return u.protocol === 'https:' || (u.protocol === 'http:' && LOCAL.test(u.hostname)) } catch { return false }
}
export const fill = (url: string, title: string, year: number | string): string => url.replaceAll('{title}', encodeURIComponent(title)).replaceAll('{year}', encodeURIComponent(String(year)))
export function read(text: string | null): Mine[] {
  try {
    const list: unknown = JSON.parse(text ?? '[]')
    return Array.isArray(list) ? list.filter((s): s is Mine => typeof s?.name === 'string' && typeof s?.url === 'string' && valid(s.url)).slice(0, 30).map((s) => ({ name: s.name.slice(0, 40), url: s.url.slice(0, 500) })) : []
  } catch { return [] }
}
