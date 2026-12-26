/** Shown where new films would be, until a TMDB key is added. */
export function Setup({ problem }: { problem?: number }) {
  return (
    <div className="empty wrap setup">
      <p className="eyebrow">{problem ? 'TMDB did not answer' : 'One step to switch this on'}</p>
      <h1 className="display">New films and series</h1>
      {problem === 401 ? <p>TMDB did not accept the key in <code>.env.local</code>. Copy it again from your TMDB settings and restart the app.</p>
        : problem ? <p>TMDB could not be reached just now. The free films are not affected. Try again in a minute.</p>
        : <><p>This part shows what is new in cinemas and on television, with trailers, cast and where to watch. It needs a free key from TMDB.</p>
          <ol><li>Create a free account at themoviedb.org and open Settings, then API.</li><li>Copy <code>.env.example</code> to <code>.env.local</code> and paste the key after <code>TMDB_KEY=</code>.</li><li>Restart the app.</li></ol>
          <p className="muted">Everything else, including every free film, works without it.</p></>}
    </div>
  )
}
