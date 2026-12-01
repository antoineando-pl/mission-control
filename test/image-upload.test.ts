import { describe, expect, it } from 'vitest'
import {
  checkImage,
  MAX_IMAGE_BYTES,
  parsePolicy,
  parseUploadPage,
  redactTokens,
  uploadImage,
  uploadMarkers,
  type Fetch,
} from '../server/actions/imageUpload.ts'
import {
  altText,
  hasPendingUpload,
  imageMarkdown,
  insertAt,
  insertBlock,
  replacePlaceholder,
  uploadPlaceholder,
} from '../web/lib/imagePaste.ts'

// github.com is mocked: nothing is uploaded from a test. Pages and policies are synthetic, shaped like GitHub's.

const PAGE = `<html><head><meta name="user-login" content="octocat"></head><body>
<file-attachment class="js-upload-markdown-image" data-upload-policy-url="/upload/policies/assets">
<input type="hidden" value="tok-123" data-csrf="true" class="js-data-upload-policy-url-csrf" />
</file-attachment></body></html>`

const image = (bytes = 4, type = 'image/png') => ({ name: 'image.png', type, data: new Uint8Array(bytes).buffer })

const POLICY = {
  upload_url: 'https://storage.example.com/bucket',
  header: {},
  asset: { id: 7, name: 'image.png', href: 'https://github.com/user-attachments/assets/abc-123' },
  form: { key: 'k/abc', policy: 'p', 'Content-Type': 'image/png' },
  same_origin: false,
  asset_upload_url: '/upload/assets/7',
  asset_upload_authenticity_token: 'asset-tok',
}

describe('parseUploadPage', () => {
  it('reads the signed-in user and the upload token', () => {
    expect(parseUploadPage(PAGE)).toEqual({ login: 'octocat', token: 'tok-123' })
  })
  it('is empty for a signed-out page', () => {
    expect(parseUploadPage('<meta name="user-login" content=""><p>Sign in</p>')).toEqual({ login: null, token: null })
  })
  it('knows the user even when the page has no upload form (SSO prompt)', () => {
    expect(parseUploadPage('<meta content="octocat" name="user-login"><form action="/orgs/o/saml/initiate">')).toEqual({
      login: 'octocat',
      token: null,
    })
  })
})

describe('uploadMarkers', () => {
  it('lists where a page mentions uploads, with token values hidden and class names kept', () => {
    const html = `${PAGE}<script type="application/json">{"uploadPolicyUrl":"/upload/policies/assets","csrfToken":"aB3dE5fG7hI9jK1lM3nO5pQ7"}</script>`
    const markers = uploadMarkers(html).join('\n')
    expect(markers).toContain('js-data-upload-policy-url-csrf')
    expect(markers).toContain('"csrfToken": "<24 chars>"')
    expect(markers).not.toContain('aB3dE5fG7hI9jK1lM3nO5pQ7')
    expect(redactTokens('a-very-long-lowercase-class-name-here')).toBe('a-very-long-lowercase-class-name-here')
  })
})

describe('checkImage', () => {
  it('takes an image', () => expect(() => checkImage(image())).not.toThrow())
  it('refuses other files, empty ones and those over 10 MB', () => {
    expect(() => checkImage(image(4, 'application/pdf'))).toThrow(/not an image/)
    expect(() => checkImage(image(0))).toThrow(/empty/)
    expect(() => checkImage(image(MAX_IMAGE_BYTES + 1))).toThrow(/10 MB/)
  })
})

describe('parsePolicy', () => {
  it('only accepts a github.com attachment URL', () => {
    expect(parsePolicy(POLICY).href).toBe('https://github.com/user-attachments/assets/abc-123')
    expect(() => parsePolicy({ ...POLICY, asset: { href: 'https://evil.example.com/x.png' } })).toThrow(/attachment URL/)
    expect(() => parsePolicy({ ...POLICY, asset_upload_url: 'https://elsewhere/x' })).toThrow(/asset URL/)
  })
})

