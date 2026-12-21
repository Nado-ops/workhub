// Adding and managing logins from Work Hub (Team & settings), admins only.
//
// Creating a login needs Supabase's service_role key, which can do anything — so it ONLY lives here,
// as the Cloudflare secret SUPABASE_SERVICE_ROLE_KEY, and is only used AFTER we've checked (with the
// person's own login) that they're an admin. It's never sent to the browser.
//
// "Remove access" blocks the login instead of deleting it, so the person's history (tickets, leave,
// timesheets, claims) stays intact. It can be undone with "Give access back".
//
// "Delete permanently" (only for people already removed) cannot be undone: their files are deleted here,
// then the database function admin_delete_person() (migration 028) deletes their login and records.

/**
 * Headers for calling Supabase with the server key.
 * Older keys are JWTs ("eyJ…") and go in both headers. Newer secret keys ("sb_secret_…") are not JWTs:
 * Supabase rejects them in the Authorization header, so they go in `apikey` only.
 */
export function serviceHeaders(rawKey: string): Record<string, string> {
  const key = rawKey.trim()
  return key.startsWith('sb_')
    ? { apikey: key, 'Content-Type': 'application/json' }
    : { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }
}

export interface UsersEnv { SUPABASE_URL: string; SUPABASE_ANON_KEY: string; SUPABASE_SERVICE_ROLE_KEY?: string }

export class UserAdmin {
  constructor(private env: UsersEnv) {}

