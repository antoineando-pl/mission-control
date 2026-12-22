import { useCallback } from 'react'
import type { PrRef } from '../../shared/types.ts'
import { useCachedQuery } from '../hooks/useCachedQuery.ts'
import { ago } from '../lib/format.ts'
import { prQueryKey } from '../lib/queryCache.ts'
import { Banner } from './Banner.tsx'
import { Button } from './Buttons.tsx'
import { DiffSkeleton } from './DiffSkeleton.tsx'
import { DiffView } from './DiffView.tsx'
import { ImageUploadPr } from './MarkdownTextarea.tsx'

const REFRESH_MS = 30_000

/**
 * v116: a worktree's Files tab, its PR's changed files and their diff, as the review view's Files shows them (DiffView),
 * with the PR's threads under their lines to reply to and resolve, but no line comment of your own (there is no review
 * to submit on your own PR). Same PR detail cache entry as the PR tab, so it shows at once from either. vNEXT: until
 * the detail is there, the diff's skeleton (`DiffSkeleton`), as many rows as the snapshot says it changes files.
 */
export function PrFilesView({
  prRef,
  changedFiles,
  file,
  onFile,
}: {
  prRef: PrRef
  /** The snapshot's count, for the skeleton's rows while the PR detail loads */
  changedFiles: number | null
  file: string | null
  onFile: (path: string) => void
}) {
  const { repo, number } = prRef
  const {
    data: pr,
    error,
    loading,
    refresh: load,
  } = useCachedQuery(
    prQueryKey('detail', prRef),
    useCallback(() => window.mc!.pr.detail({ repo, number }), [repo, number]),
    REFRESH_MS,
  )

  if (!pr)
    return (
      <div className="review-body" aria-busy={!error}>
        {error ? (
          <div className="pr-load-error">
            <Banner>{error}</Banner>
            <Button busy={loading} busyLabel="Retrying…" onClick={() => void load()}>
              Retry
            </Button>
          </div>
        ) : (
          <DiffSkeleton count={changedFiles ?? 3} label={`Loading PR #${number}…`} />
        )}
      </div>
    )

  return (
    <ImageUploadPr.Provider value={pr}>
      <div className="review-body">
        {error && (
          <Banner>
            {error} — showing data from {ago(pr.fetchedAt)} ago
          </Banner>
        )}
        <DiffView pr={pr} draft={null} onChanged={load} file={file} onFile={onFile} />
      </div>
    </ImageUploadPr.Provider>
  )
}
