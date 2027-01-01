'use client'
import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ARRANGE, arrange, browse, fold, fromParams, GROUPS, KINDS, LENGTHS, picked, SORTS, toParams, toggle, type Arrange, type Group, type Query, type Sort } from '@/lib/browse'
import { useCatalogue } from '@/lib/cards'
import { GROUP_NAMES, namer } from '@/lib/names'
import { didYouMean } from '@/lib/spelling'
import { FilmCard } from './card'
import { Close, Dice, Gear, Search } from './icons'
import { Row } from './row'

const ORDER: Group[] = ['genre', 'branch', 'mood', 'decade', 'length', 'kind', 'country', 'language', 'director', 'actor', 'studio']
const OPEN = new Set<Group>(['genre', 'branch', 'mood', 'decade', 'length'])
const PAGE = 60
/** As many choices as one group lists at once. There are thousands of actors; the box above them finds the rest. */
const MOST = 200

/** How far down each list of films was opened, so that Back from a film returns to the same place in it and not to the top. */
const depth = new Map<string, number>()

function Facet({ group, options, chosen, name, onPick }: { group: Group; options: [string, number][]; chosen: string[]; name: (v: string) => string; onPick: (v: string) => void }) {
  const [all, setAll] = useState(false)
  const [find, setFind] = useState('')
  // Once open, a group stays open until it is closed by hand. Taking away its last choice must not fold it up under the pointer.
  const [open, setOpen] = useState(OPEN.has(group) || chosen.length > 0)
  useEffect(() => { if (chosen.length > 0) setOpen(true) }, [chosen.length])
  const long = options.length > 20
  const wanted = fold(find)
  const list = options.filter(([v]) => !wanted || fold(name(v)).includes(wanted))
  const top = all || wanted ? list.slice(0, MOST) : list.slice(0, 8)
  // A choice that is in force is always there to be seen and taken back, however few films it has.
  const shown = wanted ? top : [...list.filter((o) => chosen.includes(o[0]) && !top.includes(o)), ...top]
  if (options.length === 0) return null
  return (
    <details className="facet" open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>{GROUP_NAMES[group]}{chosen.length > 0 && <i>{chosen.length}</i>}</summary>
      {long && <label className="facet-find"><Search width={14} height={14} /><input value={find} onChange={(e) => setFind(e.target.value)} placeholder={`Find a ${GROUP_NAMES[group].toLowerCase()}`} aria-label={`Find a ${GROUP_NAMES[group].toLowerCase()}`} /></label>}
      <ul>
        {shown.map(([v, n]) => (
          <li key={v}><label className={n === 0 ? 'none' : ''}><input type="checkbox" checked={chosen.includes(v)} onChange={() => onPick(v)} /><span>{name(v)}</span><small>{n.toLocaleString('en')}</small></label></li>
        ))}
      </ul>
      {!wanted && list.length > 8 && <button type="button" className="facet-more" onClick={() => setAll(!all)}>{all ? 'Show fewer' : list.length > MOST ? `Show ${MOST} of ${list.length.toLocaleString('en')}` : `Show all ${list.length}`}</button>}
      {(all || wanted) && list.length > MOST && <p className="facet-none">These are the {MOST} with the most films. Type a name to find the others.</p>}
      {wanted && list.length === 0 && <p className="facet-none">Nothing matches.</p>}
    </details>
  )
}