  get ready() { return Boolean(this.env.SUPABASE_SERVICE_ROLE_KEY) }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const key = this.env.SUPABASE_SERVICE_ROLE_KEY
    if (!key) throw new Error('Adding people isn’t set up yet: add the SUPABASE_SERVICE_ROLE_KEY secret in Cloudflare (README → Team).')
    const res = await fetch(`${this.env.SUPABASE_URL}/auth/v1${path}`, {
      ...init,
      headers: serviceHeaders(key),
    })
    const out = (await res.json().catch(() => ({}))) as T & { msg?: string; message?: string; error_description?: string }
    if (!res.ok) {
      const why = out.msg || out.message || out.error_description || `status ${res.status}`
      if (/already been registered|already exists/i.test(why)) throw new Error('Someone with that email already has a login. Find them in the list below.')
      if (/rate limit/i.test(why)) throw new Error('Supabase has hit its email limit for now. Wait an hour, or set up your own email sender in Supabase (README → Team).')
      throw new Error(`Supabase: ${why}`)
    }
    return out
  }

  /** Create the login and email an invite link (they set their own password). */
  invite(email: string, fullName: string, redirectTo: string) {
    return this.call<{ id: string }>(`/invite?redirect_to=${encodeURIComponent(redirectTo)}`, {
      method: 'POST', body: JSON.stringify({ email, data: { full_name: fullName } }),
    })
  }

  /** Login status for everyone: invite waiting, last login, blocked. */
  async list() {
    const out: { id: string; invited_at: string | null; last_sign_in_at: string | null; banned_until: string | null }[] = []
    for (let page = 1; page <= 20; page++) {
      const r = await this.call<{ users: { id: string; invited_at?: string; last_sign_in_at?: string; banned_until?: string }[] }>(`/admin/users?page=${page}&per_page=200`)
      out.push(...r.users.map((u) => ({ id: u.id, invited_at: u.invited_at ?? null, last_sign_in_at: u.last_sign_in_at ?? null, banned_until: u.banned_until ?? null })))
      if (r.users.length < 200) break
    }
    return out
  }

  /** Block or unblock a login. ~100 years = until you unblock it. */
  setBlocked(userId: string, blocked: boolean) {
    return this.call(`/admin/users/${userId}`, { method: 'PUT', body: JSON.stringify({ ban_duration: blocked ? '876000h' : 'none' }) })
  }

  /**
   * Delete every file in a person's own folders: receipts/<id>, hr-docs/<id>, study-files/<id>.
   * Storage has no "delete folder", so we list the files (going into sub-folders) and delete them in batches.
   */
  async deletePersonFiles(userId: string) {
    const key = this.env.SUPABASE_SERVICE_ROLE_KEY
    if (!key) throw new Error('Deleting people isn’t set up yet: add the SUPABASE_SERVICE_ROLE_KEY secret in Cloudflare.')
    const storage = `${this.env.SUPABASE_URL}/storage/v1`
    const headers = serviceHeaders(key)

    // Files have an id; folders don't. Returns every file path under `prefix`.
    const listAll = async (bucket: string, prefix: string): Promise<string[]> => {
      const paths: string[] = []
      for (let offset = 0; ; offset += 1000) {
        const res = await fetch(`${storage}/object/list/${bucket}`, {
          method: 'POST', headers, body: JSON.stringify({ prefix, limit: 1000, offset }),
        })
        if (!res.ok) throw new Error(`Couldn’t list files in ${bucket} (${res.status}).`)
        const items = (await res.json()) as { name: string; id: string | null }[]
        for (const item of items) {
          const path = `${prefix}/${item.name}`
          if (item.id) paths.push(path)
          else paths.push(...(await listAll(bucket, path)))
        }
        if (items.length < 1000) return paths
      }
    }

    for (const bucket of ['receipts', 'hr-docs', 'study-files']) {
      const paths = await listAll(bucket, userId)
      for (let i = 0; i < paths.length; i += 100) {
        const res = await fetch(`${storage}/object/${bucket}`, {
          method: 'DELETE', headers, body: JSON.stringify({ prefixes: paths.slice(i, i + 100) }),
        })
        if (!res.ok) throw new Error(`Couldn’t delete files in ${bucket} (${res.status}).`)
      }
    }
  }

  /**
   * "View as" (Team & settings): a short-lived login for someone else, so an admin can see Work Hub exactly as they do.
   * We make a one-time sign-in link for them (nothing is emailed) and use it straight away here on the server.
   * Only the access token (valid about an hour) goes back to the browser; the refresh token is never sent.
   * The browser only reads with it (src/lib/preview.ts blocks every change).
   */
  async previewLogin(userId: string) {
    const user = await this.call<{ email?: string; email_confirmed_at?: string | null; last_sign_in_at?: string | null; banned_until?: string | null }>(`/admin/users/${userId}`)
    if (!user.email) throw new Error('That person has no email address.')
    if (user.banned_until && new Date(user.banned_until) > new Date()) throw new Error('Their access is removed, so there’s nothing to preview.')
    // Signing in would accept a waiting invite for them, so we only preview people who have logged in before.
    if (!user.email_confirmed_at || !user.last_sign_in_at) {
      throw new Error('They haven’t accepted their invite yet. Preview works once they’ve logged in for the first time.')
    }
    const link = await this.call<{ hashed_token?: string; properties?: { hashed_token?: string } }>('/admin/generate_link', {
      method: 'POST', body: JSON.stringify({ type: 'magiclink', email: user.email }),
    })
    const tokenHash = link.hashed_token ?? link.properties?.hashed_token
    if (!tokenHash) throw new Error('Supabase didn’t return a sign-in link.')
    const res = await fetch(`${this.env.SUPABASE_URL}/auth/v1/verify`, {
      method: 'POST',
      headers: { apikey: this.env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ type: 'magiclink', token_hash: tokenHash }),
    })
    const session = (await res.json().catch(() => ({}))) as { access_token?: string; expires_at?: number; expires_in?: number; msg?: string }
    if (!res.ok || !session.access_token) throw new Error(`Supabase: ${session.msg ?? `status ${res.status}`}`)
    const expiresAt = session.expires_at ?? Math.floor(Date.now() / 1000) + (session.expires_in ?? 3600)
    return { access_token: session.access_token, expires_at: expiresAt }
  }

  /** Email a "set your password" link (works for a waiting invite and for a forgotten password). */
  async sendLoginLink(email: string, redirectTo: string) {
    const res = await fetch(`${this.env.SUPABASE_URL}/auth/v1/recover?redirect_to=${encodeURIComponent(redirectTo)}`, {
      method: 'POST',
      headers: { apikey: this.env.SUPABASE_ANON_KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    })
    if (!res.ok) throw new Error(res.status === 429 ? 'Supabase has hit its email limit. Try again in an hour.' : `Couldn’t send the link (${res.status}).`)
  }
}
