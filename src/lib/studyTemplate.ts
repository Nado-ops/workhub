// A ready-made outline for Nadeem's IQ Academy Certificate in Business Management.
// The Study library offers to load it when you have no courses yet.
// Each unit is a list of topics; `opens` is the date a unit unlocks, if it opens later.

export interface TemplateUnit { name: string; opens?: string; topics: string[] }
export interface TemplateCourse { name: string; due?: string; units: TemplateUnit[] }

export const IQ_PROGRAMME = 'Certificate in Business Management (IQ Academy)'

export const IQ_CERTIFICATE: TemplateCourse[] = [
  {
    name: 'Academic Literacy',
    due: '2027-01-28',
    units: [
      { name: 'Unit 1: Preparing for higher education', topics: ['Preparing for higher education', 'Formative assessment 1'] },
      { name: 'Unit 2: Study practices', topics: ['Study practices', 'Plan and monitor', 'Formative assessment 2'] },
      { name: 'Unit 3: Learning to learn online', topics: ['Learning to learn online', 'Formative assessment 3'] },
      { name: 'Unit 4: Critical thinking', topics: ['Critical thinking', 'Formative assessment 4'] },
      { name: 'Unit 5: Academic reading', topics: ['Academic reading', 'Formative assessment 5'] },
      { name: 'Unit 6: Academic writing', topics: ['Academic writing', 'Formative assessment 6'] },
      { name: 'Unit 7: Academic integrity', topics: ['Academic integrity', 'Plagiarism', 'Paraphrasing', 'In-text citations (Harvard)', 'Reference list', 'Open educational resources'] },
      { name: 'Summative assessment', opens: '2027-01-01', topics: ['Summative assessment'] },
    ],
  },
  {
    name: 'Human Resource Management',
    due: '2027-01-28',
    units: [
      { name: 'Unit 1: The HR environment', topics: ['HRM as a system of an organisation', 'Foundation of HRM', 'Legislative framework: labour legislation', 'Formative assessment'] },
      { name: 'Unit 2: Staffing the organisation', topics: ['HR planning', 'Job design and job analysis', 'Recruitment and selection', 'Employee onboarding'] },
      { name: 'Unit 3: Maintaining employees', topics: ['Compensation and payroll', 'Performance management and appraisal', 'Motivation', 'Training and development', 'Assessment'] },
      { name: 'Unit 4: Termination', opens: '2026-12-29', topics: ['Termination'] },
      { name: 'Summative assessment', topics: ['Summative assessment'] },
    ],
  },
  {
    name: 'Business Management',
    due: '2027-01-28',
    units: [
      { name: 'Unit 1: The business world', topics: ['The business world', 'Forms of ownership', 'Formative assessment'] },
      { name: 'Unit 2: Management in organisations', topics: ['Management in organisations', 'Formative assessment'] },
      { name: 'Unit 3: Planning', topics: ['Planning'] },
      { name: 'Unit 4: Organising', topics: ['Organising'] },
      { name: 'Unit 5: Leading', topics: ['Leading'] },
      { name: 'Unit 6: Motivation', topics: ['Motivation'] },
      { name: 'Unit 7: Control', topics: ['Control'] },
      { name: 'Unit 8: Management of key organisational resources', topics: ['Key organisational resources'] },
      { name: 'Unit 9: Operations and purchasing', topics: ['Management of operations', 'Purchasing function'] },
      { name: 'Unit 10: Communication and marketing management', opens: '2026-12-29', topics: ['Communication', 'Marketing management'] },
      { name: 'Unit 11: Entrepreneurship and corporate entrepreneurship', opens: '2026-12-29', topics: ['Entrepreneurship', 'Corporate entrepreneurship'] },
      { name: 'Summative assessment', topics: ['Summative assessment'] },
    ],
  },
  // These open once the three courses above are finished. Add units when they unlock.
  { name: 'Principles of Leadership', units: [] },
  { name: 'Marketing Management', units: [] },
  { name: 'Finance for Managers', units: [] },
  { name: 'Project Management', units: [] },
]

// What is already finished (from the 30 Nov 2026 check-in), so the library starts accurate.
export const IQ_DONE_UNITS = new Set([
  'Academic Literacy|Unit 1: Preparing for higher education',
  'Academic Literacy|Unit 2: Study practices',
  'Academic Literacy|Unit 3: Learning to learn online',
  'Academic Literacy|Unit 4: Critical thinking',
  'Academic Literacy|Unit 5: Academic reading',
  'Academic Literacy|Unit 6: Academic writing',
  'Business Management|Unit 1: The business world',
])
export const IQ_DONE_TOPICS = new Set([
  'Human Resource Management|HRM as a system of an organisation',
  'Human Resource Management|Foundation of HRM',
])
