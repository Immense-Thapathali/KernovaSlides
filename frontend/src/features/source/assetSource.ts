/** Beamer drops anything outside a frame, so move such an insert inside. */
export function imageInsertAt(source: string, at: number, engine: string) {
  // A freshly opened Typst source has its cursor above the heading.
  if (engine !== 'beamer') return at === 0 ? source.length : at
  const before = source.slice(0, at)
  const inside =
    before.lastIndexOf('\\begin{frame}') > before.lastIndexOf('\\end{frame}')
  const end = source.lastIndexOf('\\end{frame}')
  return inside || end < 0 ? at : end
}

export function imageSource(path: string | null) {
  if (path?.endsWith('.tex')) return 'beamer'
  if (path?.endsWith('.typ')) return 'typst'
  return null
}
