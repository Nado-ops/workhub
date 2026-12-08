// Brand library: brand guides and designs, stored in a SharePoint folder (migration 029).
//
// Work Hub keeps only the list of brands (table brand_folders). The files themselves live in SharePoint,
// in one main folder ("Work Hub - Brand library") with a sub-folder per brand.
//
// How we talk to SharePoint: Microsoft Graph with an "app registration" in Microsoft Entra (Azure AD).
// Its secrets live in Cloudflare (never in the code or the browser):
//   MS_TENANT_ID, MS_CLIENT_ID, MS_CLIENT_SECRET  — the app registration
//   SHAREPOINT_SITE_URL                            — e.g. https://yourcompany.sharepoint.com/sites/Marketing
//
// Security: before touching SharePoint we read the brand row WITH THE PERSON'S OWN LOGIN, so the normal
// database rules decide who may see it (team: every brand; a client: only their own). Clients can only
// list and download. Paths inside a brand folder are checked so nobody can step outside it ("..").

export interface BrandEnv {
  MS_TENANT_ID?: string
  MS_CLIENT_ID?: string
  MS_CLIENT_SECRET?: string
  SHAREPOINT_SITE_URL?: string
}

/** What the browser gets for each file or sub-folder. */
export interface BrandItem {
  name: string
  folder: boolean
  size: number
  modified: string
  type: string | null
  web_url: string | null // team only: "Open in SharePoint"
}

const ROOT_FOLDER = 'Work Hub - Brand library'
const GRAPH = 'https://graph.microsoft.com/v1.0'

// Cached between requests while this Worker stays warm.
let cachedToken: { value: string; expires: number } | null = null
let cachedDrive: { site: string; driveId: string; rootId: string } | null = null

