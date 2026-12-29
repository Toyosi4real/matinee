import type { Tree } from './film.ts'
import { KINDS, LENGTHS, type Group } from './browse.ts'

/** Turns a stored value into the words people see. */
export function namer(tree: Tree): (group: string, value: string) => string {
  const known = new Map<string, string>()
  for (const g of tree.genres) {
    known.set(`genre:${g.id}`, g.name)
    for (const b of g.branches) known.set(`branch:${b.id}`, b.name)
  }
  for (const m of tree.moods) known.set(`mood:${m.id}`, m.name)
  for (const l of LENGTHS) known.set(`length:${l.id}`, l.name)
  for (const k of KINDS) known.set(`kind:${k.id}`, k.name)
  return (group, value) => known.get(`${group}:${value}`) ?? (group === 'decade' ? `${value}s` : value)
}
export const GROUP_NAMES: Record<Group, string> = { genre: 'Genre', branch: 'Type', mood: 'Mood', decade: 'Decade', country: 'Country', language: 'Language', length: 'Length', kind: 'Picture and sound', studio: 'Studio', director: 'Director', actor: 'Actor' }

/** Countries that are said with "the": unions, republics, kingdoms and empires, and a few plural names. */
export const THE = /^(United |Soviet |Republic |Kingdom |Netherlands$|Philippines$)|(Republic|Empire|Indies)$/

/** Why a film is suggested, in a few words. */
export function reason(tree: Tree): (kind: string, value: string) => string {
  const name = namer(tree)
  return (kind, value) => {
    switch (kind) {
      case 'director': return `also directed by ${value}`
      case 'actor': return `also with ${value}`
      case 'studio': return `also made by ${value}`
      case 'country': return `also from ${THE.test(value) ? 'the ' : ''}${value}`
      case 'decade': return `also from the ${value}s`
      default: return `more ${name(kind, value).toLowerCase()}`
    }
  }
}
