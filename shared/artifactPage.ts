// v131: an HTML artifact shown as a page in the Artifacts tab's viewer, in a frame of its own served by the main
// process over `mc-artifact://` (electron/artifactPages.ts, server/collectors/artifactPages.ts). Pure.

/** The scheme the main process serves artifact pages on: one host per worktree, its own origin */
export const PAGE_SCHEME = 'mc-artifact'

/**
 * The frame's sandbox: scripts run (charts, slides) in the page's own origin, never the app's (`mc-artifact://<host>`,
 * not `file://`), so it can't reach the window or `window.mc`; popups only to be opened in the browser (main.ts), no
 * top navigation, no forms, no downloads.
 */
export const PAGE_SANDBOX = 'allow-scripts allow-same-origin allow-popups'

/** Whether the viewer shows this file as a page (its source one click away) */
export function isHtmlPage(path: string): boolean {
  return /\.html?$/i.test(path)
}

/**
 * v133: whether the viewer shows this file as formatted markdown (its source one click away). Its images load from
 * the same `mc-artifact://` host, so it gets a page URL too, as the base of their relative paths.
 */
export function isMarkdownDoc(path: string): boolean {
  return /\.(md|markdown)$/i.test(path)
}
