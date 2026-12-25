/**
 * The Moodle playbook (Resources → Course design → Playbook): what the team can use in a course and how to set it up.
 * Setting names were checked against the Moodle 5.2 source code on 25 December 2026. Names differ a little between
 * versions, so check them again when the site is upgraded.
 *
 * To add a page: add one entry below. `sketch` picks the small drawing (src/components/PlaybookSketch.tsx).
 */

export type SketchKind = 'video' | 'audio' | 'document' | 'wiki' | 'groups' | 'thread' | 'question' | 'match' | 'drag' | 'upload' | 'rubric' | 'live' | 'interactive' | 'form' | 'ticks'
export const PLAYBOOK_GROUPS = ['Teach', 'Practise', 'Talk and work together', 'Assess', 'Track'] as const

export interface PlaybookEntry {
  key: string
  name: string
  group: (typeof PLAYBOOK_GROUPS)[number]
  /** The Moodle activity or feature to pick. */
  uses: string
  what: string
  useWhen: string
  steps: string[]
  tip: string
  sketch: SketchKind
}

export const PLAYBOOK: PlaybookEntry[] = [
  {
    key: 'video', name: 'Video lesson', group: 'Teach', uses: 'Page', sketch: 'video',
    what: 'A short video on its own page, with a line or two of text around it.',
    useWhen: 'You are introducing a topic or showing how something is done.',
    steps: [
      'Turn Edit mode on, then choose Add an activity or resource > Page.',
      'Name it after the topic, not “Video 1”.',
      'In Page content, use the editor’s media button to paste the video link or upload the file.',
      'Under the video, write what learners should look out for.',
      'In Completion conditions, choose Add requirements and tick that the student must view the activity.',
    ],
    tip: 'Keep it to about five minutes. Host long videos on YouTube or Vimeo so they don’t fill up the Moodle server, and add captions.',
  },
  {
    key: 'podcast', name: 'Podcast', group: 'Teach', uses: 'Page with audio', sketch: 'audio',
    what: 'The same lesson as audio, for people who learn on the go.',
    useWhen: 'The topic can be followed without looking at a screen.',
    steps: [
      'Turn Edit mode on, then add a Page.',
      'In Page content, use the media button to upload an MP3. For something short, use Record audio in the editor.',
      'Add the length and a two-line description.',
      'Paste the transcript underneath.',
      'Set the completion condition to viewing the page.',
    ],
    tip: 'The transcript helps deaf learners and anyone short of data, and it makes the lesson searchable.',
  },
  {
    key: 'summary', name: 'One-page summary', group: 'Teach', uses: 'File', sketch: 'document',
    what: 'A one-page PDF of the key points that learners can download and keep.',
    useWhen: 'At the end of every lesson.',
    steps: [
      'Save the summary as a PDF.',
      'Turn Edit mode on and drag the PDF into the section, or add a File.',
      'Name it “Summary: topic name”.',
      'Under Appearance, set Display to Force download if learners should always save it.',
    ],
    tip: 'Use the same template every time so summaries look like a set.',
  },
  {
    key: 'live', name: 'Live class', group: 'Teach', uses: 'BigBlueButton', sketch: 'live',
    what: 'A live online class inside Moodle, with a whiteboard, chat and recording.',
    useWhen: 'Learners need to ask questions as you teach.',
    steps: [
      'Ask the site administrator to check that BigBlueButton is switched on and connected to a server.',
      'Add an activity > BigBlueButton.',
      'Choose room with recordings.',
      'Set when the class opens and closes.',
      'Do a test call with a colleague before the first class.',
    ],
    tip: 'Post the recording as a Page afterwards for anyone who missed it.',
  },
  {
    key: 'h5p', name: 'Interactive content', group: 'Practise', uses: 'H5P', sketch: 'interactive',
    what: 'Flashcards, clickable videos, hotspots and short games.',
    useWhen: 'You want learners to try something straight after watching or reading.',
    steps: [
      'Open the course’s Content bank and add a new H5P item, for example Interactive video.',
      'Build it and save.',
      'Back on the course page, add an H5P activity.',
      'Choose the item from the Content bank.',
      'Set whether it counts for marks, and the number of attempts.',
    ],
    tip: 'Interactive video is a good first one: it pauses your video to ask a question.',
  },
  {
    key: 'matching', name: 'Matching question', group: 'Practise', uses: 'Quiz, Matching question', sketch: 'match',
    what: 'Terms on one side and meanings on the other. Learners pair the ones that belong together.',
    useWhen: 'You are checking terms, tools, steps or people and their roles.',
    steps: [
      'Open the Quiz, then Questions > Add > a new question > Matching.',
      'Write the instruction, for example “Match each term to its meaning”.',
      'Fill in at least two questions and three answers.',
      'Leave Shuffle ticked.',
      'Save, then preview the question.',
    ],
    tip: 'Add one or two extra answers with no match, so the last pair can’t be guessed.',
  },
  {
    key: 'drag', name: 'Drag and drop', group: 'Practise', uses: 'Quiz, Drag and drop questions', sketch: 'drag',
    what: 'Learners drag words into a sentence, or labels onto a picture.',
    useWhen: 'The answer is visual: a diagram, a form, a layout.',
    steps: [
      'Open the Quiz, then Questions > Add > a new question.',
      'Choose Drag and drop into text for sentences, or Drag and drop onto image for pictures.',
      'For a picture, upload the background and add the labels.',
      'Set where each label belongs.',
      'Preview it on a phone as well as a computer.',
    ],
    tip: 'For putting steps in the right order, use the Ordering question type instead.',
  },
  {
    key: 'wiki', name: 'Wiki', group: 'Talk and work together', uses: 'Wiki', sketch: 'wiki',
    what: 'Pages that learners write and edit together, with the history of every change.',
    useWhen: 'A group is building one shared document, such as a study guide.',
    steps: [
      'Add an activity > Wiki.',
      'Set Wiki mode to Collaborative wiki. Choose Individual wiki if each learner writes their own. This can’t be changed later.',
      'Give the First page name.',
      'For one wiki per group, set Group mode to Separate groups.',
      'Open the wiki and create the first page with the headings already in place.',
    ],
    tip: 'Use the History tab to see who wrote what before you give marks.',
  },
  {
    key: 'groups', name: 'Group work', group: 'Talk and work together', uses: 'Groups and Assignment', sketch: 'groups',
    what: 'Learners work in teams and hand in one piece of work for everyone.',
    useWhen: 'The outcome is about teamwork, or the project is too big for one person.',
    steps: [
      'In the course, open Participants > Groups and create the groups, or use Auto-create groups.',
      'Add an Assignment.',
      'Under Group submission settings, set Students submit in groups to Yes.',
      'Set Require group to make submission to Yes, so nobody hands in alone by mistake.',
      'When marking, choose whether the mark applies to the whole group.',
    ],
    tip: 'Give each group its own forum by setting Group mode to Separate groups.',
  },
  {
    key: 'qanda', name: 'Questions and answers', group: 'Talk and work together', uses: 'Forum, Q and A type', sketch: 'thread',
    what: 'You ask a question. Learners must answer before they can see what others said.',
    useWhen: 'You want everyone’s own thinking first.',
    steps: [
      'Add an activity > Forum.',
      'Set Forum type to Q and A forum.',
      'Save, open the forum and post your question as a discussion.',
      'Set a due date, and the completion condition to posting a reply.',
    ],
    tip: 'For learners asking you questions, use a Standard forum for general use instead.',
  },
  {
    key: 'discussion', name: 'Discussion', group: 'Talk and work together', uses: 'Forum', sketch: 'thread',
    what: 'An open conversation where anyone can start a topic or reply.',
    useWhen: 'Learners should share experience, or need somewhere to ask for help.',
    steps: [
      'Add an activity > Forum.',
      'Keep Forum type on Standard forum for general use.',
      'Choose whether learners get an email for each post.',
      'Start the first topic yourself.',
    ],
    tip: 'Reply within a day or two in the first week. It sets the tone.',
  },
  {
    key: 'quiz', name: 'Quiz or test', group: 'Assess', uses: 'Quiz', sketch: 'question',
    what: 'Questions that Moodle marks by itself, with feedback for each answer.',
    useWhen: 'You are checking knowledge: a quick check after a lesson, or a formal test.',
    steps: [
      'Add an activity > Quiz.',
      'Set the open and close dates, and a Time limit for a formal test.',
      'Set Attempts allowed: unlimited for practice, one for a formal test.',
      'Set Grade to pass, then save.',
      'Open Questions and add new ones, or pick from the Question bank.',
      'Preview the quiz as a learner would see it.',
    ],
    tip: 'Pull random questions from the Question bank so two learners don’t get the same test.',
  },
  {
    key: 'assignment', name: 'Assignment', group: 'Assess', uses: 'Assignment', sketch: 'upload',
    what: 'Learners upload a file or type their answer, and you mark it with comments.',
    useWhen: 'You need evidence: an essay, a project, photos of practical work, a logbook.',
    steps: [
      'Add an activity > Assignment and write clear instructions.',
      'Set the due date, and a cut-off date after which nothing is accepted.',
      'Under Submission types, choose File submissions, Online text, or both.',
      'Limit the file types and size.',
      'Set Grade to pass.',
    ],
    tip: 'Moodle 5.2 can have more than one marker per assignment. That helps where work is moderated.',
  },
  {
    key: 'rubric', name: 'Rubric marking', group: 'Assess', uses: 'Assignment, Advanced grading', sketch: 'rubric',
    what: 'A marking grid with criteria and levels, so everyone marks the same way.',
    useWhen: 'More than one person marks, or the work will be moderated.',
    steps: [
      'Open the Assignment’s settings. Under Grade, set Grading method to Rubric and save.',
      'Open Advanced grading and define a new rubric from scratch.',
      'Add one row per criterion and the levels with their points.',
      'Save it and make it ready.',
      'Mark one sample to test it.',
    ],
    tip: 'Marking guide is the lighter choice: criteria with a maximum mark and comments, but no levels.',
  },
  {
    key: 'workshop', name: 'Peer assessment', group: 'Assess', uses: 'Workshop', sketch: 'rubric',
    what: 'Learners hand in work, then mark each other’s using your criteria.',
    useWhen: 'Judging others’ work is part of what they must learn.',
    steps: [
      'Add an activity > Workshop and choose the Grading strategy.',
      'Setup phase: write the instructions and the assessment form.',
      'Submission phase: learners hand in their work. Then you allocate who marks whom.',
      'Assessment phase: learners mark each other.',
      'Grading evaluation phase: Moodle works out the marks and you check them. Then close it.',
    ],
    tip: 'You move it from phase to phase yourself. Put the dates in your calendar or it will stand still.',
  },
  {
    key: 'feedback', name: 'Course feedback', group: 'Track', uses: 'Feedback', sketch: 'form',
    what: 'Your own survey, anonymous if you like.',
    useWhen: 'At the end of a course, or halfway while you can still change something.',
    steps: [
      'Add an activity > Feedback.',
      'Choose whether names are recorded.',
      'Add your questions, and keep it under ten.',
      'After it closes, open the analysis and export it.',
    ],
    tip: 'For one quick question with options, use Choice.',
  },
  {
    key: 'completion', name: 'Progress and completion', group: 'Track', uses: 'Completion tracking', sketch: 'ticks',
    what: 'Ticks that show what each learner has done. You can lock the next step until the last one is finished.',
    useWhen: 'Always. It shows you who is falling behind.',
    steps: [
      'In the course settings, set Enable completion tracking to Yes.',
      'On each activity, open Completion conditions and choose Add requirements.',
      'To lock something, open its Restrict access and add an Activity completion restriction.',
      'Follow progress in Reports > Activity completion.',
    ],
    tip: 'Decide the rules before learners start. Changing them later can reset ticks.',
  },
]

/** Plugins people ask for. `ok` only when its own Moodle page lists our version. */
export const PLUGINS: { name: string; what: string; ok: boolean; finding: string; instead: string; url: string }[] = [
  {
    name: 'Tiles format', what: 'Shows the course sections as picture tiles.', ok: false,
    finding: 'The newest release we found (January 2026) lists Moodle 5.1 only.',
    instead: 'Custom sections, one section per page. This is what the Academic module design uses.',
    url: 'https://moodle.org/plugins/format_tiles',
  },
  {
    name: 'Moove theme', what: 'A different look for the whole site.', ok: false,
    finding: 'We found releases for 4.5, 5.0 and 5.1. We couldn’t confirm one for 5.2.',
    instead: 'Boost with the look code from the design library.',
    url: 'https://moodle.org/plugins/theme_moove',
  },
]
