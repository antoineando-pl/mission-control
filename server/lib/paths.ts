/** Whether `path` is `dir` or somewhere below it (a sibling sharing its prefix, like `dir.old`, is not). */
export const isInside = (path: string, dir: string) => path === dir || path.startsWith(`${dir}/`)
