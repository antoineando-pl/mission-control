import type { PastedImage } from '../../shared/bridge.ts'

// Attaching an image to a comment (v22), like pasting one on github.com: GitHub has no API for it (tokens can't
// upload attachments), so this replays what its web page does, with the cookies of a github.com sign-in kept in the
// app's own session (electron/githubWeb.ts):
//   1. POST /upload/policies/assets (name, size, type, repository id, the page's upload token) -> an upload policy
//   2. POST the file to the storage URL the policy names, with the policy's form fields
//   3. PUT the policy's asset URL to mark the upload done -> the asset's https://github.com/user-attachments/… URL
// The file is not shown anywhere until the user posts a comment that links it. Electron passes its session's fetch.

export const GITHUB = 'https://github.com'
/** GitHub's limit for images */
export const MAX_IMAGE_BYTES = 10 * 1024 * 1024

export type Fetch = (url: string, init?: RequestInit) => Promise<Response>

/** What a github.com page says about uploading: who is signed in, and the upload policy's CSRF token */
export interface UploadPage {
  login: string | null
  token: string | null
}

const attr = (tag: string, name: string): string | null => tag.match(new RegExp(`\\s${name}="([^"]*)"`))?.[1] ?? null

/** Reads a PR page's HTML: `<meta name="user-login">` (empty when signed out) and the upload token input. */
export function parseUploadPage(html: string): UploadPage {
  const meta = html.match(/<meta[^>]*\sname="user-login"[^>]*>/)?.[0]
  const input = html.match(/<input[^>]*\bjs-data-upload-policy-url-csrf\b[^>]*>/)?.[0]
  return { login: (meta && attr(meta, 'content')) || null, token: (input && attr(input, 'value')) || null }
}

/** Hides what looks like a token or a secret: 24+ characters mixing lower case, upper case and digits */
export const redactTokens = (s: string): string =>
  s.replace(/[A-Za-z0-9+/_=-]{24,}/g, (m) => (/[a-z]/.test(m) && /[A-Z]/.test(m) && /\d/.test(m) ? `<${m.length} chars>` : m))

/**
 * Where a page mentions uploads, CSRF or authenticity tokens (tags, JSON keys, the policy URL), token values hidden:
 * for finding the upload token when GitHub changes its pages
 */
