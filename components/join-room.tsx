'use client'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { codeIn } from '@/lib/room'

/** For somebody who was told a room code rather than sent the link. */
export function JoinRoom({ focus }: { focus?: boolean }) {
  const router = useRouter()
  const [text, setText] = useState('')
  const [wrong, setWrong] = useState(false)
  const go = (e: React.FormEvent): void => { e.preventDefault(); const code = codeIn(text); if (code) router.push(`/room/${code}`); else setWrong(true) }
  return (
    <form className="join join-code" onSubmit={go}>
      <label>Room code
        <span><input value={text} onChange={(e) => { setText(e.target.value); setWrong(false) }} placeholder="ABC234" maxLength={200} autoComplete="off" autoCapitalize="characters" spellCheck={false} autoFocus={focus} aria-invalid={wrong || undefined} aria-describedby={wrong ? 'code-wrong' : undefined} />
          <button type="submit" className="btn main" disabled={!text.trim()}>Join</button></span>
      </label>
      {wrong && <p id="code-wrong" role="alert">A room code is six letters and numbers. You can also paste the whole invite link.</p>}
    </form>
  )
}
