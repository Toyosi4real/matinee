'use client'
import { useEffect, useRef, useState } from 'react'
import { fill, read, valid, type Mine } from '@/lib/my-sources'
import { sourcesKey, useWho } from '@/lib/store'
import { Close, Play } from './icons'

const EXAMPLES: Mine[] = [
  { name: 'YouTube', url: 'https://www.youtube.com/results?search_query={title}+{year}' },
  { name: 'Internet Archive', url: 'https://archive.org/search?query={title}' },
  { name: 'My library (WorldCat)', url: 'https://search.worldcat.org/search?q={title}' },
]

/**
 * Sources a person adds for themself: a service they pay for, their library, their own media server, or a file on this device.
 * They are kept in this browser only and open on the service itself.
 */
export function MySources({ title, year, from }: { title: string; year: number | string; from: number }) {
  // Each account on this browser has its own list, and so has whoever is not signed in.
  const owner = useWho().account?.id
  const [mine, setMine] = useState<Mine[]>([])
  const [adding, setAdding] = useState(false)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [file, setFile] = useState<{ src: string; name: string } | null>(null)
  const picker = useRef<HTMLInputElement>(null)
  useEffect(() => { try { setMine(read(localStorage.getItem(sourcesKey()))) } catch { /* storage is blocked: start with none */ } }, [owner])
  useEffect(() => () => { if (file) URL.revokeObjectURL(file.src) }, [file])
  const keep = (list: Mine[]): void => { setMine(list); try { localStorage.setItem(sourcesKey(), JSON.stringify(list)) } catch { /* storage is full or blocked: the source still works until the tab closes */ } }
  const address = url.trim() && !/^https?:\/\//i.test(url.trim()) ? `https://${url.trim()}` : url.trim()
  const ok = name.trim().length > 0 && valid(address)
  return (
    <div className="mine">
      {mine.length > 0 && (
        <ol start={from + 1}>
          {mine.map((s, i) => (
            <li key={`${s.name}${s.url}`}>
              <a href={fill(s.url, title, year)} target="_blank" rel="noreferrer noopener"><i>{from + i + 1}</i><span className="src-logo">{s.name.slice(0, 1).toUpperCase()}</span><span><b>{s.name}</b><small>Added by you</small></span><em>Open</em></a>
              <button type="button" className="round" aria-label={`Remove ${s.name}`} onClick={() => keep(mine.filter((x) => x !== s))}><Close width={14} height={14} /></button>
            </li>
          ))}
        </ol>
      )}
      <div className="mine-go">
        <button type="button" className="btn small" onClick={() => setAdding((a) => !a)} aria-expanded={adding}>+ Add your own source</button>
        <button type="button" className="btn small" onClick={() => picker.current?.click()}><Play width={14} height={14} />Play a file from this device</button>
        <input ref={picker} type="file" accept="video/*,.mkv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) setFile({ src: URL.createObjectURL(f), name: f.name }); e.target.value = '' }} />
      </div>
      {adding && (
        <form className="mine-form" onSubmit={(e) => { e.preventDefault(); if (!ok) return; keep([...mine.filter((s) => s.url !== address), { name: name.trim().slice(0, 40), url: address }]); setName(''); setUrl(''); setAdding(false) }}>
          <label>Name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="My streaming service" autoFocus /></label>
          <label>Web address<input value={url} onChange={(e) => setUrl(e.target.value)} maxLength={500} placeholder="https://example.com/search?q={title}" inputMode="url" spellCheck={false} /></label>
          <p className="source">Write <code>{'{title}'}</code> and <code>{'{year}'}</code> where the film&rsquo;s name and year belong, and the link is filled in for every film. It appears on every film and series, is kept only in this browser, and opens on that service.</p>
          <div className="chips">{EXAMPLES.map((x) => <button type="button" className="chip" key={x.name} onClick={() => { setName(x.name); setUrl(x.url) }}>{x.name}</button>)}</div>
          {url.trim() && !valid(address) && <p className="source warn">That is not a web address this can open. It should start with https://</p>}
          <button type="submit" className="btn small main" disabled={!ok}>Add source</button>
        </form>
      )}
      {file && (
        <div className="modal" role="dialog" aria-modal="true" aria-label={`Playing ${file.name}`} onClick={() => setFile(null)}>
          <div onClick={(e) => e.stopPropagation()}>
            <video src={file.src} controls autoPlay playsInline style={{ width: '100%', height: '100%', borderRadius: 16 }} />
            <button type="button" className="round" onClick={() => setFile(null)} aria-label="Close" autoFocus><Close /></button>
          </div>
        </div>
      )}
    </div>
  )
}
