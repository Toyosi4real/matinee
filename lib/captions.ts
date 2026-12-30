export interface Track { lang: string }
/** The subtitles to start a film with: the language chosen last time, unless subtitles were switched off since or this film has none in it. */
export const captionsAtStart = (tracks: Track[], last: string, off: boolean): string => (!off && tracks.some((t) => t.lang === last) ? last : '')
/** The subtitles to switch on when only "on" was asked for: the last language if this film has it, then English, then whatever there is. */
export const captionsOn = (tracks: Track[], last: string): string => [last, 'en', tracks[0]?.lang].find((l) => tracks.some((t) => t.lang === l)) ?? ''