describe('uploadImage', () => {
  const mock = (responses: Response[]) => {
    const calls: { url: string; init: RequestInit }[] = []
    const fetch: Fetch = async (url, init = {}) => {
      calls.push({ url, init })
      return responses.shift() ?? new Response('', { status: 500 })
    }
    return { fetch, calls }
  }
  const ctx = (fetch: Fetch) => ({ fetch, pageUrl: 'https://github.com/o/r/pull/1', token: 'tok-123', repositoryId: 42 })

  it('asks for a policy, uploads with its form, then marks the asset done', async () => {
    const { fetch, calls } = mock([Response.json(POLICY), new Response(null, { status: 204 }), Response.json({})])
    await expect(uploadImage(ctx(fetch), image())).resolves.toBe('https://github.com/user-attachments/assets/abc-123')

    expect(calls.map((c) => [c.init.method, c.url, c.init.credentials])).toEqual([
      ['POST', 'https://github.com/upload/policies/assets', 'include'],
      ['POST', 'https://storage.example.com/bucket', 'omit'],
      ['PUT', 'https://github.com/upload/assets/7', 'include'],
    ])
    const ask = calls[0]!.init.body as FormData
    expect(Object.fromEntries(ask)).toEqual({
      name: 'image.png',
      size: '4',
      content_type: 'image/png',
      authenticity_token: 'tok-123',
      repository_id: '42',
    })
    const upload = calls[1]!.init.body as FormData
    expect(upload.get('key')).toBe('k/abc')
    expect(upload.get('file')).toBeInstanceOf(Blob)
    expect((calls[2]!.init.body as FormData).get('authenticity_token')).toBe('asset-tok')
  })

  it("reports GitHub's refusal with its status, before uploading anything", async () => {
    const { fetch, calls } = mock([Response.json({ errors: ['Bad Size'] }, { status: 422 })])
    await expect(uploadImage(ctx(fetch), image())).rejects.toMatchObject({ status: 422, message: expect.stringMatching(/422: Bad Size/) })
    expect(calls).toHaveLength(1)
  })

  it('sends nothing for a file that is not an image', async () => {
    const { fetch, calls } = mock([])
    await expect(uploadImage(ctx(fetch), image(4, 'text/plain'))).rejects.toThrow(/not an image/)
    expect(calls).toHaveLength(0)
  })
})

describe('pasted image text', () => {
  it('numbers placeholders, so two screenshots named image.png stay apart', () => {
    const a = uploadPlaceholder('image.png')
    const b = uploadPlaceholder('image.png')
    expect(a).not.toBe(b)
    expect(a).toMatch(/^!\[Uploading image \(\d+\)…\]\(\)$/)
    expect(hasPendingUpload(`Look:\n${a}`)).toBe(true)
    expect(hasPendingUpload('![image](https://github.com/user-attachments/assets/x)')).toBe(false)
  })
  it('inserts at the cursor and swaps the placeholder for the markdown', () => {
    const p = uploadPlaceholder('shot.png')
    const body = insertAt('before  after', 7, 7, p)
    expect(body).toBe(`before ${p} after`)
    expect(replacePlaceholder(`x${body}`, p, imageMarkdown('shot.png', 'https://u/$&'))).toBe('xbefore ![shot](https://u/$&) after')
    expect(replacePlaceholder(body, p, '')).toBe('before  after')
  })
  it('puts a pasted image on a line of its own, the cursor after it', () => {
    expect(insertBlock('Look: ', 6, 6, 'IMG')).toEqual({ body: 'Look: \nIMG', cursor: 10 })
    expect(insertBlock('ab', 1, 1, 'IMG')).toEqual({ body: 'a\nIMG\nb', cursor: 5 })
    expect(insertBlock('a\n\nb', 2, 2, 'IMG')).toEqual({ body: 'a\nIMG\nb', cursor: 5 })
    expect(insertBlock('', 0, 0, 'IMG')).toEqual({ body: 'IMG', cursor: 3 })
  })
  it('keeps brackets out of the alt text', () => {
    expect(altText('a [b].png')).toBe('a b')
    expect(altText('.png')).toBe('image')
  })
})
