import { ArrowCircleUpIcon } from '@phosphor-icons/react/ArrowCircleUp'
import { useState } from 'react'
import type { UpdateNews } from '../lib/appUpdate.ts'
import type { CommandRun } from '../lib/commands.ts'
import { Button } from './Buttons.tsx'
import { Toast } from './Toast.tsx'

/**
 * v89: the default branch has a newer Mission Control than the one running (`updateNews`): its version, and the
 * button that rebuilds, reinstalls and relaunches it in a terminal of the main checkout (or shows that terminal while
 * it runs). Its × hides it until a newer version comes; ⌘K's /rebuild does the same at any time
 */
export function UpdateToast({ news, onRun, onDismiss }: { news: UpdateNews; onRun: (run: CommandRun) => Promise<void>; onDismiss: () => void }) {
  const [busy, setBusy] = useState(false)
  const { action } = news
  return (
    <Toast of={ArrowCircleUpIcon} label="Mission Control update" className="update-toast" onDismiss={onDismiss} dismissLabel="Hide the update" dismissTitle="Hide until a newer version">
      <strong>{news.title}</strong>
      <div className="update-detail">{news.detail}</div>
      {action && (
        <Button
          variant={action.run.kind === 'rebuild' ? 'primary' : undefined}
          size="small"
          className="update-action"
          busy={busy}
          busyLabel="Starting…"
          onClick={() => {
            setBusy(true)
            void onRun(action.run).finally(() => setBusy(false))
          }}
        >
          {action.label}
        </Button>
      )}
    </Toast>
  )
}
