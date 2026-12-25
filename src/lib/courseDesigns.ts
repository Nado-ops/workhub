import { supabase } from './supabase'
import { friendlyError } from './projects'

/**
 * The Moodle course design library (Resources → Course design).
 *
 * Each design is a recipe the team can really build: the course format, the lesson pattern, the look, and the
 * Moodle versions it was checked against. Every design uses ONLY what ships with Moodle (Boost theme, standard
 * formats and activities), so nothing depends on a plugin that may not support the client's version.
 *
 * To add a design: add one entry to COURSE_DESIGNS, then its sections in src/components/CoursePreview.tsx.
 * Before adding a version to `checkedOn`, check every format, activity and setting name on that version.
 */

export type DesignKey = 'academic' | 'weekly' | 'occupational'

export const MOODLE_VERSIONS = ['5.1', '5.2', '5.3'] as const
export type MoodleVersion = (typeof MOODLE_VERSIONS)[number]

interface PlanItem { title: string; notes?: string }

export interface CourseDesign {
  key: DesignKey
  name: string
  bestFor: string
  mood: string
  checkedOn: MoodleVersion[]
  format: string
  layout: string
  /** The colour used until the client's own colour is picked. */
  colour: string
  /** What one module or week is called. */
  unit: 'Module' | 'Week'
  /** What every module holds, in order. Also becomes the checklist. */
  pattern: { name: string; activity: string }[]
  /** How to set it up in Moodle, in order. Also becomes the checklist. */
  setup: PlanItem[]
  /** Work for the whole course, after the modules. */
  assessment: PlanItem[]
}

const LOOK: PlanItem = {
  title: 'Apply the look to the course category',
  notes: 'Copy the look code from Course design, then paste it in Site administration > Appearance > Themes > Boost settings > Advanced settings > Raw SCSS. Needs a site administrator.',
}
const COMPLETION: PlanItem = {
  title: 'Switch on completion tracking',
  notes: 'Course > Settings > Completion tracking. Then set the completion conditions on each activity.',
}

