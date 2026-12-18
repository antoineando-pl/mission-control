import { BURST, SHAPES, STICKER_MS, stickerKeyframes, type ShapeName } from '../lib/stickers.ts'
import type { IconSize } from './Icon.tsx'

// v58: stickers, the style's shapes in motion (lib/stickers.ts has the shapes and the motion). On the merge queue:
// its asterisk turns while "Queuing…", and a burst of stickers pops out of the button once queued. v59: the asterisk
// turns in every busy button (Buttons.tsx), and in ink at icon size while the PR tab refetches.

const SVG = 'http://www.w3.org/2000/svg'

/**
 * The asterisk turning in a button while it waits (static under reduced motion, as every CSS animation). v64: also
 * the review app's "Waking up" (`className` sizes it there, `label` names it when no word next to it does)
 */
export function AsteriskSpinner({ className, label }: { className?: string; label?: string }) {
  const { d } = SHAPES.asterisk
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true }
  return (
    <svg className={`sticker asterisk-spinner${className ? ` ${className}` : ''}`} viewBox="-20 -20 40 40" {...a11y}>
      {label && <title>{label}</title>}
      <path className="st-ink" d={d} transform="translate(2.5 2.5)" />
      <path className="st-ink" d={d} />
      <path className="st-colour" d={d} />
    </svg>
  )
}

/**
 * v59: the same asterisk as a plain ink icon (no colour, no shadow), turning at the icon's place while what it stands
 * for is fetched again: the PR tab's badges and headings, the refresh button. `label` names it for screen readers
 * when nothing next to it says so.
 */
export function InkAsterisk({ size = 'sm', label, className }: { size?: IconSize; label?: string; className?: string }) {
  const cls = `ic${size === 'sm' ? '' : ` ic-${size}`} ink-asterisk${className ? ` ${className}` : ''}`
  const a11y = label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true, focusable: false }
  return (
    <svg className={cls} viewBox="-20 -20 40 40" {...a11y}>
      {label && <title>{label}</title>}
      <path d={SHAPES.asterisk.d} />
    </svg>
  )
}

/** One sticker of the burst: its shape in its colour, an ink outline, a hard ink shadow */
function stickerElement(name: ShapeName, colour: string): SVGSVGElement {
  const shape = SHAPES[name]
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '-20 -20 40 40')
  svg.setAttribute('class', `sticker sticker-${shape.kind}`)
  svg.style.color = `var(${colour})`
  const layers = shape.kind === 'fill' ? ['st-shadow', 'st-body'] : ['st-ink st-shadow', 'st-ink', 'st-colour']
  for (const cls of layers) {
    const path = document.createElementNS(SVG, 'path')
    path.setAttribute('d', shape.d)
    path.setAttribute('class', cls)
    if (cls.includes('st-shadow')) path.setAttribute('transform', 'translate(2.5 2.5)')
    svg.append(path)
  }
  return svg
}

/**
 * The burst: stickers fly out of `from` (the merge queue's button), tumble, fall and go, in ~1 s. Drawn in a layer
 * on the page's body (fixed, pointer-events none, hidden from assistive tech), so the button can re-render under it;
 * removed once played. Nothing under reduced motion: the Web Animations API ignores the CSS rule that stops the
 * others, so it is checked here.
 */
export function burstFrom(from: Element) {
  if (!from.isConnected || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  const r = from.getBoundingClientRect()
  const layer = document.createElement('div')
  layer.className = 'sticker-burst'
  layer.setAttribute('aria-hidden', 'true')
  layer.style.left = `${r.left + r.width / 2}px`
  layer.style.top = `${r.top + r.height / 2}px`
  document.body.append(layer)
  const played = BURST.map((s) => {
    const el = stickerElement(s.shape, s.colour)
    layer.append(el)
    return el.animate(stickerKeyframes(s), { duration: STICKER_MS, delay: s.delay, easing: 'linear', fill: 'both' }).finished
  })
  void Promise.allSettled(played).then(() => layer.remove())
}
