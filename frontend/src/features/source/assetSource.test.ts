import { describe, expect, it } from 'vitest'
import { imageInsertAt } from './assetSource'

describe('imageInsertAt', () => {
  const slide = '\\begin{frame}\n  Text\n\\end{frame}\n'
  const inside = slide.indexOf('Text')
  const end = slide.indexOf('\\end{frame}')

  it('keeps a cursor that is inside a Beamer frame', () => {
    expect(imageInsertAt(slide, inside, 'beamer')).toBe(inside)
    expect(imageInsertAt(slide, end, 'beamer')).toBe(end)
  })

  it('moves a cursor outside the frame back inside', () => {
    expect(imageInsertAt(slide, 0, 'beamer')).toBe(end)
    expect(imageInsertAt(slide, slide.length, 'beamer')).toBe(end)
  })

  it('appends to a Typst source instead of writing above its heading', () => {
    expect(imageInsertAt('= Title\n', 0, 'typst')).toBe(8)
    expect(imageInsertAt('= Title\n', 3, 'typst')).toBe(3)
  })
})
