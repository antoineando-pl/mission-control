import { createContext, useContext, useRef, useState, type ClipboardEvent, type DragEvent, type TextareaHTMLAttributes } from 'react'
import { prRef } from '../../shared/prKey.ts'
import type { PrRef } from '../../shared/types.ts'
import { errorMessage } from '../lib/format.ts'
import { imageMarkdown, insertBlock, replacePlaceholder, uploadPlaceholder } from '../lib/imagePaste.ts'

/** The PR whose page images pasted in its comment boxes are uploaded from; null: pasting images is off */
export const ImageUploadPr = createContext<PrRef | null>(null)

const imagesOf = (files: FileList | undefined): File[] => [...(files ?? [])].filter((f) => f.type.startsWith('image/'))

/**
 * A markdown text box where pasted or dropped images upload to GitHub (v22), like on github.com: a placeholder at
 * the cursor, then the image's markdown. Updates are functions of the latest text, since an upload ends after the
 * user typed on. Text pastes behave as usual; images too outside a PR (no `ImageUploadPr`) or in browser mode.
 */
export function MarkdownTextarea({
  value,
  onValueChange,
  ...props
}: Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, 'value' | 'onChange'> & {
  value: string
  onValueChange: (update: (body: string) => string) => void
}) {
  const pr = useContext(ImageUploadPr)
  const ref = useRef<HTMLTextAreaElement>(null)
  const [error, setError] = useState<string | null>(null)
  const enabled = pr !== null && !!window.mc

  const attach = (images: File[], start: number, end: number) => {
    const placeholders = images.map((f) => uploadPlaceholder(f.name))
    // From the text on screen: a paste comes before any upload of it ends
    const { body, cursor } = insertBlock(value, start, end, placeholders.join('\n'))
    onValueChange(() => body)
    requestAnimationFrame(() => ref.current?.setSelectionRange(cursor, cursor))
    setError(null)
    images.forEach(async (file, i) => {
      const placeholder = placeholders[i]!
      try {
        const url = await window.mc!.pr.uploadImage(prRef(pr!), { name: file.name, type: file.type, data: await file.arrayBuffer() })
        onValueChange((body) => replacePlaceholder(body, placeholder, imageMarkdown(file.name, url)))
      } catch (e) {
        onValueChange((body) => replacePlaceholder(body, placeholder, ''))
        setError(`${file.name}: ${errorMessage(e)}`)
      }
    })
  }

  const onPaste = (e: ClipboardEvent<HTMLTextAreaElement>) => {
    const images = imagesOf(e.clipboardData?.files)
    if (!enabled || images.length === 0) return
    e.preventDefault()
    attach(images, e.currentTarget.selectionStart, e.currentTarget.selectionEnd)
  }
  const onDragOver = (e: DragEvent<HTMLTextAreaElement>) => {
    if (enabled && e.dataTransfer.types.includes('Files')) e.preventDefault()
  }
  const onDrop = (e: DragEvent<HTMLTextAreaElement>) => {
    const images = imagesOf(e.dataTransfer?.files)
    if (!enabled || images.length === 0) return
    e.preventDefault()
    attach(images, e.currentTarget.selectionStart, e.currentTarget.selectionEnd)
  }

  return (
    <>
      <textarea
        {...props}
        ref={ref}
        value={value}
        onChange={(e) => {
          const body = e.target.value
          onValueChange(() => body)
        }}
        onPaste={onPaste}
        onDragOver={onDragOver}
        onDrop={onDrop}
      />
      {error && <div className="bad">{error}</div>}
    </>
  )
}
