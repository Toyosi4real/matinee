// When one picture size of a film will not load, the player tries another. It must try each size
// once only: two sizes that both fail would otherwise hand the film back and forth for ever.
export function nextSize(sizes: readonly (readonly [number, string])[], tried: ReadonlySet<number>): number | null {
  return sizes.find(([p]) => !tried.has(p))?.[0] ?? null
}
