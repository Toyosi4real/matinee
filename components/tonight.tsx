'use client'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { useCatalogue } from '@/lib/cards'
import { clock, decade, runtime, type Film } from '@/lib/film'
import { namer } from '@/lib/names'
import { ROOMS } from '@/lib/room'
import { useSaved } from '@/lib/store'
import { FEATURE, GAPS, LONGEST_NIGHT, SHORTEST_NIGHT, SILENT, emptyBrief, fromParams, leftOut, minutesTo, parseTime, plan, programme, swap, toParams, type Brief, type Choice, type Night, type Programme, type Slot } from '@/lib/tonight'
import { Check, Close, Dice, Lock, People, Play, Right, Share, Swap } from './icons'
import { Player } from './player'
import { Still } from './still'

const PRESETS = [60, 90, 120, 150, 180, 240]
const ROLES: Record<Slot['role'], string> = { opener: 'Opener', interlude: 'Interlude', feature: 'Feature', main: 'Main feature', short: 'Short' }
const span = (seconds: number): string => runtime(Math.max(1, Math.round(seconds / 60)))
const minuteOf = (d: Date): number => d.getHours() * 60 + d.getMinutes()
const atMinute = (day: Date, minute: number): Date => { const d = new Date(day); d.setHours(Math.floor(minute / 60), minute % 60, 0, 0); return d }
const hour = (d: Date): string => d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })
const newSeed = (): number => Math.floor(Math.random() * 999_983) + 1
const two = (n: number): string => String(n).padStart(2, '0')

/** The time, kept current, so the programme's clock is always the one on the wall. */
function useNow(): Date | null {
  const [now, setNow] = useState<Date | null>(null)
  useEffect(() => { setNow(new Date()); const tick = setInterval(() => setNow(new Date()), 15_000); return () => clearInterval(tick) }, [])
  return now
}

