import { XIcon } from '@phosphor-icons/react/X'
import Lightbox from 'yet-another-react-lightbox'
import 'yet-another-react-lightbox/styles.css'
import type { ArtifactFile } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { FileViewer } from './FileViewer.tsx'
import { Icon } from './Icon.tsx'

declare module 'yet-another-react-lightbox' {
  interface SlideTypes {
    /** A file of the Files tab, drawn by FileViewer */
    artifact: { type: 'artifact'; path: string }
  }
}

/**
 * The Files tab's lightbox: one artifact at a time over the app, in the existing FileViewer, with ←/→ through
 * every file in grid order and Esc (or a click beside it) to close. "Send to OpenCode" types its path into the
 * prompt of the worktree's OpenCode, without sending it.
 */
export function ArtifactLightbox({
  root,
  files,
  index,
  canSendToOpenCode,
  onIndex,
  onClose,
  onSendToOpenCode,
  onQuickLook,
  onOpenInEditor,
}: {
  root: string
  files: ArtifactFile[]
  index: number
  canSendToOpenCode: boolean
  onIndex: (index: number) => void
  onClose: () => void
  onSendToOpenCode: (file: ArtifactFile) => void
  onQuickLook: (file: ArtifactFile) => void
  onOpenInEditor: (file: ArtifactFile) => void
}) {
  // v72: off while the editor CLI is missing (Settings › Prerequisites)
  const editorBlocked = useBlocked('open-in-editor')
  return (
    <Lightbox
      open
      className="artifact-lightbox"
      index={index}
      close={onClose}
      slides={files.map((f) => ({ type: 'artifact' as const, path: f.path }))}
      on={{ view: ({ index: i }) => onIndex(i) }}
      // Our own header has the buttons (and Close); text in the viewer must be selectable, not dragged to the next file
      toolbar={{ buttons: [] }}
      carousel={{ finite: true, preload: 1 }}
      controller={{ closeOnBackdropClick: true, disableSwipeNavigation: true }}
      animation={{ fade: 150, swipe: 0 }}
      render={{
        slide: ({ slide, offset }) => {
          if (slide.type !== 'artifact') return undefined
          const i = files.findIndex((f) => f.path === slide.path)
          const file = files[i]
          // Only the shown file is read (and re-read every 3 s): neighbours stay empty until reached
          if (!file || offset !== 0) return <div className="artifact-slide" />
          return (
            <div className="artifact-slide">
              <FileViewer
                key={file.path}
                root={root}
                path={file.path}
                actions={
                  <>
                    <span className="faint">
                      {i + 1} / {files.length}
                    </span>
                    <button
                      type="button"
                      onClick={() => onSendToOpenCode(file)}
                      disabled={!canSendToOpenCode}
                      title={
                        canSendToOpenCode
                          ? "Types this file's path into OpenCode's prompt, for you to finish the message"
                          : 'No OpenCode runs in this worktree’s terminals'
                      }
                    >
                      Send to OpenCode
                    </button>
                    <button type="button" onClick={() => onQuickLook(file)} title="Opens it in macOS Quick Look (PDF, video…)">
                      Quick Look
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenInEditor(file)}
                      disabled={!!editorBlocked}
                      title={editorBlocked ? blockedTitle(editorBlocked) : 'Open the worktree in your editor with this file (the editor in your settings)'}
                    >
                      Open in editor
                    </button>
                    <button type="button" className="icon-button" onClick={onClose} title="Close (Esc)" aria-label="Close">
                      <Icon of={XIcon} />
                    </button>
                  </>
                }
              />
            </div>
          )
        },
      }}
    />
  )
}
