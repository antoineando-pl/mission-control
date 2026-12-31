// github.com as a signed-in browser would see it, for what GitHub's API can't do: attaching images to comments
// (v22, server/actions/imageUpload.ts). The cookies live in their own persistent session, apart from the app's
// window, which never loads remote pages. Signing in happens in a plain window (no preload, no Node) the user
// drives; the app only reads the upload token from its pages.
import { BrowserWindow, session } from 'electron'
import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { PastedImage } from '../shared/bridge.ts'
import { appRoot } from './appEnv.ts'
import { ghGraphql } from '../server/collectors/prs.ts'
import { githubOf, type RepoConfig } from '../server/config.ts'
import { GITHUB, parseUploadPage, uploadImage, uploadMarkers, type Fetch } from '../server/actions/imageUpload.ts'

const PARTITION = 'persist:github'
const githubSession = () => session.fromPartition(PARTITION)
const fetchAsSignedIn: Fetch = (url, init) => githubSession().fetch(url, init)

let token: { pageUrl: string; token: string } | null = null
/** One sign-in at a time: images pasted meanwhile wait for it */
let pending: Promise<{ pageUrl: string; token: string }> | null = null
/** Each GitHub repo's database id (owner/name -> id) */
const repositoryIds = new Map<string, number>()

/**
 * When no page gave a token: what each one said about uploads (token values hidden), to see where GitHub moved it.
 * In the app's own tmp/artifacts, overwritten on each failed lookup.
 */
const reportDir = () => join(appRoot, 'tmp', 'artifacts', 'Image upload debug')
const report: { at: string; pages: object[] } = { at: '', pages: [] }
async function saveReport(): Promise<void> {
  await mkdir(reportDir(), { recursive: true })
  await writeFile(join(reportDir(), 'upload-token-lookup.json'), `${JSON.stringify(report, null, 2)}\n`)
}

const LOOK_AGAIN_MS = [0, 1500, 4000]

/**
 * Opens a github.com window on `url` and resolves with the upload token once a page shows it (signed in, SSO done,
 * back on the PR); rejects if the user closes it first. A page is read on load and again a few seconds later, once
 * its scripts have drawn the comment box.
 */
function signIn(url: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const win = new BrowserWindow({
      width: 960,
      height: 820,
      title: 'Sign in to GitHub to attach images',
      webPreferences: { partition: PARTITION, contextIsolation: true, sandbox: true, nodeIntegration: false },
    })
    let found: string | null = null
    let signedIn = false
    const read = async (delay: number) => {
      if (found || win.isDestroyed()) return
      const at = win.webContents.getURL()
      if (!at.startsWith(`${GITHUB}/`)) return // the identity provider's pages (SSO)
      const html: unknown = await win.webContents.executeJavaScript('document.documentElement.outerHTML').catch(() => '')
      const page = parseUploadPage(typeof html === 'string' ? html : '')
      signedIn ||= !!page.login
      if (page.token) {
        found = page.token
        win.close()
        return
      }
      if (page.login) {
        report.pages.push({ in: 'window', url: at, afterMs: delay, signedIn: true, markers: uploadMarkers(String(html)) })
        void saveReport().catch(() => undefined)
      }
    }
    win.webContents.on('did-finish-load', () => {
      for (const ms of LOOK_AGAIN_MS) setTimeout(() => void read(ms), ms)
    })
    win.on('closed', () => {
      if (found) return resolve(found)
      reject(
        new Error(
          signedIn
            ? `github.com didn't show its upload form, so the image was not attached (what it showed: tmp/artifacts/Image upload debug/)`
            : 'Not signed in to github.com: the image was not attached',
        ),
      )
    })
    void win.loadURL(url)
  })
}

/**
 * The upload token, read without a window when the session is signed in: the PR's page first, then pages that have
 * a comment box too. GitHub ties the token to the upload endpoint, not to the page it was shown on.
 */
async function uploadToken(github: string, number: number, fresh: boolean): Promise<{ pageUrl: string; token: string }> {
  if (token && !fresh) return token
  pending ??= (async () => {
    const prUrl = `${GITHUB}/${github}/pull/${number}`
    const pages = [prUrl, `${GITHUB}/${github}/issues/new`, `${GITHUB}/${github}/releases/new`]
    report.at = new Date().toISOString()
    report.pages = []
    let signedIn = false
    for (const pageUrl of pages) {
      const res = await fetchAsSignedIn(pageUrl, { credentials: 'include', headers: { Accept: 'text/html' } })
      const html = await res.text()
      const page = parseUploadPage(html)
      if (page.token) return (token = { pageUrl, token: page.token })
      signedIn ||= !!page.login
      report.pages.push({ in: 'fetch', url: pageUrl, status: res.status, signedIn: !!page.login, markers: uploadMarkers(html) })
      if (!page.login) break // signed out: the other pages won't say more
    }
    await saveReport().catch(() => undefined)
    // Signed out (private repo pages are 404s), or signed in but the org's SSO wants confirming: the user does it
    const value = await signIn(signedIn ? prUrl : `${GITHUB}/login?return_to=${encodeURIComponent(new URL(prUrl).pathname)}`)
    return (token = { pageUrl: prUrl, token: value })
  })().finally(() => (pending = null))
  return pending
}

async function repoId(repo: RepoConfig, github: string): Promise<number> {
  const known = repositoryIds.get(github)
  if (known) return known
  const [owner, name] = github.split('/') as [string, string]
  const data = (await ghGraphql(`query($owner: String!, $name: String!) { repository(owner: $owner, name: $name) { databaseId } }`, {
    owner,
    name,
  }, repo)) as any
  const id = data?.repository?.databaseId
  if (!Number.isInteger(id)) throw new Error(`no repository id for ${github}`)
  repositoryIds.set(github, id)
  return id
}

/** Uploads an image pasted in a comment on PR `number`; once more with a fresh token if GitHub refuses the old one */
export async function attachImage(repo: RepoConfig, number: number, image: PastedImage): Promise<string> {
  if (!Number.isInteger(number) || number <= 0) throw new Error(`invalid PR number ${number}`)
  const github = githubOf(repo)
  const id = await repoId(repo, github)
  const attempt = async (fresh: boolean) => uploadImage({ fetch: fetchAsSignedIn, repositoryId: id, ...(await uploadToken(github, number, fresh)) }, image)
  try {
    return await attempt(false)
  } catch (e) {
    const status = (e as { status?: number }).status
    if (status !== 401 && status !== 403 && status !== 422) throw e
    return attempt(true) // expired token or signed out since: read the page again (sign in again if needed)
  }
}
