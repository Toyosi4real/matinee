/** What can be asked of the new films and series, apart from the asking itself, so it can be tested without TMDB. */
export type Era = [label: string, from: string, to: string]
/** The years on offer. They depend on the day they are asked for: a server that runs into January must not go on calling last year "This year". */
export const eras = (year: number): Era[] => [['This year', String(year), String(year)], ['Last 5 years', String(year - 4), String(year)], ['2010s', '2010', '2019'], ['2000s', '2000', '2009'], ['1990s', '1990', '1999'], ['1980s', '1980', '1989'], ['1970s', '1970', '1979'], ['Before 1970', '1900', '1969']]
