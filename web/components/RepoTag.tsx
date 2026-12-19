/** v75: a quiet mono tag naming an item's repo (the overview, ⌘K), shown only where items of several repos mix */
export function RepoTag({ name }: { name: string }) {
  return (
    <span className="repo-tag" title={`In ${name}`}>
      {name}
    </span>
  )
}
