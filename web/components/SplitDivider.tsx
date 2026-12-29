import { useState, type PointerEvent } from 'react'

/**
 * vNEXT: the handle between a split's two sides (web/lib/split.ts). A drag moves it, shown live (`onMove`) and saved
 * once let go (`onDone`); ←/→ move it by 5 % and save at once, a double click puts it back at half and half. Each side
 * stays at least its narrowest (`clamp`). A separator with its value in % for screen readers.
 */
export function SplitDivider({
  ratio,
  clamp,
  onMove,
  onDone,
}: {
  ratio: number
  clamp: (ratio: number) => number
  onMove: (ratio: number | null) => void
  onDone: (ratio: number) => void
}) {
  const [dragging, setDragging] = useState(false)
  const at = (e: PointerEvent<HTMLDivElement>) => {
    const host = e.currentTarget.parentElement!.getBoundingClientRect()
    return clamp((e.clientX - host.left) / host.width)
  }
  return (
    <div
      className={`split-divider${dragging ? ' dragging' : ''}`}
      role="separator"
      aria-orientation="vertical"
      aria-label="Resize the two sides"
      aria-valuenow={Math.round(ratio * 100)}
      aria-valuemin={0}
      aria-valuemax={100}
      tabIndex={0}
      title="Drag to resize · double-click: half and half"
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.preventDefault()
        e.currentTarget.setPointerCapture(e.pointerId)
        setDragging(true)
      }}
      onPointerMove={(e) => dragging && onMove(at(e))}
      onPointerUp={(e) => {
        if (!dragging) return
        setDragging(false)
        onMove(null)
        onDone(at(e))
      }}
      onLostPointerCapture={() => {
        if (!dragging) return
        setDragging(false)
        onMove(null)
      }}
      onDoubleClick={() => onDone(clamp(0.5))}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault()
        onDone(clamp(ratio + (e.key === 'ArrowLeft' ? -0.05 : 0.05)))
      }}
    >
      <span className="split-grip" />
    </div>
  )
}
