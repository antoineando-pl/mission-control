import { CaretDownIcon } from '@phosphor-icons/react/CaretDown'
import { PencilSimpleIcon } from '@phosphor-icons/react/PencilSimple'
import { useId, useLayoutEffect, useRef, useState, type FocusEvent } from 'react'
import type { PrDetail } from '../../shared/types.ts'
import { useDescDraft } from '../hooks/useDescDraft.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { descriptionOpened, isCut, openDescription } from '../lib/description.ts'
import { hasTerminals } from '../lib/mode.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Button } from './Buttons.tsx'
import { DescriptionEditor } from './DescriptionEditor.tsx'
import { Icon } from './Icon.tsx'
import { GhHtml } from './PrComments.tsx'

// Sections of a PR shared by the worktree's PR tab and the Reviews tab's PR view. The conversation (comments,
// reviews and their threads, commits) is the timeline, PrTimeline.tsx (v41); the checks are PrChecks.tsx.

/**
 * The description (v61): a card, always open, "Description" in its head band like the timeline's cards. Past
 * --desc-cap (and by enough, `isCut`) it is cut at the cap, a plain edge, with "Show the whole description" under it;
 * once asked for, it stays whole for that PR this session. Tabbing to a link below the cut opens it too. No
 * description: "No description." in the card. v109: on your own PR (`canEditBody`, the app only), "Edit" in its band
 * turns the same card into the editor (DescriptionEditor), which stays open while a draft is kept for the PR.
 */
export function DescriptionSection({ pr, onChanged }: { pr: PrDetail; onChanged?: () => Promise<void> }) {
  const [whole, setWhole] = useState(() => descriptionOpened(pr))
  const [cut, setCut] = useState(false)
  const clipRef = useRef<HTMLDivElement>(null)
  const clipId = useId()
  const [draft, setDraft] = useDescDraft(pr)
  // Saved here: GitHub's rendering of it, shown until the PR is read again
  const [saved, setSaved] = useState<{ html: string; at: number } | null>(null)
  const blocked = useBlocked('pr-actions')
  const editable = pr.canEditBody && hasTerminals
  const editing = editable && !!draft
  const html = (saved && saved.at > pr.fetchedAt ? saved.html : pr.bodyHTML).trim()

  // Measured before the first paint, then whenever the text's height changes (images loading, the pane resized)
  useLayoutEffect(() => {
    const clip = clipRef.current
    const content = clip?.firstElementChild as HTMLElement | null
    if (!clip || !content || whole) return
    const measure = () => setCut(isCut(content.offsetHeight, parseFloat(getComputedStyle(clip).getPropertyValue('--desc-cap'))))
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(content)
    return () => observer.disconnect()
  }, [whole, html, editing])

  const showWhole = () => {
    openDescription(pr)
    setWhole(true)
  }
  const cutNow = cut && !whole
  // A link under the cut got the focus: show it rather than leave it hidden
  const onFocus = (e: FocusEvent<HTMLDivElement>) => {
    if (cutNow && e.target.getBoundingClientRect().bottom > e.currentTarget.getBoundingClientRect().bottom) showWhole()
  }

  if (editing)
    return (
      <section className="pr-section pr-card desc-card editing" data-note-anchor="description">
        <DescriptionEditor
          pr={pr}
          draft={draft}
          onDraft={setDraft}
          onClose={() => setDraft(null)}
          onSaved={(_, savedHtml) => {
            setSaved({ html: savedHtml, at: Date.now() })
            setDraft(null)
            void onChanged?.()
          }}
        />
      </section>
    )

  return (
    <section className="pr-section pr-card desc-card" data-note-anchor="description">
      <div className="card-band">
        <h3>Description</h3>
        {editable && (
          <>
            <span className="spacer" />
            <Button
              variant="ghost"
              size="small"
              icon={<Icon of={PencilSimpleIcon} size="xs" />}
              disabled={!!blocked}
              title={blocked ? blockedTitle(blocked) : 'Edit the description'}
              onClick={() => setDraft({ base: pr.body, body: pr.body, at: Date.now() })}
            >
              Edit
            </Button>
          </>
        )}
      </div>
      <div className="card-body">
        {html ? (
          <div ref={clipRef} id={clipId} className={`desc-clip ${cutNow ? 'cut' : ''}`} tabIndex={-1} onFocus={onFocus}>
            <GhHtml html={html} />
          </div>
        ) : (
          <p className="faint desc-none">No description.</p>
        )}
      </div>
      {cutNow && (
        <div className="card-foot">
          <Button
            variant="ghost"
            size="small"
            icon={<Icon of={CaretDownIcon} size="xs" />}
            aria-expanded={false}
            aria-controls={clipId}
            onClick={() => {
              showWhole()
              // The button goes: the focus moves to the text it showed, where reading goes on
              clipRef.current?.focus({ preventScroll: true })
            }}
          >
            Show the whole description
          </Button>
        </div>
      )}
    </section>
  )
}
