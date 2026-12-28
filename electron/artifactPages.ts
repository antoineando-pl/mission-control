// v131: HTML artifacts as pages. The main process serves `mc-artifact://<host>/<path>`: one host per worktree (its
// own origin, never the window's), each request checked against what the worktree may show (pageFile). Read-only.
import { pathToFileURL } from 'node:url'
import { net, protocol } from 'electron'
import { PAGE_SCHEME } from '../shared/artifactPage.ts'
import { pageFile, pageHost } from '../server/collectors/artifactPages.ts'

/** Before the app is ready: a standard scheme (relative links resolve), secure (fonts, fetch, video) */
export function registerPageScheme(): void {
  protocol.registerSchemesAsPrivileged([{ scheme: PAGE_SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } }])
}

const notFound = () => new Response('Not found', { status: 404, headers: { 'content-type': 'text/plain' } })

/**
 * Serves the pages (after the app is ready). `artifactsDir` is read at each request (a settings save changes it);
 * `isShown` says whether a worktree is still one the app shows. `hostOf` gives a worktree's host, which only then
 * answers.
 */
export function servePages({ artifactsDir, isShown }: { artifactsDir: () => string; isShown: (root: string) => boolean }) {
  const roots = new Map<string, string>()
  protocol.handle(PAGE_SCHEME, async (request) => {
    const url = new URL(request.url)
    const root = roots.get(url.host)
    if (request.method !== 'GET' || !root || !isShown(root)) return notFound()
    let abs: string
    try {
      abs = pageFile(root, artifactsDir(), url.pathname)
    } catch {
      return notFound()
    }
    const range = request.headers.get('range')
    const file = await net.fetch(pathToFileURL(abs).toString(), range ? { headers: { range } } : {}).catch(() => null)
    if (!file?.ok) return notFound()
    // Never cached: a page the agent rewrites shows its new images and styles when it reloads
    const headers = new Headers(file.headers)
    headers.set('cache-control', 'no-store')
    return new Response(file.body, { status: file.status, headers })
  })
  return {
    hostOf(root: string): string {
      const host = pageHost(root)
      roots.set(host, root)
      return host
    },
  }
}
