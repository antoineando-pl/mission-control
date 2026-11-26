import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react'
import type { FileEntry } from '../../shared/types.ts'
import { useLocalStorage } from '../hooks/useLocalStorage.ts'
import { usePolling } from '../hooks/usePolling.ts'
import { errorMessage, shortenHome } from '../lib/format.ts'

/** Visible directories are re-listed this often while the tab is open, so the tree follows Claude's edits. */
const REFRESH_MS = 5_000

const join = (dir: string, name: string) => (dir ? `${dir}/${name}` : name)

/** Expanded directories whose ancestors are all expanded too, i.e. the ones on screen (and '' for the root). */
function visibleDirs(expanded: Set<string>): string[] {
  const shown = [...expanded].filter((dir) => {
    const parts = dir.split('/')
    return parts.every((_, i) => i === 0 || expanded.has(parts.slice(0, i).join('/')))
  })
  return ['', ...shown]
}

/**
 * File explorer of one directory (a worktree, usually). Directories are listed lazily when expanded;
 * which ones are expanded is remembered per directory. Clicking a file opens it (`onOpenFile`).
 */
export function FileTree({
  root,
  selected,
  onOpenFile,
  onContextMenu,
}: {
  root: string
  /** The file open in the viewer, highlighted in the tree */
  selected: string | null
  onOpenFile: (path: string) => void
  /** Right-click on an entry (file or directory) */
  onContextMenu: (path: string, isDir: boolean) => (e: MouseEvent) => void
}) {
  const [expandedList, setExpandedList] = useLocalStorage<string[]>(`mc.files.${root}`, [])
  const expanded = new Set(expandedList)
  const [listings, setListings] = useState<Record<string, FileEntry[]>>({})
  const [errors, setErrors] = useState<Record<string, string>>({})

  const load = useCallback(
    async (dir: string) => {
      try {
        const entries = await window.mc!.files.list(root, dir)
        setListings((prev) => ({ ...prev, [dir]: entries }))
        setErrors(({ [dir]: _, ...rest }) => rest)
      } catch (e) {
        const message = errorMessage(e)
        // Deleted since it was expanded (branch switch, rm -r): forget it
        if (dir && message.includes('ENOENT')) setExpandedList((prev) => prev.filter((d) => d !== dir))
        else setErrors((prev) => ({ ...prev, [dir]: message }))
      }
    },
    [root, setExpandedList],
  )

  // Periodic refresh of what is on screen; reads the latest expansion through a ref
  const expandedRef = useRef(expandedList)
  useEffect(() => {
    expandedRef.current = expandedList
  }, [expandedList])
  const refreshVisible = useCallback(() => Promise.all(visibleDirs(new Set(expandedRef.current)).map(load)), [load])
  usePolling(refreshVisible, REFRESH_MS)

  const toggle = (dir: string) => {
    const next = new Set(expanded)
    if (next.has(dir)) next.delete(dir)
    else {
      next.add(dir)
      // The directory and any sub-directory left expanded inside it from before
      for (const d of visibleDirs(next)) if (d === dir || (d.startsWith(`${dir}/`) && !listings[d])) void load(d)
    }
    setExpandedList([...next])
  }

  const renderDir = (dir: string, depth: number, parentIgnored: boolean) => {
    const entries = listings[dir]
    const indent = { paddingLeft: 8 + depth * 14 }
    if (errors[dir] && !entries)
      return (
        <div className="file-row bad" style={indent}>
          {errors[dir]}
        </div>
      )
    if (!entries)
      return (
        <div className="file-row faint" style={indent}>
          …
        </div>
      )
    if (entries.length === 0)
      return (
        <div className="file-row faint" style={indent}>
          empty
        </div>
      )
    return (
      <ul role={depth === 0 ? 'tree' : 'group'} className="file-list-tree">
        {entries.map((e) => {
          const path = join(dir, e.name)
          const ignored = parentIgnored || e.ignored
          const cls = `file-row ${ignored ? 'ignored' : ''}`
          const name = (
            <>
              <span className="file-name">{e.name}</span>
              {e.symlink && <span className="faint"> →</span>}
            </>
          )
          if (!e.dir)
            return (
              <li key={path} role="treeitem" aria-selected={path === selected}>
                <button
                  type="button"
                  className={`${cls} file ${path === selected ? 'selected' : ''}`}
                  style={indent}
                  title={path}
                  onClick={() => onOpenFile(path)}
                  onContextMenu={onContextMenu(path, false)}
                >
                  <span className="chevron" />
                  {name}
                </button>
              </li>
            )
          const open = expanded.has(path)
          return (
            <li key={path} role="treeitem" aria-expanded={open}>
              <button type="button" className={`${cls} dir`} style={indent} title={path} onClick={() => toggle(path)} onContextMenu={onContextMenu(path, true)}>
                <span className="chevron">{open ? '▾' : '▸'}</span>
                {name}
              </button>
              {open && renderDir(path, depth + 1, ignored)}
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <div className="file-tree">
      <div className="file-tree-toolbar">
        <span className="faint" title={root}>
          {shortenHome(root)}
        </span>
        <div className="spacer" />
        <button type="button" disabled={expandedList.length === 0} onClick={() => setExpandedList([])}>
          collapse all
        </button>
      </div>
      <div className="file-tree-body">{renderDir('', 0, false)}</div>
    </div>
  )
}
