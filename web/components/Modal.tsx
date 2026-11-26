import type { ReactNode } from 'react'

/** Backdrop of a dialog: clicking outside the dialog or pressing Escape cancels, except while `busy`. */
export function Modal({ busy, onCancel, children }: { busy: boolean; onCancel: () => void; children: ReactNode }) {
  const cancel = () => !busy && onCancel()
  return (
    <div
      className="modal-backdrop"
      onMouseDown={(e) => e.target === e.currentTarget && cancel()}
      onKeyDown={(e) => e.key === 'Escape' && cancel()}
    >
      {children}
    </div>
  )
}