/** Chips with three states: no wish, wanted, and to be avoided. One press asks for it, a second rules it out, a third clears it. */
function Wishes({ label, choice, options, brief, onChange }: { label: string; choice: Choice; options: [value: string, text: string][]; brief: Brief; onChange: (choice: Choice, want: string[], avoid: string[]) => void }) {
  const want = brief.want[choice]
  const avoid = brief.avoid[choice]
  const turn = (v: string): void => {
    if (want.includes(v)) onChange(choice, want.filter((x) => x !== v), [...avoid, v])
    else if (avoid.includes(v)) onChange(choice, want, avoid.filter((x) => x !== v))
    else onChange(choice, [...want, v], avoid)
  }
  return (
    <div className="tn-wish" role="group" aria-label={label}>
      <p className="tn-label">{label}{want.length + avoid.length > 0 && <i>{want.length + avoid.length}</i>}</p>
      <div className="chips">
        {options.map(([v, text]) => {
          const state = want.includes(v) ? 'want' : avoid.includes(v) ? 'avoid' : ''
          return (
            <button type="button" key={v} className={`chip tn-chip ${state}`} aria-pressed={state === 'want' ? 'true' : state === 'avoid' ? 'mixed' : 'false'} aria-label={`${text}: ${state === 'want' ? 'wanted' : state === 'avoid' ? 'avoided' : 'no wish'}`} onClick={() => turn(v)}>
              {state === 'want' && <Check width={14} height={14} />}{state === 'avoid' && <Close width={13} height={13} />}{text}
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** The night itself: each film in the existing player, an intermission counting down between them, and the running order beneath. */
function Screening({ slots, at, onShow, onLeave, onAnother }: { slots: Slot[]; at: number; onShow: (index: number) => void; onLeave: () => void; onAnother: () => void }) {
  const slot = slots[at]!
  const next = slots[at + 1]
  const [film, setFilm] = useState<Film | null>(null)
  const [lost, setLost] = useState(false)
  const [attempt, setAttempt] = useState(0)
  const [ends, setEnds] = useState<number | null>(null)
  const [whole, setWhole] = useState(0)
  const [left, setLeft] = useState(0)
  const [over, setOver] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const id = slot.film.id

  useEffect(() => {
    let live = true
    setFilm(null); setLost(false); setEnds(null); setOver(false)
    fetch(`/api/film/${encodeURIComponent(id)}`).then(async (r) => { if (!r.ok) throw new Error('gone'); return (await r.json()) as Film }).then((f) => live && setFilm(f), () => live && setLost(true))
    return () => { live = false }
  }, [id, attempt])
  useEffect(() => { top.current?.scrollIntoView({ block: 'start' }) }, [at])
  // The intermission is measured against the clock, so it stays true in a tab left in the background.
  useEffect(() => {
    if (ends === null) return
    const tick = (): void => { const s = Math.ceil((ends - Date.now()) / 1000); if (s <= 0) { setEnds(null); onShow(at + 1) } else setLeft(s) }
    tick()
    const timer = setInterval(tick, 250)
    return () => clearInterval(timer)
  }, [ends, at, onShow])

  const ended = (): void => {
    if (!next) { setOver(true); return }
    if (slot.pause === 0) { onShow(at + 1); return }
    setWhole(slot.pause); setLeft(slot.pause); setEnds(Date.now() + slot.pause * 1000)
  }
  const round = 2 * Math.PI * 52
  return (
    <div className="wrap tn-night" ref={top}>
      {over ? (
        <div className="tn-screen tn-end">
          <div>
            <p className="eyebrow">The end</p>
            <h2 className="display">That was the night</h2>
            <p>{slots.length} {slots.length === 1 ? 'film' : 'films'}, {span(slots.reduce((n, s) => n + s.film.seconds, 0))} of cinema. Lights up.</p>
            <div className="tn-screen-go"><button type="button" className="btn main" onClick={onAnother}><Dice width={18} height={18} />Plan another night</button><button type="button" className="btn glass" onClick={onLeave}>Back to the programme</button></div>
          </div>
        </div>
      ) : ends !== null && next ? (
        <div className="tn-screen tn-inter">
          <span className="tn-screen-pic" aria-hidden="true"><Still film={next.film} width={1280} eager /></span>
          <div>
            <p className="eyebrow">{slot.pause >= 120 ? 'Intermission' : 'A short pause'}</p>
            <div className="tn-ring" role="timer" aria-label={`The next film starts in ${clock(left)}`}>
              <svg viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="52" /><circle cx="60" cy="60" r="52" strokeDasharray={round} strokeDashoffset={round * (1 - Math.min(1, left / Math.max(1, whole)))} /></svg>
              <b>{clock(left)}</b>
            </div>
            <h2>Next: {next.film.title} <span>({next.film.year})</span></h2>
            <p>{next.why}</p>
            <div className="tn-screen-go">
              <button type="button" className="btn main" onClick={() => { setEnds(null); onShow(at + 1) }}><Play width={18} height={18} />Start it now</button>
              <button type="button" className="btn glass" onClick={() => { setEnds((e) => (e ?? Date.now()) + 60_000); setWhole((w) => w + 60) }}>One more minute</button>
            </div>
          </div>
        </div>
      ) : film ? <Player key={film.id} film={film} autoPlay onEnd={ended} />
        : lost ? <div className="tn-screen tn-end"><div><h2 className="display">This film could not be loaded</h2><p>Check your connection and try again.</p><div className="tn-screen-go"><button type="button" className="btn main" onClick={() => setAttempt((n) => n + 1)}>Try again</button></div></div></div>
          : <div className="tn-screen" role="status" aria-label="Loading the film"><div className="p-spin" /></div>}

      <div className="tn-now">
        <div>
          <p className="eyebrow">Tonight · film {at + 1} of {slots.length} · {ROLES[slot.role]}</p>
          <h1>{slot.film.title} <span className="muted">({slot.film.year})</span></h1>
          <p className="tn-why">{slot.why}</p>
        </div>
        <div className="tn-now-go">
          {next && ends === null && !over && <button type="button" className="btn small" onClick={ended}>Skip the rest of this film</button>}
          <Link href={`/film/${id}`} className="btn small">About the film</Link>
          <button type="button" className="btn small" onClick={onLeave}>Back to the programme</button>
        </div>
      </div>
      <ol className="tn-run" aria-label="Running order">
        {slots.map((s, i) => (
          <li key={s.film.id} className={i === at && !over ? 'on' : i < at || over ? 'seen' : ''}>
            <button type="button" onClick={() => { if (i !== at) onShow(i); else if (over || ends !== null) setAttempt((n) => n + 1) }} aria-current={i === at && !over ? 'true' : undefined}>
              <i>{i < at || over ? <Check width={14} height={14} /> : i + 1}</i>
              <span><b>{s.film.title}</b><small>{ROLES[s.role]} · {span(s.film.seconds)}{i === at && !over ? (ends !== null ? ' · finished' : ' · now showing') : ''}</small></span>
            </button>
            {s.pause > 0 && <em>{s.pause >= 120 ? `Intermission, ${span(s.pause)}` : 'Short pause'}</em>}
          </li>
        ))}
      </ol>
    </div>
  )
}

export function Tonight() {
  const params = useSearchParams()
  const key = params.toString()
  const night = useMemo(() => fromParams(new URLSearchParams(key)), [key])
  const seeded = params.has('seed')
  const { data, failed, retry } = useCatalogue()
  const saved = useSaved()
  const router = useRouter()
  const now = useNow()
  const [skip, setSkip] = useState<string[]>([])
  const [note, setNote] = useState('')
  const [typed, setTyped] = useState('')
  const [wrong, setWrong] = useState(false)
  const [busy, setBusy] = useState(false)
  const [fine, setFine] = useState(false)
  const said = useRef<ReturnType<typeof setTimeout>>(undefined)
  useEffect(() => () => clearTimeout(said.current), [])
  useEffect(() => { setFine(matchMedia('(min-width: 1181px)').matches) }, [])

  const name = useMemo(() => (data ? namer(data.tree) : (_: string, v: string): string => v), [data])
  const watched = useMemo(() => saved.history.map((h) => h.id), [saved.history])
  const out = (seen: boolean): string[] => leftOut(watched, saved.disliked, seen)
  const write = (n: Night): void => history.replaceState(null, '', `/tonight?${toParams(n)}`)
  const made = (n: Night): Night => {
    if (!data) return n
    const films = plan(data.films, n.brief, { name, seen: out(n.seen), keep: n.kept }).slots.map((s) => s.film.id)
    return { ...n, films, kept: n.kept.filter((id) => films.includes(id)), showing: null }
  }
  // A first visit, or a link that carries wishes but no films: plan it, and put the result in the address so it can be shared.
  useEffect(() => {
    if (!data || night.films.some((id) => data.byId.has(id))) return
    const next = toParams(made(seeded ? night : { ...night, brief: { ...night.brief, seed: newSeed() } }))
    if (next !== key) history.replaceState(null, '', `/tonight?${next}`)
  }, [data, key]) // eslint-disable-line react-hooks/exhaustive-deps

  const shown = useMemo((): Programme | null => {
    if (!data) return null
    const films = night.films.map((id) => data.byId.get(id)).filter((f) => f !== undefined)
    if (films.length) return programme(data.films, films, night.brief, name)
    return seeded ? plan(data.films, night.brief, { name, seen: leftOut(watched, saved.disliked, night.seen) }) : null
  }, [data, night, name, seeded, watched, saved.disliked])
  const order = useMemo(() => shown?.slots.map((s) => s.film.id) ?? [], [shown])
  const options = useMemo(() => {
    if (!data) return null
    const decades = [...new Set(data.films.map((f) => decade(f.year)))].sort((a, b) => a - b)
    const spoken = new Map<string, number>()
    for (const f of data.films) if (!f.silent) for (const l of f.languages) spoken.set(l, (spoken.get(l) ?? 0) + 1)
    return {
      genre: data.tree.genres.map((g): [string, string] => [g.id, g.name]),
      decade: decades.map((d): [string, string] => [String(d), `${d}s`]),
      language: [[SILENT, 'Silent'] as [string, string], ...[...spoken].sort((a, b) => b[1] - a[1]).slice(0, 11).map(([l]): [string, string] => [l, l])],
    }
  }, [data])

  if (failed) return <div className="empty wrap"><h2>The catalogue could not be loaded</h2><p>Check your connection and try again.</p><button type="button" className="btn main" onClick={retry}>Try again</button></div>
  if (!data || !shown || !options) return <div className="wrap tonight" role="status" aria-label="Planning tonight"><header className="page-head"><p className="eyebrow">Film night planner</p><h1 className="display">Tonight</h1></header><div className="tn"><div className="ghost tn-ghost" /><div className="tn-ghosts"><div className="ghost" /><div className="ghost" /><div className="ghost" /></div></div></div>

  const say = (text: string): void => { setNote(text); clearTimeout(said.current); said.current = setTimeout(() => setNote(''), 4000) }
  const change = (patch: Partial<Brief>, more: Partial<Night> = {}): void => { setSkip([]); setNote(''); write(made({ ...night, ...more, brief: { ...night.brief, ...patch } })) }
  const live = { name, seen: out(night.seen) }
  const trade = (slot: Slot): void => {
    const next = swap(data.films, night.brief, order, slot.film.id, { ...live, skip })
    if (!next) { say(`Nothing else fits in place of ${slot.film.title}.`); return }
    setSkip([...skip, slot.film.id])
    const came = next.slots.find((s) => !order.includes(s.film.id))
    write({ ...night, films: next.slots.map((s) => s.film.id) })
    if (came) say(`${slot.film.title} out, ${came.film.title} in.`)
  }
  const hold = (id: string): void => write({ ...night, films: order, kept: night.kept.includes(id) ? night.kept.filter((x) => x !== id) : [...night.kept, id] })
  const begins = night.at ?? (now ? minuteOf(now) : 0)
  const start = now ? (night.at === null ? now : atMinute(now, night.at)) : null
  const when = (seconds: number): string => (start ? hour(new Date(start.getTime() + seconds * 1000)) : '··:··')
  const type = (e: React.FormEvent): void => {
    e.preventDefault()
    const read = parseTime(typed, begins)
    if (!read) { setWrong(true); return }
    setWrong(false); setTyped(''); change({ minutes: read.minutes }, { until: read.until })
  }
  // Moving the start keeps the hour to be done by, when there is one, and changes the time there is.
  const startAt = (at: number | null): void => {
    const from = at ?? (now ? minuteOf(now) : 0)
    const left = night.until === null ? null : minutesTo(night.until, from)
    const fits = left !== null && left >= SHORTEST_NIGHT
    change(fits ? { minutes: Math.min(LONGEST_NIGHT, left) } : {}, { at, until: fits ? night.until : null })
  }
  const together = async (): Promise<void> => {
    setBusy(true)
    try {
      const r = await fetch(`${ROOMS}/rooms`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ film: order[0] }) })
      const d = (await r.json()) as { code?: string; error?: string }
      if (!r.ok || !d.code) throw new Error(d.error ?? 'The room could not be opened')
      router.push(`/room/${d.code}`)
    } catch (e) { say(e instanceof TypeError ? 'Watch together is not running right now' : (e as Error).message); setBusy(false) }
  }
  const share = async (): Promise<void> => {
    const url = `${location.origin}/tonight?${toParams({ ...night, films: order, showing: null })}`
    try { if (navigator.share && matchMedia('(pointer: coarse)').matches) await navigator.share({ title: 'Tonight on Matinee', url }); else { await navigator.clipboard.writeText(url); say('Link copied. It opens this exact programme.') } } catch (e) { if ((e as Error).name !== 'AbortError') say('The link could not be copied. Copy it from the address bar.') }
  }

  if (night.showing !== null && shown.slots[night.showing]) {
    return <Screening slots={shown.slots} at={night.showing} onShow={(i) => write({ ...night, films: order, showing: Math.min(i, order.length - 1) })} onLeave={() => write({ ...night, films: order, showing: null })} onAnother={() => change({ seed: newSeed() })} />
  }

  const { brief } = night
  const budget = brief.minutes * 60
  const wishes = [...Object.values(brief.want), ...Object.values(brief.avoid)].reduce((n, l) => n + l.length, 0)
  const left = night.until !== null && night.at === null && now ? minutesTo(night.until, minuteOf(now)) : null
  const behind = left !== null && left < brief.minutes && left * 60 < shown.total
  const suits = brief.mood ? shown.slots.filter((s) => s.film.moods.includes(brief.mood)).length : 0
  const mine = shown.slots.filter((s) => watched.includes(s.film.id)).length
  const pick = (choice: Choice, want: string[], avoid: string[]): void => change({ want: { ...brief.want, [choice]: want }, avoid: { ...brief.avoid, [choice]: avoid } })

  return (
    <div className="wrap tonight">
      <header className="page-head">
        <p className="eyebrow">Film night planner</p>
        <h1 className="display">Tonight</h1>
        <p className="muted">Say how long you have and what you are in the mood for. Matinee builds a programme from the {data.films.length.toLocaleString('en')} free films that fills the time without running over.</p>
      </header>
      <div className="tn">
        <section className="tn-brief" aria-label="Your evening">
          <div className="tn-time">
            <p className="tn-label">How long have you got?</p>
            <p className="tn-big"><b className="display">{runtime(brief.minutes)}</b><span>{night.until !== null ? `done by ${hour(atMinute(now ?? new Date(0), night.until))}` : `until about ${when(budget)}`}</span></p>
            <input type="range" className="tn-range" min={SHORTEST_NIGHT} max={LONGEST_NIGHT} step={5} value={brief.minutes} aria-label="Time you have, in minutes" aria-valuetext={runtime(brief.minutes)}
              style={{ '--fill': `${((brief.minutes - SHORTEST_NIGHT) / (LONGEST_NIGHT - SHORTEST_NIGHT)) * 100}%` } as React.CSSProperties} onChange={(e) => change({ minutes: Number(e.target.value) }, { until: null })} />
            <div className="chips">{PRESETS.map((m) => <button type="button" key={m} className={`chip${brief.minutes === m && night.until === null ? ' on' : ''}`} aria-pressed={brief.minutes === m && night.until === null} onClick={() => change({ minutes: m }, { until: null })}>{runtime(m).replace(' min', '')}</button>)}</div>
            <form className={`tn-type${wrong ? ' wrong' : ''}`} onSubmit={type}>
              <input value={typed} onChange={(e) => { setTyped(e.target.value); setWrong(false) }} placeholder="Or type it: 1h45, until 23:15" aria-label="Type the time you have, or the hour to be done by" aria-invalid={wrong} maxLength={40} autoComplete="off" />
              <button type="submit" className="btn small" disabled={!typed.trim()}>Set</button>
            </form>
            {wrong && <p className="tn-hint" role="alert">Try “2h30”, “100 min” or “until 23:15”. A night is ten minutes to eight hours.</p>}
            <label className="tn-start"><span>Starting</span>
              <input type="time" value={night.at === null ? '' : `${two(Math.floor(night.at / 60))}:${two(night.at % 60)}`} aria-label="Starting time" onChange={(e) => { const m = /^(\d\d):(\d\d)$/.exec(e.target.value); startAt(m ? Number(m[1]) * 60 + Number(m[2]) : null) }} />
              {night.at === null ? <em>now</em> : <button type="button" onClick={() => startAt(null)}>Start now instead</button>}
            </label>
          </div>
          <div role="group" aria-label="Mood">
            <p className="tn-label">In the mood for</p>
            <div className="chips tn-moods">
              <button type="button" className={`chip${brief.mood ? '' : ' on'}`} aria-pressed={!brief.mood} onClick={() => change({ mood: '' })}>Anything good</button>
              {data.tree.moods.map((m) => <button type="button" key={m.id} className={`chip${brief.mood === m.id ? ' on' : ''}`} aria-pressed={brief.mood === m.id} title={m.line} onClick={() => change({ mood: brief.mood === m.id ? '' : m.id })}>{m.name}</button>)}
            </div>
          </div>
          <details className="tn-more" open={fine} onToggle={(e) => setFine(e.currentTarget.open)}>
            <summary>Fine-tune{wishes > 0 && <i>{wishes}</i>}<small>Genres, decades, languages, intermissions</small></summary>
            <div className="tn-fine">
            <p className="tn-hint">Press once to ask for something, twice to keep it out of the night.</p>
            <Wishes label="Genres" choice="genre" options={options.genre} brief={brief} onChange={pick} />
            <Wishes label="Decades" choice="decade" options={options.decade} brief={brief} onChange={pick} />
            <Wishes label="Languages" choice="language" options={options.language} brief={brief} onChange={pick} />
            <div role="group" aria-label="Intermission after each feature">
              <p className="tn-label">Intermission after each feature</p>
              <div className="chips">{GAPS.map((g) => <button type="button" key={g} className={`chip${brief.gap === g ? ' on' : ''}`} aria-pressed={brief.gap === g} onClick={() => change({ gap: g })}>{g ? `${g} min` : 'None'}</button>)}</div>
            </div>
            <label className="tn-check"><input type="checkbox" checked={night.seen} onChange={() => change({}, { seen: !night.seen })} /><span>Include films I have already watched<small>{watched.length === 0 ? 'Nothing in your history yet.' : night.seen ? `${watched.length} from your history may come back.` : `${watched.length} from your history ${watched.length === 1 ? 'is' : 'are'} left out.`}</small></span></label>
            {(wishes > 0 || brief.mood || brief.gap !== 10) && <button type="button" className="tn-clear" onClick={() => change({ ...emptyBrief(), minutes: brief.minutes, seed: brief.seed })}>Clear every wish</button>}
            </div>
          </details>
        </section>

        <section className="tn-plan" aria-label="Tonight's programme">
          {shown.slots.length === 0 ? (
            <div className="empty"><h2>No film fits all of that</h2><p>{brief.minutes < 20 ? 'There is very little time. Give the night a few more minutes, or ask for less.' : 'Nothing in the collection meets every wish in this much time. Drop a wish or two, or allow films you have already watched.'}</p><button type="button" className="btn main" onClick={() => change({ ...emptyBrief(), minutes: Math.max(30, brief.minutes), seed: brief.seed }, { seen: night.seen })}>Clear every wish</button></div>
          ) : (
            <>
              <div className="tn-marquee">
                <p className="eyebrow">{shown.slots.length === 1 ? 'One film' : `${shown.slots.length} films`} · {span(shown.total)}{shown.slots.length > 1 && brief.gap > 0 ? ', pauses included' : ''}</p>
                <h2 className="display"><span>{when(0)}</span><Right width={30} height={30} /><span>{when(shown.total)}</span></h2>
                <div className={`tn-fit${shown.spare < 0 ? ' over' : ''}`} role="img" aria-label={`The programme fills ${span(shown.total)} of ${runtime(brief.minutes)}`}>
                  {shown.slots.flatMap((s) => [
                    <i key={s.film.id} className={s.film.seconds >= FEATURE ? 'f' : 's'} style={{ flexGrow: s.film.seconds }} title={`${s.film.title}, ${span(s.film.seconds)}`} />,
                    ...(s.pause ? [<i key={`${s.film.id}p`} className="p" style={{ flexGrow: s.pause }} title={`Pause, ${span(s.pause)}`} />] : []),
                  ])}
                  {shown.spare > 0 && <i className="x" style={{ flexGrow: shown.spare }} title="Time to spare" />}
                </div>
                <p className="tn-sum" aria-live="polite">
                  {shown.spare < 0 ? <b className="tn-warn">Runs {span(-shown.spare)} over the {runtime(brief.minutes)} you have.</b> : shown.spare < 60 ? <b>Fits your {runtime(brief.minutes)} to the minute.</b> : <b>{span(shown.spare)} to spare of your {runtime(brief.minutes)}.</b>}
                  {brief.mood && <span> {suits === shown.slots.length ? (suits === 1 ? 'The film matches' : 'Every film matches') : suits === 0 ? 'No film that fits matches' : `${suits} of ${shown.slots.length} films match${suits === 1 ? 'es' : ''}`} “{name('mood', brief.mood)}”.</span>}
                  {mine > 0 && <span> {mine === 1 ? 'One of these is' : `${mine} of these are`} in your history.</span>}
                </p>
                {behind && <p className="tn-late" role="status">Started now, this would end at {when(shown.total)}, after {hour(atMinute(now!, night.until!))}. <button type="button" onClick={() => (left! >= SHORTEST_NIGHT ? change({ minutes: left! }) : change({}, { until: null }))}>Fit it to the time left</button></p>}
                <div className="tn-go">
                  <button type="button" className="btn main" onClick={() => { write({ ...night, films: order, showing: 0 }); scrollTo({ top: 0 }) }}><Play width={18} height={18} />Start the night</button>
                  <button type="button" className="btn" onClick={() => change({ seed: newSeed() })}><Dice />Reshuffle</button>
                  {ROOMS && <button type="button" className="btn" onClick={together} disabled={busy} title="Opens a room on the first film"><People />Watch together</button>}
                  <button type="button" className="btn" onClick={share}><Share />Share</button>
                </div>
                <p className="tn-note" role="status">{note}</p>
              </div>
              <ol className="tn-bill">
                {shown.slots.map((s, i) => {
                  const kept = night.kept.includes(s.film.id)
                  return (
                    <li key={s.film.id} className={`tn-slot ${s.role}${kept ? ' kept' : ''}`} style={{ '--i': i } as React.CSSProperties}>
                      <div className="tn-when"><b>{when(s.start)}</b><small>to {when(s.end)}</small></div>
                      <Link href={`/film/${s.film.id}`} className="tn-pic" aria-label={`About ${s.film.title}`} prefetch={false}><Still film={s.film} width={500} eager={i < 3} /><span>{span(s.film.seconds)}</span></Link>
                      <div className="tn-text">
                        <p className="eyebrow">{ROLES[s.role]}{kept && <em><Lock width={12} height={12} />Locked</em>}</p>
                        <h3><Link href={`/film/${s.film.id}`} prefetch={false}>{s.film.title}</Link> <span>({s.film.year})</span></h3>
                        <p className="tn-why">{s.why}</p>
                      </div>
                      <div className="tn-acts">
                        <button type="button" className="btn small" onClick={() => trade(s)} disabled={kept} title={kept ? 'Unlock it to swap it' : `Another ${s.film.seconds >= FEATURE ? 'feature' : 'short'} that still fits`} aria-label={`Swap ${s.film.title} for another film that fits`}><Swap width={17} height={17} />Swap</button>
                        <button type="button" className="btn small" aria-pressed={kept} onClick={() => hold(s.film.id)} title="A locked film stays when the night is planned again" aria-label={`${kept ? 'Unlock' : 'Lock'} ${s.film.title}`}><Lock width={16} height={16} />{kept ? 'Locked' : 'Lock'}</button>
                      </div>
                      {s.pause > 0 && <p className="tn-pause"><span>{s.pause >= 120 ? 'Intermission' : 'Short pause'} · {span(s.pause)}</span></p>}
                    </li>
                  )
                })}
                <li className="tn-lights"><span>Lights up at {when(shown.total)}</span></li>
              </ol>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
