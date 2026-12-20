import { useEffect, useState } from 'react'
import { STUDY_ACCEPT, STUDY_MAX_FILE_MB, deleteFile, displayName, listFiles, openFile, uploadFile } from '../lib/files'
import { X } from 'lucide-react'

/** Files kept on one study topic (unit PDFs, slides, your own notes). Only you can see them. */
export default function StudyFiles({ userId, topicId }: { userId: string; topicId: string }) {
  // Path in the private `study-files` bucket: <your user id>/<topic id>/<file> (migration 022)
  const folder = `${userId}/${topicId}`
  const [files, setFiles] = useState<{ name: string; path: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function load() {
    setFiles(await listFiles('study-files', folder))
  }
  useEffect(() => { load() }, [folder])

  async function add(list: FileList | null) {
    if (!list?.length) return
    setBusy(true)
    setError(null)
    try {
      for (const f of Array.from(list)) await uploadFile('study-files', folder, f, STUDY_MAX_FILE_MB)
      await load()
    } catch (e) {
      setError((e as Error).message)
    }
    setBusy(false)
  }

  async function remove(path: string) {
    if (!confirm(`Delete ${displayName(path)}? This can't be undone.`)) return
    const err = await deleteFile('study-files', path)
    if (err) setError(err)
    load()
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[11px] tracking-widest text-muted">FILES</p>
        <label className="btn h-8 cursor-pointer border border-dashed border-line-2 px-3 text-xs font-normal text-soft">
          {busy ? 'Uploading…' : '+ Add PDF, slides or notes'}
          <input type="file" accept={STUDY_ACCEPT} multiple className="sr-only" disabled={busy} onChange={(e) => { add(e.target.files); e.target.value = '' }} />
        </label>
      </div>
      {files.length === 0 && <p className="text-xs text-muted">No files yet. PDF, Word, PowerPoint, images or text, up to {STUDY_MAX_FILE_MB} MB each.</p>}
      {files.map((f) => (
        <div key={f.path} className="flex items-center gap-2 rounded-lg border border-line bg-well px-3 py-2 text-sm text-soft">
          <button onClick={() => openFile('study-files', f.path)} className="min-w-0 flex-1 cursor-pointer truncate text-left hover:text-text">{displayName(f.path)}</button>
          <button onClick={() => openFile('study-files', f.path)} className="shrink-0 cursor-pointer text-xs text-accent-text">Open</button>
          <button onClick={() => remove(f.path)} aria-label={`Delete ${displayName(f.path)}`} className="shrink-0 cursor-pointer text-xs text-muted hover:text-danger"><X size={14} strokeWidth={1.75} aria-hidden="true" /></button>
        </div>
      ))}
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  )
}
