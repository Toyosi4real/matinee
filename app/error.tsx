'use client'

export default function Problem({ reset }: { error: Error; reset: () => void }) {
  return <div className="empty wrap"><p className="eyebrow">The reel snapped</p><h1 className="display">Something went wrong</h1><p>It is not your fault. Trying again usually fixes it.</p><button type="button" className="btn main" onClick={reset}>Try again</button></div>
}
