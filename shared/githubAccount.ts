// v143: a repo's gh account (`RepoSettings.githubAccount`), as settings.json and its Settings page check it. Pure.

/** A GitHub login: letters, digits and single hyphens, not at either end, at most 39 characters */
export const GITHUB_LOGIN = /^(?=.{1,39}$)[A-Za-z0-9](?:-?[A-Za-z0-9])*$/

/**
 * What is wrong with an account typed for a repo, null when it is fine: empty (gh's active account), or a login gh is
 * signed in to. `signedIn` null: the list couldn't be read, only the login's shape is checked
 */
export function githubAccountError(account: string, signedIn: readonly string[] | null): string | null {
  const login = account.trim()
  if (!login) return null
  if (!GITHUB_LOGIN.test(login)) return `“${login}” isn't a GitHub login`
  if (signedIn && !signedIn.some((a) => a.toLowerCase() === login.toLowerCase()))
    return signedIn.length
      ? `gh isn't signed in as ${login}: run gh auth login, or pick ${signedIn.join(', ')}`
      : `gh isn't signed in as ${login}: run gh auth login`
  return null
}

/** The login as gh spells it ("antoineando" -> "AntoineAndo"), else as typed, trimmed; null for none */
export function githubAccountOf(account: string, signedIn: readonly string[] | null): string | null {
  const login = account.trim()
  if (!login) return null
  return signedIn?.find((a) => a.toLowerCase() === login.toLowerCase()) ?? login
}
