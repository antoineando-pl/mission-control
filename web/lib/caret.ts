// vNEXT: where a character of a textarea is drawn, in the viewport, for what opens at the cursor (the "@" list).
// A textarea doesn't say: a hidden copy of it, styled the same, holds the text before the character, then a mark at
// the character, which is measured. DOM only, not unit-tested.

/** What changes where the text wraps and how tall its lines are */
const COPIED = [
  'boxSizing',
  'width',
  'borderTopWidth',
  'borderRightWidth',
  'borderBottomWidth',
  'borderLeftWidth',
  'borderStyle',
  'paddingTop',
  'paddingRight',
  'paddingBottom',
  'paddingLeft',
  'fontStyle',
  'fontVariant',
  'fontWeight',
  'fontStretch',
  'fontSize',
  'lineHeight',
  'fontFamily',
  'textAlign',
  'textTransform',
  'textIndent',
  'letterSpacing',
  'wordSpacing',
  'tabSize',
  'direction',
] as const

export interface CaretRect {
  left: number
  top: number
  height: number
}

/** The box of the character at `index` of `el`, in the viewport; its top kept within the textarea's visible part */
export function caretRect(el: HTMLTextAreaElement, index: number): CaretRect {
  const style = getComputedStyle(el)
  const copy = document.createElement('div')
  for (const p of COPIED) copy.style[p] = style[p]
  Object.assign(copy.style, { position: 'absolute', top: '0', left: '-9999px', visibility: 'hidden', whiteSpace: 'pre-wrap', overflowWrap: 'break-word', overflow: 'hidden' })
  copy.textContent = el.value.slice(0, index)
  const mark = document.createElement('span')
  mark.textContent = el.value.slice(index, index + 1) || '.'
  copy.appendChild(mark)
  document.body.appendChild(copy)
  const height = parseFloat(style.lineHeight) || parseFloat(style.fontSize) * 1.2
  const box = el.getBoundingClientRect()
  const top = box.top + parseFloat(style.borderTopWidth) + mark.offsetTop - el.scrollTop
  const left = box.left + parseFloat(style.borderLeftWidth) + mark.offsetLeft - el.scrollLeft
  copy.remove()
  return { left: Math.min(left, box.right), top: Math.max(box.top, Math.min(top, box.bottom - height)), height }
}
