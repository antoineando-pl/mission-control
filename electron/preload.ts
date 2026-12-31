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
    onOpenSettings: (listener) => {
      const handler = () => listener()
      ipcRenderer.on('app:openSettings', handler)
      return () => ipcRenderer.off('app:openSettings', handler)
    },
    onRefresh: (listener) => {
      const handler = () => listener()
      ipcRenderer.on('app:refresh', handler)
      return () => ipcRenderer.off('app:refresh', handler)
    },
    onReopenTab: (listener) => {
      const handler = () => listener()
      ipcRenderer.on('app:reopenTab', handler)
      return () => ipcRenderer.off('app:reopenTab', handler)
    },
    onMenuBarReveal: (listener) => {
      const handler = (_: IpcRendererEvent, push: number) => listener(push)
      ipcRenderer.on('app:menuBarReveal', handler)
      return () => ipcRenderer.off('app:menuBarReveal', handler)
    },
    tabMenu: (can) => ipcRenderer.invoke('app:tabMenu', can),
  },
  settings: {
    get: () => ipcRenderer.invoke('settings:get'),
    inspect: (path) => ipcRenderer.invoke('settings:inspect', path),
    pickDirectory: () => ipcRenderer.invoke('settings:pickDirectory'),
    saveRepo: (repo) => ipcRenderer.invoke('settings:saveRepo', repo),
    removeRepo: (id) => ipcRenderer.invoke('settings:removeRepo', id),
    moveRepo: (id, index) => ipcRenderer.invoke('settings:moveRepo', id, index),
    saveGeneral: (general) => ipcRenderer.invoke('settings:saveGeneral', general),
    saveCommands: (commands) => ipcRenderer.invoke('settings:saveCommands', commands),
    prerequisites: (recheck) => ipcRenderer.invoke('settings:prerequisites', recheck === true),
  },
  pr: {
    detail: (pr) => ipcRenderer.invoke('pr:detail', pr),
    enqueue: (pr, head) => ipcRenderer.invoke('pr:enqueue', pr, head),
    dequeue: (pr) => ipcRenderer.invoke('pr:dequeue', pr),
    merge: (pr, head) => ipcRenderer.invoke('pr:merge', pr, head),
    updateBranch: (pr, head) => ipcRenderer.invoke('pr:updateBranch', pr, head),
    updateBody: (pr, body, expected) => ipcRenderer.invoke('pr:updateBody', pr, body, expected),
    renderMarkdown: (pr, text) => ipcRenderer.invoke('pr:renderMarkdown', pr, text),
    markReady: (pr) => ipcRenderer.invoke('pr:markReady', pr),
    rerequestReview: (pr, login) => ipcRenderer.invoke('pr:rerequestReview', pr, login),
    reviewerCandidates: (pr, query) => ipcRenderer.invoke('pr:reviewerCandidates', pr, query),
    mentionCandidates: (pr, query) => ipcRenderer.invoke('pr:mentionCandidates', pr, query),
    addReviewer: (pr, who) => ipcRenderer.invoke('pr:addReviewer', pr, who),
    removeReviewer: (pr, who) => ipcRenderer.invoke('pr:removeReviewer', pr, who),
    rerunFailedJobs: (pr, head) => ipcRenderer.invoke('pr:rerunFailedJobs', pr, head),
    conflicts: (pr, base, head) => ipcRenderer.invoke('pr:conflicts', pr, base, head),
    contextMenu: (pr) => ipcRenderer.invoke('pr:contextMenu', pr),
    reviewContextMenu: (pr) => ipcRenderer.invoke('pr:reviewContextMenu', pr),
    diff: (pr, base, head, since) => ipcRenderer.invoke('pr:diff', pr, base, head, since ?? null),
    submitReview: (req) => ipcRenderer.invoke('pr:submitReview', req),
    replyToThread: (pr, id, body) => ipcRenderer.invoke('pr:replyToThread', pr, id, body),
    resolveThread: (pr, id, resolved) => ipcRenderer.invoke('pr:resolveThread', pr, id, resolved),
    comment: (pr, prId, body) => ipcRenderer.invoke('pr:comment', pr, prId, body),
    uploadImage: (pr, image) => ipcRenderer.invoke('pr:uploadImage', pr, image),
    findings: (pr) => ipcRenderer.invoke('pr:findings', pr),
    wakeReviewApps: (prs) => ipcRenderer.invoke('pr:wakeReviewApps', prs),
    keepReviewAppAwake: (pr, on) => ipcRenderer.invoke('pr:keepReviewAppAwake', pr, on),
    reviewDir: (pr) => ipcRenderer.invoke('pr:reviewDir', pr),
  },
  worktree: {
    create: (req) => ipcRenderer.invoke('wt:create', req),
    removalPlan: (path) => ipcRenderer.invoke('wt:removalPlan', path),
    remove: (path, seen) => ipcRenderer.invoke('wt:remove', path, seen),
    dismissJobs: (ids) => ipcRenderer.invoke('wt:dismissJobs', ids),
    contextMenu: (path) => ipcRenderer.invoke('wt:contextMenu', path),
    openInEditor: (path) => ipcRenderer.invoke('wt:openInEditor', path),
    rename: (path, name) => ipcRenderer.invoke('wt:rename', path, name),
  },
  files: {
    artifacts: (root) => ipcRenderer.invoke('files:artifacts', root),
    read: (root, path, known) => ipcRenderer.invoke('files:read', root, path, known),
    pageUrl: (root, path) => ipcRenderer.invoke('files:pageUrl', root, path),
    thumbnail: (root, path, px) => ipcRenderer.invoke('files:thumbnail', root, path, px),
    quickLook: (root, path) => ipcRenderer.invoke('files:quickLook', root, path),
    openInEditor: (root, path) => ipcRenderer.invoke('files:openInEditor', root, path),
    contextMenu: (root, path, canSend) => ipcRenderer.invoke('files:contextMenu', root, path, canSend),
  },
  dev: {
    start: (path, cols, rows) => ipcRenderer.invoke('dev:start', path, cols, rows),
    stop: (path, force) => ipcRenderer.invoke('dev:stop', path, force),
  },
  pty: {
    create: (cwd, cols, rows, command) => ipcRenderer.invoke('pty:create', cwd, cols, rows, command),
    attach: (id) => ipcRenderer.invoke('pty:attach', id),
    detach: (id) => ipcRenderer.invoke('pty:detach', id),
    input: (id, data) => ipcRenderer.send('pty:input', id, data),
    resize: (id, cols, rows) => ipcRenderer.send('pty:resize', id, cols, rows),
    kill: (id) => ipcRenderer.invoke('pty:kill', id),
    restartDaemon: (pid) => ipcRenderer.invoke('pty:restartDaemon', pid),
    onEvent: (listener) => {
      const handler = (_: IpcRendererEvent, e: PtyEvent) => listener(e)
      ipcRenderer.on('pty:event', handler)
      return () => ipcRenderer.off('pty:event', handler)
    },
  },
}

contextBridge.exposeInMainWorld('mc', bridge)
