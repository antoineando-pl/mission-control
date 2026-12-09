import type { PrDetail } from '../../shared/types.ts'
import { GhHtml } from './PrComments.tsx'

// Sections of a PR shared by the worktree's PR tab and the Reviews tab's PR view. The conversation (comments,
// reviews and their threads, commits) is the timeline, PrTimeline.tsx (v41).

export function DescriptionSection({ pr, open }: { pr: PrDetail; open?: boolean }) {
  return (
    <section className="pr-section">
      <details open={open}>
        <summary>
          <h3>Description</h3>
        </summary>
        {pr.bodyHTML ? <GhHtml html={pr.bodyHTML} /> : <p className="faint">No description.</p>}
      </details>
    </section>
  )
}
