// Runs sandboxed: the only bridge between the UI and Node. Keep it to thin IPC forwarding.
import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import type { MissionControlBridge, PtyEvent, WorktreeTarget } from '../shared/bridge.ts'

const bridge: MissionControlBridge = {
  snapshot: () => ipcRenderer.invoke('mc:snapshot'),
  refresh: () => ipcRenderer.invoke('mc:refresh'),
  app: {
    onCloseRequest: (listener) => {
      const handler = () => listener()
      ipcRenderer.on('app:close', handler)
      return () => ipcRenderer.off('app:close', handler)
    },
    closeWindow: () => ipcRenderer.send('app:closeWindow'),
    setShown: (path) => ipcRenderer.send('app:shown', path),
    onOpen: (listener) => {
      const handler = (_: IpcRendererEvent, target: WorktreeTarget) => listener(target)
      ipcRenderer.on('app:open', handler)
      return () => ipcRenderer.off('app:open', handler)
    },
    remind: (notice) => ipcRenderer.send('app:remind', notice),
  },
  pr: {
    detail: (n) => ipcRenderer.invoke('pr:detail', n),
    enqueue: (n, head) => ipcRenderer.invoke('pr:enqueue', n, head),
    dequeue: (n) => ipcRenderer.invoke('pr:dequeue', n),
    markReady: (n) => ipcRenderer.invoke('pr:markReady', n),
    rerequestReview: (n, login) => ipcRenderer.invoke('pr:rerequestReview', n, login),
    rerunFailedJobs: (n, head) => ipcRenderer.invoke('pr:rerunFailedJobs', n, head),
    conflicts: (n, base, head) => ipcRenderer.invoke('pr:conflicts', n, base, head),
    contextMenu: (n) => ipcRenderer.invoke('pr:contextMenu', n),
    reviewContextMenu: (n) => ipcRenderer.invoke('pr:reviewContextMenu', n),
    diff: (n, base, head, since) => ipcRenderer.invoke('pr:diff', n, base, head, since ?? null),
    submitReview: (req) => ipcRenderer.invoke('pr:submitReview', req),
    replyToThread: (id, body) => ipcRenderer.invoke('pr:replyToThread', id, body),
    resolveThread: (id, resolved) => ipcRenderer.invoke('pr:resolveThread', id, resolved),
    comment: (prId, body) => ipcRenderer.invoke('pr:comment', prId, body),
    uploadImage: (n, image) => ipcRenderer.invoke('pr:uploadImage', n, image),
    findings: (n) => ipcRenderer.invoke('pr:findings', n),
    wakeReviewApps: (numbers) => ipcRenderer.invoke('pr:wakeReviewApps', numbers),
    keepReviewAppAwake: (number, on) => ipcRenderer.invoke('pr:keepReviewAppAwake', number, on),
    reviewDir: (n) => ipcRenderer.invoke('pr:reviewDir', n),
  },
  worktree: {
    create: (req) => ipcRenderer.invoke('wt:create', req),
    removalPlan: (path) => ipcRenderer.invoke('wt:removalPlan', path),
    remove: (path, seen) => ipcRenderer.invoke('wt:remove', path, seen),
    contextMenu: (path) => ipcRenderer.invoke('wt:contextMenu', path),
  },
  files: {
    artifacts: (root) => ipcRenderer.invoke('files:artifacts', root),
    read: (root, path, known) => ipcRenderer.invoke('files:read', root, path, known),
    thumbnail: (root, path, px) => ipcRenderer.invoke('files:thumbnail', root, path, px),
    quickLook: (root, path) => ipcRenderer.invoke('files:quickLook', root, path),
    openInEditor: (root, path) => ipcRenderer.invoke('files:openInEditor', root, path),
    contextMenu: (root, path, canSend) => ipcRenderer.invoke('files:contextMenu', root, path, canSend),
  },
  pty: {
    create: (cwd, cols, rows, command) => ipcRenderer.invoke('pty:create', cwd, cols, rows, command),
    attach: (id) => ipcRenderer.invoke('pty:attach', id),
    detach: (id) => ipcRenderer.invoke('pty:detach', id),
    input: (id, data) => ipcRenderer.send('pty:input', id, data),
    resize: (id, cols, rows) => ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id) => ipcRenderer.invoke('pty:kill', id),
    onEvent: (listener) => {
      const handler = (_: IpcRendererEvent, e: PtyEvent) => listener(e)
      ipcRenderer.on('pty:event', handler)
      return () => ipcRenderer.off('pty:event', handler)
    },
  },
}

contextBridge.exposeInMainWorld('mc', bridge)
