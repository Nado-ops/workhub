import { useCallback, useEffect, useState, type DragEvent } from 'react'
import { FileText, Upload } from 'lucide-react'
import { deleteFile, displayName, listFiles, openFile, PROJECT_ACCEPT, PROJECT_MAX_FILE_MB, uploadFile } from '../lib/files'

/** A project's documents (private `project-files` bucket, migration 036). Team only. */
export default function ProjectFiles({ projectId }: { projectId: string }) {
  const [files, setFiles] = useState<{ name: string; path: string }[]>([])
  const [busy, setBusy] = useState(false)
  const [over, setOver] = useState(false) // a file is being dragged over the box
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async () => setFiles(await listFiles('project-files', projectId)), [projectId])
  useEffect(() => { load() }, [load])

  async function add(list: FileList | null) {
    if (!list?.length || busy) return
    setBusy(true)
    setError(null)
    const problems: string[] = []
    for (const file of Array.from(list)) {
      try {
        await uploadFile('project-files', projectId, file, PROJECT_MAX_FILE_MB)
      } catch (e) {
        const why = (e as Error).message
        problems.push(/bucket not found/i.test(why)
          ? 'Files switch on once migration 036 has been run in the Supabase SQL Editor.'
          : `${file.name}: ${/mime type/i.test(why) ? 'that kind of file can’t be added here.' : why}`)
      }
    }
    if (problems.length) setError([...new Set(problems)].join(' '))
    await load()
    setBusy(false)
  }

  async function remove(path: string) {
    if (!window.confirm(`Delete ${displayName(path)}? This can't be undone.`)) return
    setError(await deleteFile('project-files', path))
    load()
  }

  const drop = (e: DragEvent) => {
    e.preventDefault()
    setOver(false)
    add(e.dataTransfer.files)
  }

  return (
    <section aria-labelledby="files-title">
      <h2 id="files-title" className="text-lg font-semibold">Files</h2>
      <label onDragOver={(e) => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={drop}
        className={`mt-3 flex min-h-24 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border border-dashed px-4 py-4 text-center text-sm focus-within:border-accent hover:border-accent/70 ${over ? 'border-accent bg-accent-soft' : 'border-line-2'}`}>
        <span className="flex items-center gap-2 font-medium"><Upload size={16} strokeWidth={1.75} aria-hidden="true" />{busy ? 'Uploading…' : 'Drop files here, or choose them'}</span>
        <span className="text-xs text-muted">PDF, Word, Excel, PowerPoint, photos or text, up to {PROJECT_MAX_FILE_MB} MB each. Only the team can see them.</span>
        <input type="file" multiple accept={PROJECT_ACCEPT} disabled={busy} className="sr-only" onChange={(e) => { add(e.target.files); e.target.value = '' }} />
      </label>
      {error && <p role="alert" className="mt-2 text-sm text-danger">{error}</p>}
      <ul className="mt-2 divide-y divide-line">
        {files.map((f) => (
          <li key={f.path} className="flex items-center gap-3 py-1.5">
            <button onClick={() => openFile('project-files', f.path)} className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2.5 text-left text-sm font-medium hover:text-accent-text">
              <FileText size={16} strokeWidth={1.75} aria-hidden="true" className="shrink-0 text-muted" /><span className="truncate">{displayName(f.path)}</span>
            </button>
            <button onClick={() => remove(f.path)} aria-label={`Delete ${displayName(f.path)}`} className="btn-ghost h-9 px-3 text-xs">Delete</button>
          </li>
        ))}
      </ul>
    </section>
  )
}
