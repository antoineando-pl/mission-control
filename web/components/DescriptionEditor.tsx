import { ArrowsMergeIcon } from '@phosphor-icons/react/ArrowsMerge'
import { WarningIcon } from '@phosphor-icons/react/Warning'
import { useEffect, useState } from 'react'
import type { ChangeLine } from '../../shared/descriptionMerge.ts'
import type { PrDetail } from '../../shared/types.ts'
import { useBlocked } from '../hooks/usePrerequisites.ts'
import { againstGithub, draftChanged, linesWords, type DescDraft } from '../lib/descriptionDraft.ts'
import { ago, errorMessage } from '../lib/format.ts'
import { hasPendingUpload } from '../lib/imagePaste.ts'
import { blockedTitle } from '../lib/prerequisites.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { Icon } from './Icon.tsx'
import { MarkdownTextarea } from './MarkdownTextarea.tsx'
import { GhHtml } from './PrComments.tsx'
import { SegmentedControl } from './SegmentedControl.tsx'
import { InkAsterisk } from './Stickers.tsx'

/** GitHub's description as last known: from the PR (refreshed every 30 s), or newer from a refused save */
interface Remote {
  body: string
  editedBy: string | null
  editedAt: string | null
  /** When it was read (ms) */
  at: number
}

/** What they changed, numbered like the thread hunks (`.thread-code-table`) */
function ChangeView({ runs }: { runs: ChangeLine[][] }) {
  return (
    <div className="thread-code desc-change">
      <table className="thread-code-table">
        <tbody>
          {runs.map((run, r) =>
            run.map((l, i) => (
              <tr key={`${r}-${i}`} className={`tc-line ${l.kind === 'same' ? '' : l.kind} ${i === 0 && r > 0 ? 'desc-change-gap' : ''}`}>
                <td className="tc-num">{l.no}</td>
                <td className="tc-sign">{l.kind === 'add' ? '+' : l.kind === 'del' ? '−' : ''}</td>
                <td className="tc-code">{l.text}</td>
              </tr>
            )),
          )}
        </tbody>
      </table>
    </div>
  )
}

/**
 * v109: the description card in edit mode, on your own PR: the markdown in a text box (images pasted upload to
 * GitHub, the typing helpers), or Preview, GitHub's rendering of it. The draft is kept (useDescDraft) from the first
 * keystroke until saved or cancelled. When GitHub's description moves away from the one the edit started from, Save
 * waits: their change is offered merged into yours when it touches other lines, else the user picks; the backend checks
 * again before sending.
 */