export const COURSE_DESIGNS: CourseDesign[] = [
  {
    key: 'academic',
    name: 'Academic module',
    bestFor: 'University and higher education courses',
    mood: 'Formal and spacious. A module list on the front page, and each module opens on its own page.',
    checkedOn: ['5.2'],
    format: 'Custom sections',
    layout: 'Show one section per page',
    colour: '#1F3A68',
    unit: 'Module',
    pattern: [
      { name: 'Video lecture', activity: 'Page' },
      { name: 'Podcast version', activity: 'Page' },
      { name: 'One-page summary', activity: 'File' },
      { name: 'Reading list', activity: 'Page' },
      { name: 'Discussion', activity: 'Forum' },
      { name: 'Module quiz', activity: 'Quiz' },
    ],
    setup: [
      { title: 'Create the course with the Custom sections format', notes: 'Course > Settings > Course format: Custom sections. Course layout: Show one section per page.' },
      { title: 'Name each section after its module and add a short summary', notes: 'The summary shows on the course front page, so keep it to one or two lines.' },
      { title: 'Add the course guide and assessment dates to the top section' },
      LOOK, COMPLETION,
    ],
    assessment: [
      { title: 'Set up the assignments with a rubric', notes: 'Assignment > Advanced grading > Rubric.' },
      { title: 'Set up the final assessment' },
      { title: 'Set the weights in the gradebook' },
    ],
  },
  {
    key: 'weekly',
    name: 'Weekly rhythm',
    bestFor: 'Short courses and skills programmes',
    mood: 'Friendly and quick. Everything on one page, with this week highlighted so learners know where they are.',
    checkedOn: ['5.2'],
    format: 'Weekly sections',
    layout: 'Show all sections on one page',
    colour: '#0F6B66',
    unit: 'Week',
    pattern: [
      { name: 'Short video (about 5 minutes)', activity: 'Page' },
      { name: 'Podcast version', activity: 'Page' },
      { name: 'One-page summary', activity: 'File' },
      { name: 'Quick check', activity: 'Quiz' },
    ],
    setup: [
      { title: 'Create the course with the Weekly sections format', notes: 'Course > Settings > Course format: Weekly sections. Course layout: Show all sections on one page.' },
      { title: 'Set the course start date', notes: 'Moodle works out the week dates and highlights the current week from this date.' },
      { title: 'Add a welcome video and a questions forum to the top section' },
      LOOK, COMPLETION,
    ],
    assessment: [
      { title: 'Set up the final task or project' },
      { title: 'Add the course feedback form', notes: 'Use the Feedback activity.' },
    ],
  },
  {
    key: 'occupational',
    name: 'Occupational path',
    bestFor: 'QCTO occupational qualifications',
    mood: 'Structured and evidence-led. Every module moves through Learn, Practise and Prove, and the course ends with EISA preparation.',
    checkedOn: ['5.2'],
    format: 'Custom sections with subsections',
    layout: 'Show one section per page',
    colour: '#7B2D3A',
    unit: 'Module',
    pattern: [
      { name: 'Learn: video, podcast and summary', activity: 'Subsection' },
      { name: 'Practise: guided activity', activity: 'H5P' },
      { name: 'Practise: group task', activity: 'Assignment' },
      { name: 'Prove: knowledge test', activity: 'Quiz' },
      { name: 'Prove: evidence upload', activity: 'Assignment' },
    ],
    setup: [
      { title: 'List the modules from the QCTO curriculum document', notes: 'Use the module names and codes exactly as they appear there: knowledge, practical and work experience.' },
      { title: 'Create the course with the Custom sections format', notes: 'Course > Settings > Course format: Custom sections. Course layout: Show one section per page.' },
      { title: 'Add three subsections to every module: Learn, Practise, Prove', notes: 'Add an activity or resource > Subsection. In Moodle 5.2 a subsection has no description of its own: put any text in a Text and media area at the top.' },
      LOOK, COMPLETION,
      { title: 'Lock Prove until Learn and Practise are done', notes: 'On each activity: Restrict access > Activity completion.' },
    ],
    assessment: [
      { title: 'Match every assessment to its assessment criteria', notes: 'Check against the curriculum and assessment documents for this qualification.' },
      { title: 'Set up the workplace logbook upload' },
      { title: 'Build the EISA preparation section', notes: 'A timed practice quiz, past-style tasks, and a readiness checklist the facilitator signs off.' },
      { title: 'Confirm how learners are registered for the EISA, and add the steps to the course' },
    ],
  },
]

const LAUNCH: PlanItem[] = [
  { title: 'Build one full module on a test course first', notes: 'Check it against the design preview before building the rest.' },
  { title: 'Go through the course as a learner', notes: 'Course > profile menu > Switch role to > Student.' },
  { title: 'Check the course on a phone' },
  { title: 'Get the client’s sign-off' },
  { title: 'Open the course and enrol the learners' },
]

export const findDesign = (key: string | undefined) => COURSE_DESIGNS.find((d) => d.key === key)

// ---------- Colours ----------

/** Only a plain six-figure colour code is allowed, because it ends up inside the look code. */
export const safeColour = (value: string | null | undefined, fallback: string) =>
  value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback

/** Black or white text, whichever is easier to read on this colour (WCAG brightness formula). */
export function inkOn(hex: string) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#111111' : '#FFFFFF'
}

// ---------- The look code (SCSS for Moodle's Boost theme) ----------

/**
 * Moodle's theme settings are for the whole site. Every page also carries its category's number
 * ("category-12"), so wrapping the code in that number keeps one client's look off the others' courses.
 * "delegated-section" is a subsection (Learn, Practise, Prove): those don't get the module's border.
 */
