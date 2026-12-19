import { Button } from './Buttons.tsx'
import { Modal } from './Modal.tsx'

/**
 * v74: leaving a page with changes not saved (a repo's Settings page), whatever leaves it: discard them and go, or
 * stay. Esc and a click outside keep editing, the safe answer, which has the focus
 */
export function DiscardChangesDialog({ name, onDiscard, onKeep }: { name: string; onDiscard: () => void; onKeep: () => void }) {
  return (
    <Modal busy={false} onCancel={onKeep}>
      <div className="modal discard-dialog" role="alertdialog" aria-modal="true" aria-labelledby="discard-title" aria-describedby="discard-text">
        <h2 id="discard-title">Discard changes?</h2>
        <p className="muted" id="discard-text">
          Your changes to {name}’s settings aren’t saved. Discarding them keeps its settings as they were.
        </p>
        <div className="modal-actions">
          <div className="spacer" />
          <button type="button" onClick={onKeep} autoFocus>
            Keep editing
          </button>
          <Button variant="danger" onClick={onDiscard}>
            Discard
          </Button>
        </div>
      </div>
    </Modal>
  )
}
