/** What can be asked of the new films and series, apart from the asking itself, so it can be tested without TMDB. */
export const NEW_SORTS = { popular: 'Most popular', rated: 'Highest rated', newest: 'Newest first', oldest: 'Oldest first', votes: 'Most reviewed', az: 'Title A to Z' } as const
/** Only a sort that is on offer. "constructor" is in every object, and is not one. */
export const sortOf = (v: unknown): keyof typeof NEW_SORTS => (typeof v === 'string' && Object.hasOwn(NEW_SORTS, v) ? (v as keyof typeof NEW_SORTS) : 'popular')
/** The last day a film may have come out. "Newest first" stops at today: otherwise it opens with films nobody can see yet, above all when "This year" is chosen too. */
export const latest = (to: string | undefined, sort: string | undefined, today: string): string | undefined => {
  const end = to && `${to}-12-31`
  return sort === 'newest' ? (end && end < today ? end : today) : end
}
export type Era = [label: string, from: string, to: string]
/** The years on offer. They depend on the day they are asked for: a server that runs into January must not go on calling last year "This year". */
export const eras = (year: number): Era[] => [['This year', String(year), String(year)], ['Last 5 years', String(year - 4), String(year)], ['2010s', '2010', '2019'], ['2000s', '2000', '2009'], ['1990s', '1990', '1999'], ['1980s', '1980', '1989'], ['1970s', '1970', '1979'], ['Before 1970', '1900', '1969']]