export function uploadMarkers(html: string): string[] {
  const out = new Set<string>()
  const cut = (s: string) => redactTokens(s).slice(0, 400)
  for (const m of html.matchAll(/<[a-z][\w-]*\s[^>]*>/gi)) if (/upload|csrf|authenticity/i.test(m[0])) out.add(`tag: ${cut(m[0])}`)
  for (const m of html.matchAll(/"([\w-]*(?:upload|csrf|authenticity)[\w-]*)"\s*:\s*("(?:[^"\\]|\\.)*"|[\w.]+)/gi))
    out.add(`json: "${m[1]}": ${cut(m[2]!)}`)
  for (const m of html.matchAll(/upload\/policies/g))
    out.add(`around: ${cut(html.slice(Math.max(0, m.index - 200), m.index + 200))}`)
  return [...out].slice(0, 120)
}

/** Refuses what GitHub would refuse anyway, before anything is sent. */
export function checkImage(file: PastedImage): void {
  if (!file || typeof file.name !== 'string' || !(file.data instanceof ArrayBuffer)) throw new Error('invalid image')
  if (!/^image\/[\w.+-]+$/.test(file.type)) throw new Error(`${file.name || 'This file'} is not an image`)
  if (file.data.byteLength === 0) throw new Error(`${file.name} is empty`)
  if (file.data.byteLength > MAX_IMAGE_BYTES)
    throw new Error(`${file.name} is ${(file.data.byteLength / 1024 / 1024).toFixed(1)} MB: GitHub takes images up to 10 MB`)
}

/** The parts of GitHub's upload policy used here, checked so only GitHub URLs end up in a comment */
interface Policy {
  uploadUrl: string
  header: Record<string, string>
  form: Record<string, string>
  sameOrigin: boolean
  uploadToken: string | null
  assetUploadUrl: string | null
  assetUploadToken: string | null
  href: string
}

const strings = (o: unknown): Record<string, string> =>
  Object.fromEntries(Object.entries(o && typeof o === 'object' ? o : {}).filter(([, v]) => typeof v === 'string')) as Record<
    string,
    string
  >

export function parsePolicy(json: any): Policy {
  const href = json?.asset?.href
  if (typeof href !== 'string' || !href.startsWith(`${GITHUB}/`)) throw new Error('GitHub returned no attachment URL')
  if (typeof json.upload_url !== 'string' || !json.upload_url.startsWith('https://')) throw new Error('GitHub returned no upload URL')
  const assetUploadUrl = json.asset_upload_url
  if (assetUploadUrl != null && (typeof assetUploadUrl !== 'string' || !assetUploadUrl.startsWith('/')))
    throw new Error('GitHub returned an unexpected asset URL')
  return {
    uploadUrl: json.upload_url,
    header: strings(json.header),
    form: strings(json.form),
    sameOrigin: json.same_origin === true,
    uploadToken: typeof json.upload_authenticity_token === 'string' ? json.upload_authenticity_token : null,
    assetUploadUrl: assetUploadUrl ?? null,
    assetUploadToken:
      typeof json.asset_upload_authenticity_token === 'string' ? json.asset_upload_authenticity_token : null,
    href,
  }
}

/** Status and GitHub's own words, for the error shown under the text box */
async function failure(step: string, res: Response): Promise<Error> {
  const text = await res.text().catch(() => '')
  let message = ''
  try {
    const json = JSON.parse(text)
    message = [json?.message, ...(Array.isArray(json?.errors) ? json.errors.map((e: any) => e?.message ?? e) : [])]
      .filter((m) => typeof m === 'string')
      .join(', ')
  } catch {
    // HTML or empty: the status says enough
  }
  return Object.assign(new Error(`${step} failed (HTTP ${res.status}${message ? `: ${message}` : ''})`), { status: res.status })
}

export interface UploadContext {
  /** Sends github.com's cookies (`credentials: 'include'`) */
  fetch: Fetch
  /** The PR page the token was read on, sent as Referer like the browser would */
  pageUrl: string
  token: string
  repositoryId: number
}

const XHR = { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest' }

/** Uploads one image; resolves with its https://github.com/user-attachments/… URL. */
export async function uploadImage(ctx: UploadContext, file: PastedImage): Promise<string> {
  checkImage(file)
  const headers = { ...XHR, Origin: GITHUB, Referer: ctx.pageUrl }
  const ask = new FormData()
  ask.append('name', file.name)
  ask.append('size', String(file.data.byteLength))
  ask.append('content_type', file.type)
  ask.append('authenticity_token', ctx.token)
  ask.append('repository_id', String(ctx.repositoryId))
  const res = await ctx.fetch(`${GITHUB}/upload/policies/assets`, { method: 'POST', body: ask, headers, credentials: 'include' })
  if (!res.ok) throw await failure('Asking GitHub to upload the image', res)
  const policy = parsePolicy(await res.json())

  const upload = new FormData()
  for (const [k, v] of Object.entries(policy.form)) upload.append(k, v)
  if (policy.sameOrigin && policy.uploadToken) upload.append('authenticity_token', policy.uploadToken)
  upload.append('file', new Blob([file.data], { type: file.type }), file.name)
  const stored = await ctx.fetch(policy.uploadUrl, {
    method: 'POST',
    body: upload,
    headers: policy.header,
    credentials: policy.sameOrigin ? 'include' : 'omit',
  })
  if (!stored.ok) throw await failure('Uploading the image', stored)

  if (policy.assetUploadUrl) {
    const done = new FormData()
    if (policy.assetUploadToken) done.append('authenticity_token', policy.assetUploadToken)
    const res = await ctx.fetch(`${GITHUB}${policy.assetUploadUrl}`, { method: 'PUT', body: done, headers, credentials: 'include' })
    if (!res.ok) throw await failure('Finishing the upload', res)
  }
  return policy.href
}
