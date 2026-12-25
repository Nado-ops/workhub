import { Navigate, useParams, useSearchParams } from 'react-router-dom'
import CoursePreview from '../components/CoursePreview'
import PrintBar from '../components/PrintBar'
import { findDesign, safeColour } from '../lib/courseDesigns'

/** A course design at full size, to show a client on a shared screen or save as a PDF. */
export default function CoursePreviewPage() {
  const { key } = useParams()
  const [params] = useSearchParams()
  const design = findDesign(key)
  if (!design) return <Navigate to="/app/course-design" replace />
  const colour = safeColour(params.get('colour'), design.colour)

  // The weekly design keeps everything on one page; the others have a front page and a page per module
  const views = design.key === 'weekly'
    ? [{ view: 'front', title: 'The course page' }] as const
    : [{ view: 'front', title: 'The course front page' }, { view: 'module', title: 'Inside a module' }] as const

  return (
    <div className="print-page report-page min-h-screen bg-ink">
      <PrintBar back="/app/course-design" />
      <main className="mx-auto max-w-5xl p-4 sm:p-8 print:max-w-none print:p-0">
        <h1 className="text-2xl font-bold">{design.name}</h1>
        <p className="mt-1 text-soft">{design.mood}</p>
        {views.map(({ view, title }) => (
          <section key={view} className="mt-6 break-inside-avoid">
            <h2 className="mb-2 font-semibold">{title}</h2>
            <div className="overflow-hidden rounded-xl border border-line-2">
              <CoursePreview design={design} colour={colour} course={params.get('course') ?? undefined} view={view} />
            </div>
          </section>
        ))}
        <p className="mt-3 text-sm text-muted">A drawing of the design with sample modules. The finished course will hold your own content, and small details may differ in Moodle.</p>
      </main>
    </div>
  )
}