export function Browse() {
  const params = useSearchParams()
  const key = params.toString()
  const q = useMemo(() => fromParams(new URLSearchParams(key)), [key])
  const { data, failed, retry } = useCatalogue()
  const [text, setText] = useState(q.text)
  const [shown, setShown] = useState(() => depth.get(key) ?? PAGE)
  const [sheet, setSheet] = useState(false)
  const more = useRef<HTMLDivElement>(null)
  const set = (next: Query): void => { const s = toParams(next); history.replaceState(null, '', s ? `/browse?${s}` : '/browse') }

  // The address keeps the words without the space after them. The box must not lose it, or the next word is glued to the last.
  const list = useRef(key)
  useEffect(() => { if (list.current !== key) { list.current = key; setShown(PAGE) } setText((typed) => (typed.trim() === q.text ? typed : q.text)) }, [key, q.text])
  useEffect(() => { if (list.current === key) depth.set(key, shown) }, [key, shown])
  // The tab, the history and a bookmark say what was chosen, as the heading does.
  const heading = useMemo(() => {
    const own = picked(q)
    return [...(q.text ? [`“${q.text}”`] : []), ...(data ? own.slice(0, 3).map((c) => namer(data.tree)(c.group, c.value)) : []), ...(own.length > 3 ? [`${own.length - 3} more`] : [])].join(', ') || 'Free films'
  }, [q, data])
  useEffect(() => { document.title = `${heading} · Matinee` }, [heading])
  const result = useMemo(() => (data ? browse(data.films, q) : null), [data, q])
  const meant = useMemo(() => (data && result?.total === 0 && q.text ? didYouMean(data.films, q.text) : null), [data, result, q.text])
  const shelves = useMemo(() => (result ? arrange(result.films, q.arrange) : []), [result, q.arrange])
  useEffect(() => {
    const el = more.current
    if (!el) return
    const watch = new IntersectionObserver((e) => { if (e[0]!.isIntersecting) setShown((n) => n + PAGE) }, { rootMargin: '900px' })
    watch.observe(el)
    return () => watch.disconnect()
  }, [result, q.arrange])
  // On a small screen the filters slide over the page. They take the keyboard with them, Escape closes them, and the button that opened them gets it back.
  const opener = useRef<HTMLButtonElement>(null)
  const panel = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!sheet) return
    const from = opener.current
    const key = (e: KeyboardEvent): void => {
      if (e.key === 'Escape') setSheet(false)
      if (e.key !== 'Tab') return
      const inside = [...(panel.current?.querySelectorAll<HTMLElement>('button, input, summary') ?? [])].filter((el) => el.checkVisibility())
      const [edge, other] = e.shiftKey ? [inside[0], inside.at(-1)] : [inside.at(-1), inside[0]]
      if (document.activeElement === edge || !inside.includes(document.activeElement as HTMLElement)) { e.preventDefault(); other?.focus() }
    }
    document.body.style.overflow = 'hidden'
    addEventListener('keydown', key)
    requestAnimationFrame(() => panel.current?.querySelector('button')?.focus())
    return () => { document.body.style.overflow = ''; removeEventListener('keydown', key); from?.focus() }
  }, [sheet])

  if (failed) return <div className="empty wrap"><h2>The catalogue could not be loaded</h2><p>Check your connection and try again.</p><button type="button" className="btn main" onClick={retry}>Try again</button></div>
  if (!data || !result) return <div className="wrap browse-wait" role="status" aria-label="Loading films"><div className="grid">{Array.from({ length: 12 }, (_, i) => <div key={i} className="ghost" />)}</div></div>

  const name = namer(data.tree)
  const chosen = picked(q)
  const genreName = (f: { genres: string[] }): string | undefined => (f.genres[0] ? name('genre', f.genres[0]) : undefined)
  const options = (g: Group): [string, number][] => {
    const counts = result.counts[g]
    for (const v of q.picks[g]) if (!counts.has(v)) counts.set(v, 0)
    let list = [...counts]
    if (g === 'branch' && q.picks.genre.length) {
      // With a genre chosen, only its own kinds of film are offered.
      const own = new Set(data.tree.genres.filter((x) => q.picks.genre.includes(x.id)).flatMap((x) => x.branches.map((b) => b.id)))
      list = list.filter(([v]) => own.has(v) || q.picks.branch.includes(v))
    }
    const fixed = g === 'length' ? LENGTHS.map((l) => l.id as string) : g === 'kind' ? KINDS.map((k) => k.id as string) : g === 'mood' ? data.tree.moods.map((m) => m.id) : null
    if (fixed) return list.sort((a, b) => fixed.indexOf(a[0]) - fixed.indexOf(b[0]))
    if (g === 'decade') return list.sort((a, b) => Number(a[0]) - Number(b[0]))
    return list.sort((a, b) => b[1] - a[1] || name(g, a[0]).localeCompare(name(g, b[0])))
  }
  const title = chosen.length === 1 ? name(chosen[0]!.group, chosen[0]!.value) : q.text ? `“${q.text}”` : 'Free films'

  return (
    <div className="browse wrap">
      <aside ref={panel} className={`facets${sheet ? ' open' : ''}`} aria-label="Filters" {...(sheet ? { role: 'dialog', 'aria-modal': true } : {})}>
        <div className="facets-head"><b>Filters</b><button type="button" className="round" onClick={() => setSheet(false)} aria-label="Close filters"><Close /></button></div>
        <div className="facets-list">{ORDER.map((g) => <Facet key={g} group={g} options={options(g)} chosen={q.picks[g]} name={(v) => name(g, v)} onPick={(v) => set(toggle(q, g, v))} />)}</div>
        <div className="facets-foot"><button type="button" className="btn main" onClick={() => setSheet(false)}>{result.total === 0 ? 'No film matches' : `Show ${result.total.toLocaleString('en')} ${result.total === 1 ? 'film' : 'films'}`}</button></div>
      </aside>
      <div className="results">
        <header className="results-head">
          <div>
            <p className="eyebrow">Every film plays in full, free</p>
            <h1 className="display">{title}</h1>
            <p className="muted" aria-live="polite">{result.total.toLocaleString('en')} {result.total === 1 ? 'film' : 'films'}{chosen.length > 1 ? ` match all ${chosen.length} choices` : ''}</p>
          </div>
          <div className="tools">
            <label className="tool-find"><Search width={16} height={16} /><input value={text} placeholder="Title, person, year…" aria-label="Search within these films" maxLength={120} onChange={(e) => { setText(e.target.value); set({ ...q, text: e.target.value }) }} /></label>
            <button type="button" ref={opener} className="btn small tool-filters" onClick={() => setSheet(true)}><Gear width={16} height={16} />Filters{chosen.length > 0 && ` (${chosen.length})`}</button>
            <label className="tool-pick"><span>Sort</span><select value={q.sort} onChange={(e) => set({ ...q, sort: e.target.value as Sort, seed: Math.floor(Math.random() * 1e6) + 1 })}>{Object.entries(SORTS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <label className="tool-pick"><span>Group by</span><select value={q.arrange} onChange={(e) => set({ ...q, arrange: e.target.value as Arrange })}>{Object.entries(ARRANGE).map(([id, label]) => <option key={id} value={id}>{label}</option>)}</select></label>
            <button type="button" className="btn small icon" title="Shuffle" aria-label="Shuffle these films" onClick={() => set({ ...q, sort: 'surprise', seed: Math.floor(Math.random() * 1e6) + 1 })}><Dice width={18} height={18} /></button>
          </div>
        </header>
        {chosen.length > 0 && (
          <div className="chips picked">
            {chosen.map((c) => <button type="button" key={c.group + c.value} className="chip on" onClick={() => set(toggle(q, c.group, c.value))} aria-label={`Remove ${name(c.group, c.value)}`}>{name(c.group, c.value)}<Close width={13} height={13} /></button>)}
            <button type="button" className="chip" onClick={() => set({ ...q, picks: fromParams(new URLSearchParams()).picks, text: '' })}>Clear all</button>
          </div>
        )}
        {result.total === 0 ? (
          <div className="empty"><h2>No film matches all of that</h2>{meant && <p>Did you mean <button type="button" className="meant" onClick={() => set({ ...q, text: meant })}>{meant}</button>?</p>}<p>Remove a choice to widen the list. The numbers beside each filter show how many films it would leave.</p><button type="button" className="btn main" onClick={() => set({ ...q, picks: fromParams(new URLSearchParams()).picks, text: '' })}>Clear every choice</button></div>
        ) : q.arrange === 'none' ? (
          <div className="grid">{result.films.slice(0, shown).map((f) => <FilmCard key={f.id} film={f} genre={genreName(f)} />)}</div>
        ) : (
          <div className="shelves">
            {shelves.slice(0, Math.ceil(shown / 6)).map((s) => {
              const next = s.id && !q.picks[q.arrange as Group].includes(s.id) ? toParams({ ...toggle(q, q.arrange as Group, s.id), arrange: 'none' }) : ''
              return <Row key={s.id} title={s.id ? name(q.arrange, s.id) : 'Not recorded'} line={`${s.films.length.toLocaleString('en')} ${s.films.length === 1 ? 'film' : 'films'}`} href={next ? `/browse?${next}` : undefined}>{s.films.slice(0, 20).map((f) => <FilmCard key={f.id} film={f} genre={genreName(f)} />)}</Row>
            })}
          </div>
        )}
        {(q.arrange === 'none' ? shown < result.total : Math.ceil(shown / 6) < shelves.length) && <div ref={more} className="more" />}
        {GROUPS.length > 0 && result.total > 0 && shown >= result.total && q.arrange === 'none' && result.total > PAGE && <p className="end muted">That is all {result.total.toLocaleString('en')}. <Link href="/categories">Explore every category</Link></p>}
      </div>
      {sheet && <div className="scrim" onClick={() => setSheet(false)} />}
    </div>
  )
}