/** Turn "Logos/2026" into a safe path. Rejects "..", empty parts and odd characters. */
export function safePath(path: string): string {
  const parts = path.split('/').map((p) => p.trim()).filter(Boolean)
  for (const p of parts) {
    if (p === '.' || p === '..' || /[\\:*?"<>|#%]/.test(p)) throw new Error('That folder name isn’t allowed.')
  }
  return parts.join('/')
}

/** A file or folder name for SharePoint: no slashes or characters SharePoint refuses. */
export function safeName(name: string): string {
  const clean = name.replace(/[\\/:*?"<>|#%]+/g, '-').replace(/^[.\s]+|[.\s]+$/g, '').slice(0, 120)
  if (!clean) throw new Error('Please give it a name.')
  return clean
}

export class SharePoint {
  constructor(private env: BrandEnv) {}

  get ready() {
    const e = this.env
    return Boolean(e.MS_TENANT_ID && e.MS_CLIENT_ID && e.MS_CLIENT_SECRET && e.SHAREPOINT_SITE_URL)
  }

  /** App-only sign-in to Microsoft Graph (client credentials). */
  private async token(): Promise<string> {
    if (cachedToken && cachedToken.expires > Date.now() + 60_000) return cachedToken.value
    if (!this.ready) throw new Error('SharePoint isn’t connected yet. Add the Microsoft secrets in Cloudflare (README → Brand library).')
    const res = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(this.env.MS_TENANT_ID!)}/oauth2/v2.0/token`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: this.env.MS_CLIENT_ID!,
        client_secret: this.env.MS_CLIENT_SECRET!,
        scope: 'https://graph.microsoft.com/.default',
        grant_type: 'client_credentials',
      }),
    })
    const out = (await res.json().catch(() => ({}))) as { access_token?: string; expires_in?: number; error_description?: string }
    if (!res.ok || !out.access_token) {
      throw new Error(`Microsoft sign-in failed: ${(out.error_description ?? `status ${res.status}`).split('\n')[0]}`)
    }
    cachedToken = { value: out.access_token, expires: Date.now() + (out.expires_in ?? 3600) * 1000 }
    return cachedToken.value
  }

  private async call<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(path.startsWith('https://') ? path : `${GRAPH}${path}`, {
      ...init,
      headers: { Authorization: `Bearer ${await this.token()}`, 'Content-Type': 'application/json', ...((init.headers as Record<string, string>) ?? {}) },
    })
    if (res.status === 204) return undefined as T
    const out = (await res.json().catch(() => ({}))) as T & { error?: { code?: string; message?: string } }
    if (!res.ok) {
      if (res.status === 404) throw new Error('That file or folder isn’t in SharePoint any more.')
      if (res.status === 403) throw new Error('SharePoint refused: the Work Hub app has no permission on that site (README → Brand library).')
      throw new Error(`SharePoint: ${out.error?.message ?? `status ${res.status}`}`)
    }
    return out
  }

  /** The site's document library and our main folder in it (created the first time). */
  private async drive() {
    const siteUrl = this.env.SHAREPOINT_SITE_URL!.trim()
    if (cachedDrive?.site === siteUrl) return cachedDrive
    const u = new URL(siteUrl)
    const sitePath = u.pathname.replace(/\/$/, '')
    const site = await this.call<{ id: string }>(sitePath ? `/sites/${u.hostname}:${sitePath}` : `/sites/${u.hostname}`)
    const drive = await this.call<{ id: string }>(`/sites/${site.id}/drive`)
    const root = await this.ensureFolder(drive.id, 'root', ROOT_FOLDER)
    cachedDrive = { site: siteUrl, driveId: drive.id, rootId: root.id }
    return cachedDrive
  }

  private async ensureFolder(driveId: string, parentId: string, name: string) {
    try {
      return await this.call<{ id: string; webUrl: string }>(`/drives/${driveId}/items/${parentId}:/${encodeURIComponent(name)}`)
    } catch {
      return this.call<{ id: string; webUrl: string }>(`/drives/${driveId}/items/${parentId}/children`, {
        method: 'POST',
        body: JSON.stringify({ name, folder: {}, '@microsoft.graph.conflictBehavior': 'fail' }),
      })
    }
  }

  /** `/drives/<d>/items/<brand folder>` or, for a path inside it, `/drives/<d>/items/<brand folder>:/<path>:` */
  private async at(folderId: string, path: string) {
    const { driveId } = await this.drive()
    const p = safePath(path)
    const base = `/drives/${driveId}/items/${encodeURIComponent(folderId)}`
    return p ? `${base}:/${p.split('/').map(encodeURIComponent).join('/')}:` : base
  }

  /** A new brand: a folder of its own inside the main folder. */
  async createBrandFolder(name: string) {
    const { driveId, rootId } = await this.drive()
    return this.call<{ id: string; webUrl: string }>(`/drives/${driveId}/items/${rootId}/children`, {
      method: 'POST',
      body: JSON.stringify({ name: safeName(name), folder: {}, '@microsoft.graph.conflictBehavior': 'rename' }),
    })
  }

  async list(folderId: string, path: string, team: boolean): Promise<BrandItem[]> {
    const out = await this.call<{ value: { name: string; size?: number; lastModifiedDateTime: string; webUrl: string; folder?: unknown; file?: { mimeType?: string } }[] }>(
      `${await this.at(folderId, path)}/children?$top=500&$select=name,size,lastModifiedDateTime,webUrl,folder,file`,
    )
    return out.value
      .map((i) => ({
        name: i.name,
        folder: Boolean(i.folder),
        size: i.size ?? 0,
        modified: i.lastModifiedDateTime,
        type: i.file?.mimeType ?? null,
        web_url: team ? i.webUrl : null,
      }))
      .sort((a, b) => Number(b.folder) - Number(a.folder) || a.name.localeCompare(b.name))
  }

  /** A short-lived download link straight from SharePoint (no Microsoft login needed, expires in about an hour). */
  async downloadUrl(folderId: string, path: string) {
    if (!safePath(path)) throw new Error('Choose a file.')
    const item = await this.call<{ file?: unknown; '@microsoft.graph.downloadUrl'?: string }>(await this.at(folderId, path))
    if (!item.file || !item['@microsoft.graph.downloadUrl']) throw new Error('That’s a folder, not a file.')
    return item['@microsoft.graph.downloadUrl']
  }

  /**
   * Start an upload. SharePoint gives back a private upload address; the browser sends the file there itself
   * in pieces, so big design files never pass through Work Hub's server.
   */
  async startUpload(folderId: string, path: string, fileName: string) {
    const target = [safePath(path), safeName(fileName)].filter(Boolean).join('/')
    const out = await this.call<{ uploadUrl: string }>(`${await this.at(folderId, target)}/createUploadSession`, {
      method: 'POST',
      body: JSON.stringify({ item: { '@microsoft.graph.conflictBehavior': 'rename' } }),
    })
    return out.uploadUrl
  }

  async newFolder(folderId: string, path: string, name: string) {
    await this.call(`${await this.at(folderId, path)}/children`, {
      method: 'POST',
      body: JSON.stringify({ name: safeName(name), folder: {}, '@microsoft.graph.conflictBehavior': 'rename' }),
    })
  }

  /** Moves the file or folder to the SharePoint recycle bin (it can be restored there for 93 days). */
  async remove(folderId: string, path: string) {
    if (!safePath(path)) throw new Error('Choose a file or folder.')
    await this.call(await this.at(folderId, path), { method: 'DELETE' })
  }
}