export function lookCode(design: CourseDesign, colour: string, category: string) {
  const c = safeColour(colour, design.colour)
  const ink = inkOn(c)
  const cards: Record<DesignKey, string> = {
    academic: `  .course-section:not(.delegated-section) > .section-item {
    border: 1px solid #d9dee7;
    border-left: 5px solid ${c};
    border-radius: 6px;
  }`,
    weekly: `  .course-section:not(.delegated-section) > .section-item {
    border: 1px solid #d9dee7;
    border-radius: 18px;
  }
  .course-section.current:not(.delegated-section) > .section-item {
    border: 2px solid ${c};
  }`,
    occupational: `  .course-section:not(.delegated-section) > .section-item {
    border: 1px solid #d9dee7;
    border-top: 5px solid ${c};
    border-radius: 4px;
  }`,
  }
  return `/* ${design.name}: category ${category} */
body.category-${category} {
  &.path-course-view #page-header {
    padding: 1.75rem;
    border-radius: ${design.key === 'weekly' ? '18px' : '6px'};
    background: ${c};
    color: ${ink};
    h1, h2, a { color: ${ink}; }
  }
${cards[design.key]}
  .courseindex .courseindex-item.pageitem {
    background-color: ${c};
    color: ${ink};
    a { color: ${ink}; }
  }
  .btn-primary {
    background-color: ${c};
    border-color: ${c};
    color: ${ink};
  }
}
`
}

// ---------- Start a project from a design ----------

/** The whole checklist for a course: set up, one group per module, assessment, launch. */
export function buildChecklist(design: CourseDesign, modules: number) {
  const group = (area: string, items: PlanItem[]) => items.map((i) => ({ area, title: i.title, notes: i.notes ?? null }))
  const units = Array.from({ length: modules }, (_, n) => {
    const area = `${design.unit} ${n + 1}`
    // The unit is in the title too, so an item still makes sense in "Next up" and in reports
    return group(area, design.pattern.map((p) => ({ title: `${area}: ${p.name}`, notes: `Moodle: ${p.activity}` })))
  })
  return [
    ...group('Set up in Moodle', design.setup),
    ...units.flat(),
    ...group('Assessment', design.assessment),
    ...group('Test and launch', LAUNCH),
  ].map((item, i) => ({ ...item, position: i + 1 }))
}

export interface NewCourse { design: CourseDesign; name: string; clientId: string; campusId: string; modules: number; colour: string; version: MoodleVersion }

/** The address of the full-size preview. */
export function previewPath(design: CourseDesign, colour: string, course = '') {
  const q = new URLSearchParams({ colour })
  if (course.trim()) q.set('course', course.trim())
  return `/app/course-preview/${design.key}?${q}`
}

/**
 * Creates the project, then its checklist, preview link and a note of the decision.
 * If a later part fails, the project's id still comes back, so the screen can link to what was made.
 */
export async function startCourseProject(c: NewCourse): Promise<{ id: string | null; error: string | null }> {
  const project = await supabase.from('projects').insert({
    client_id: c.clientId || null,
    ...(c.campusId ? { campus_id: c.campusId } : {}),
    name: c.name.trim(),
    type: 'Course design',
    phase: 'plan',
  }).select('id').single()
  if (project.error) return { id: null, error: project.error.message }

  const project_id = project.data.id as string
  const [items, link, note] = await Promise.all([
    supabase.from('project_items').insert(buildChecklist(c.design, c.modules).map((i) => ({ ...i, project_id }))),
    supabase.from('project_resources').insert({
      project_id, kind: 'Design', label: 'Course design preview',
      url: (window.location.origin + previewPath(c.design, c.colour, c.name)).slice(0, 500),
    }),
    supabase.from('project_updates').insert({
      project_id, kind: 'decision',
      body: `Course design: ${c.design.name}. Moodle ${c.version}, ${c.design.format}, ${c.modules} ${c.design.unit.toLowerCase()}s, colour ${c.colour}.`,
    }),
  ])
  const error = items.error ?? link.error ?? note.error
  return { id: project_id, error: error ? friendlyError(error) : null }
}