export function DescriptionEditor({
  pr,
  draft,
  onDraft,
  onSaved,
  onClose,
}: {
  pr: PrDetail
  draft: DescDraft
  onDraft: (update: (d: DescDraft | null) => DescDraft | null) => void
  /** Saved: what it is now, GitHub's rendering of it */
  onSaved: (body: string, html: string) => void
  onClose: () => void
}) {
  const [tab, setTab] = useState<'write' | 'preview'>('write')
  const [preview, setPreview] = useState<{ text: string; html: string } | null>(null)
  const [previewing, setPreviewing] = useState(false)
  const [previewError, setPreviewError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [refused, setRefused] = useState<Remote | null>(null)
  const [showChange, setShowChange] = useState(false)
  const [mergedIn, setMergedIn] = useState(false)
  // A draft with changes found on opening: written in an earlier visit
  const [restored, setRestored] = useState(() => draftChanged(draft))
  const blocked = useBlocked('pr-actions')

  const fromPr: Remote = { body: pr.body, editedBy: pr.bodyEditedBy, editedAt: pr.bodyEditedAt, at: pr.fetchedAt }
  const remote = refused && refused.at > pr.fetchedAt ? refused : fromPr
  const against = againstGithub(draft, remote.body)
  const changed = draftChanged(draft)
  const uploading = hasPendingUpload(draft.body)

  // Nothing changed yet: the editor follows GitHub's description, no question asked
  useEffect(() => {
    if (against.kind === 'follow') onDraft((d) => d && { base: remote.body, body: remote.body, at: d.at })
  }, [against.kind, remote.body])

  const setBody = (update: (body: string) => string) => {
    setRestored(false)
    setMergedIn(false)
    onDraft((d) => d && { ...d, body: update(d.body), at: Date.now() })
  }
  /** Writes over their change: Save then expects theirs */
  const keepMine = () => {
    onDraft((d) => d && { ...d, base: remote.body })
    setShowChange(false)
    setRestored(false)
  }
  const takeTheirs = () => {
    onDraft((d) => d && { base: remote.body, body: remote.body, at: Date.now() })
    setRestored(false)
  }
  const addTheirs = () => {
    if (against.kind !== 'clean') return
    onDraft((d) => d && { base: remote.body, body: against.merged, at: Date.now() })
    setMergedIn(true)
    setShowChange(false)
    setRestored(false)
  }

  const render = async (text: string) => {
    setPreviewing(true)
    setPreviewError(null)
    try {
      setPreview({ text, html: await window.mc!.pr.renderMarkdown(pr, text) })
    } catch (e) {
      setPreviewError(errorMessage(e))
    } finally {
      setPreviewing(false)
    }
  }
  const pickTab = (t: 'write' | 'preview') => {
    setTab(t)
    if (t === 'preview' && preview?.text !== draft.body && draft.body.trim()) void render(draft.body)
  }

  const waiting = against.kind === 'clean' || against.kind === 'overlap'
  const canSave = changed && !waiting && !uploading && !blocked && !saving
  const save = async () => {
    if (!canSave) return
    setSaving(true)
    setError(null)
    try {
      const res = await window.mc!.pr.updateBody(pr, draft.body, draft.base)
      if (res.saved) onSaved(draft.body, res.bodyHTML)
      else setRefused({ ...res.conflict, at: Date.now() })
    } catch (e) {
      setError(errorMessage(e))
    } finally {
      setSaving(false)
    }
  }

  const who = remote.editedBy ?? 'Someone'
  const when = remote.editedAt ? `${ago(Date.parse(remote.editedAt))} ago` : 'since'
  const saveTitle = blocked
    ? blockedTitle(blocked)
    : uploading
      ? 'An image is still uploading'
      : waiting
        ? 'GitHub has a newer description: deal with it first'
        : !changed
          ? 'Nothing changed'
          : undefined

  return (
    <>
      <div className="card-band">
        <h3>Description</h3>
        <span className="author-tag">Editing</span>
        <span className="spacer" />
        <SegmentedControl
          size="mini"
          label="Write or preview the description"
          options={[
            { value: 'write', label: 'Write' },
            { value: 'preview', label: 'Preview' },
          ]}
          value={tab}
          onChange={pickTab}
        />
      </div>
      <div className="card-body desc-edit">
        {restored && !waiting && (
          <p className="faint desc-draft-line">Your draft from {ago(draft.at)} ago, not saved yet.</p>
        )}
        {against.kind === 'clean' && (
          <div className="review-notice desc-conflict" role="status">
            <p className="desc-conflict-head">
              <Icon of={WarningIcon} className="lead-ic" />
              <span>
                <b>
                  {who} changed the description {when}
                </b>
                , while you were editing. Saving now would undo their change.
              </span>
            </p>
            <div className="desc-conflict-actions">
              <Button size="small" icon={<Icon of={ArrowsMergeIcon} size="xs" />} onClick={addTheirs}>
                Add their change to mine
              </Button>
              <Button variant="ghost" size="small" aria-expanded={showChange} onClick={() => setShowChange(!showChange)}>
                {showChange ? 'Hide their change' : 'Show their change'}
              </Button>
            </div>
            {showChange && (
              <>
                <ChangeView runs={against.change} />
                <div className="desc-conflict-actions">
                  <Button size="small" confirm={{ label: `Confirm: save yours over ${who}'s change` }} onClick={keepMine}>
                    Keep mine over theirs
                  </Button>
                  <span>Their change is lost on save (GitHub keeps it in the description's history).</span>
                </div>
              </>
            )}
          </div>
        )}
        {against.kind === 'overlap' && (
          <div className="review-notice desc-conflict" role="status">
            <p className="desc-conflict-head">
              <Icon of={WarningIcon} className="lead-ic" />
              <span>
                <b>
                  {who} changed the description {when}
                </b>
                , on {linesWords(against.conflicts)}, which you changed too. Pick the text to keep.
              </span>
            </p>
            <ChangeView runs={against.change} />
            <div className="desc-conflict-actions">
              <Button size="small" confirm={{ label: `Confirm: replace your edits with ${who}'s description` }} onClick={takeTheirs}>
                Take theirs, drop mine
              </Button>
              <Button size="small" confirm={{ label: `Confirm: save yours over ${who}'s change` }} onClick={keepMine}>
                Keep mine over theirs
              </Button>
              <span>Keeping yours lets you save: copy their lines in first to keep both.</span>
            </div>
          </div>
        )}
        {mergedIn && against.kind === 'none' && (
          <p className="notice desc-merged" role="status">
            Their change is in: check the text, then save.
          </p>
        )}
        {error && <Banner>Couldn't save the description: {error}. Your text is kept here.</Banner>}
        {tab === 'write' ? (
          <MarkdownTextarea
            className="desc-editor"
            value={draft.body}
            onValueChange={setBody}
            helpers
            autoFocus
            spellCheck
            readOnly={saving}
            placeholder="Describe the change…"
            aria-label="The PR's description, in markdown"
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && (e.key === 'Enter' || e.key === 's')) {
                e.preventDefault()
                void save()
              }
              if (e.key === 'Escape' && !changed) onClose()
            }}
          />
        ) : (
          <div className="desc-preview" aria-busy={previewing}>
            {previewError ? (
              <div className="desc-preview-error">
                <Banner>Couldn't render the preview: {previewError}</Banner>
                <Button size="small" busy={previewing} busyLabel="Retrying…" onClick={() => void render(draft.body)}>
                  Retry
                </Button>
              </div>
            ) : !draft.body.trim() ? (
              <p className="faint">Nothing to preview.</p>
            ) : preview ? (
              <>
                {previewing && (
                  <p className="faint desc-preview-busy">
                    <InkAsterisk size="xs" /> Rendering…
                  </p>
                )}
                <GhHtml html={preview.html} />
              </>
            ) : (
              <p className="faint desc-preview-busy">
                <InkAsterisk size="xs" /> Rendering…
              </p>
            )}
          </div>
        )}
      </div>
      <div className="card-foot desc-foot">
        <span className="faint">
          {tab === 'preview' ? 'As GitHub renders it' : 'Markdown · @ to mention · paste or drop images · ⌘↵ to save'}
          {changed && ' · kept as a draft until saved'}
        </span>
        <span className="spacer" />
        <Button
          size="small"
          disabled={saving}
          confirm={changed ? { label: 'Confirm: discard your edits to the description' } : undefined}
          onClick={onClose}
        >
          Cancel
        </Button>
        <Button variant="primary" size="small" busy={saving} busyLabel="Saving…" disabled={!canSave && !saving} title={saveTitle} onClick={() => void save()}>
          Save
        </Button>
      </div>
    </>
  )
}
