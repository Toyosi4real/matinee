/** Which of a row of tabs a key goes to, or null for a key that is not about tabs. The row goes round at both ends. */
export const tabFor = (key: string, at: number, count: number): number | null =>
  key === 'ArrowRight' ? (at + 1) % count : key === 'ArrowLeft' ? (at - 1 + count) % count : key === 'Home' ? 0 : key === 'End' ? count - 1 : null

/** The same for a menu, whose choices are under each other. */
export const choiceFor = (key: string, at: number, count: number): number | null => /^Arrow(Left|Right)$/.test(key) ? null : tabFor(key === 'ArrowDown' ? 'ArrowRight' : key === 'ArrowUp' ? 'ArrowLeft' : key, at, count)

/** For onKeyDown on a menu. The arrow keys go through its choices and Escape closes it. Nothing it is pressed for reaches the page behind. */
export function menuKeys(e: React.KeyboardEvent<HTMLElement>, close: () => void): void {
  if (e.altKey || e.ctrlKey || e.metaKey || e.key === 'Tab') return
  e.stopPropagation()
  if (e.key === 'Escape') { close(); return }
  const choices = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=menuitemradio]')]
  const to = choiceFor(e.key, choices.indexOf(document.activeElement as HTMLElement), choices.length)
  if (to === null) return
  e.preventDefault()
  choices[to]?.focus()
}

/** For onKeyDown on a row of tabs. Screen readers tell people to use the arrow keys there, and Tab then goes on past the row. */
export function tabKeys(e: React.KeyboardEvent<HTMLElement>): void {
  const tabs = [...e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')]
  const at = tabs.indexOf(document.activeElement as HTMLElement)
  const to = at < 0 || e.altKey || e.ctrlKey || e.metaKey ? null : tabFor(e.key, at, tabs.length)
  if (to === null) return
  e.preventDefault()
  tabs[to]!.focus()
  tabs[to]!.click()
}
