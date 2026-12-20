/**
 * The design style library (Tools → Design styles).
 *
 * Each style is a "recipe" we can reuse when designing an app or website:
 * the colours, fonts, shapes, how it moves, and a ready-to-paste brief for Claude or ChatGPT.
 *
 * To add a style: add one entry below, then add its live preview in
 * src/pages/admin/tools/DesignStyles.tsx (the `PREVIEWS` list) and its animations in src/index.css (".ds-").
 *
 * Note: the hex colours here are the STYLE's own colours (for its preview and brief),
 * not Work Hub's colours, so they are allowed here even though pages use tokens.
 */

export interface DesignStyle {
  key: string
  name: string
  /** Other names people use for it, handy when searching or asking an AI. */
  aka: string
  tone: 'dark' | 'light'
  /** One line: how it feels. */
  mood: string
  bestFor: string
  palette: { name: string; hex: string }[]
  fonts: string
  shapes: string
  motion: string
  /** Paste this into Claude/ChatGPT to get a design in this style. */
  brief: string
  /** This is the look Work Hub uses now. */
  current?: boolean
}

export const DESIGN_STYLES: DesignStyle[] = [
  {
    key: 'keystone',
    name: 'Keystone glass',
    aka: 'Dark glassmorphism, plum dashboard, "Admin Dashboard V40"',
    tone: 'dark',
    mood: 'Rich, calm and premium: frosted glass floating on a glowing magenta night sky.',
    bestFor: 'Dashboards, admin panels, CRMs and internal tools you look at all day.',
    current: true,
    palette: [
      { name: 'Night plum', hex: '#160812' },
      { name: 'Panel top', hex: '#6B2B5C' },
      { name: 'Glow', hex: '#B03E8C' },
      { name: 'Dusty rose accent', hex: '#D59AB8' },
      { name: 'Rail white', hex: '#F8EEF4' },
      { name: 'Amber badge', hex: '#F4AA4C' },
      { name: 'Peach eyebrow', hex: '#F0B8A6' },
    ],
    fonts: 'Plus Jakarta Sans for text and buttons; Instrument Serif (regular) for page titles and big headline numbers.',
    shapes: 'Everything is rounded: pill buttons and menu items, 20px cards, 30px side panel. Thin 1px light edges, soft deep shadows.',
    motion: 'White notch slides to the active menu item; menu groups fold open; pages fade up out of a slight blur; cards arrive one by one; charts and dials draw in; tiny stars twinkle.',
    brief: `Design this in the "Keystone glass" style (dark glassmorphism dashboard):
- Background: deep plum #160812 with a large magenta glow (rgba(176,62,140,.55)) across the top, a softer glow top-left, and tiny white stars that slowly twinkle.
- Cards: frosted glass — rgba(24,8,20,.62) with 16px backdrop blur, 1px rgba(255,255,255,.07) border, a faint white shine at the top, deep soft shadow, 20px radius.
- Side menu: floating rounded panel (30px radius) with a glossy plum gradient (#6B2B5C at the top to #1E0A1B at the bottom) and a white rail (#F8EEF4) down its right edge holding square quick-action buttons (the first one glossy magenta).
- Menu items are separate glass pills (white 11% → 3.5% gradient, inner top highlight) with an icon, label and amber (#F4AA4C) count bubbles. The active item becomes a white pill that joins the rail, with curved "scoops" above and below; it SLIDES to the new item when you navigate.
- Menu groups fold open smoothly; sub-items hang off a thin vertical line with dots, the current one has a glowing pink dot.
- Bottom of the menu: a pill with a gold progress ring and a gold pill button.
- Top bar: breadcrumb, a wide glass search pill with ⌘K, a date/time pill with a green dot, round icon buttons, a pink gradient button and initials avatar.
- Page header: small peach (#F0B8A6) capital date line, a big Instrument Serif title, muted subtitle; on the right a dark glass pill button and a dusty-rose gradient pill button (#E8C0D3 → #D59AB8, dark text, no glow).
- Keep the rose muted, never bright bubblegum pink. Icons: thin Lucide line icons, never emojis.
- Big numbers in Instrument Serif; small trend pills (green good / pink-red bad).
- Charts: smooth dusty-rose line with a pink-to-transparent glow fill; a half-circle gauge with tick marks and a needle; bar charts in quiet plum with the latest bar bright pink.
- Text font Plus Jakarta Sans. No glowing focus rings; borders turn pink on focus.
- Motion: pages fade up from a slight blur, cards stagger in, charts draw in. Respect reduced motion.`,
  },
  {
    key: 'apple',
    name: 'Apple clean',
    aka: 'Minimal light, iOS / macOS style, "Work Hub classic"',
    tone: 'light',
    mood: 'Quiet, tidy and trustworthy. Lots of white space, nothing shouting.',
    bestFor: 'Client portals, forms, settings and anything people must read quickly.',
    palette: [
      { name: 'Page grey', hex: '#F5F5F7' },
      { name: 'Card white', hex: '#FFFFFF' },
      { name: 'Ink', hex: '#1D1D1F' },
      { name: 'Muted', hex: '#6E6E73' },
      { name: 'Apple blue', hex: '#0071E3' },
      { name: 'Line', hex: '#E5E5EA' },
    ],
    fonts: 'SF Pro (system font) on Apple, Segoe UI on Windows, Inter as the fallback.',
    shapes: '16px cards, 12px buttons, hairline borders, almost no shadow. Grey sidebar flush to the left.',
    motion: 'Very little: gentle fades and smooth scrolling only.',
    brief: `Design this in an "Apple clean" style:
- Page background soft grey #F5F5F7, white cards (#FFFFFF) with a 1px #E5E5EA border, 16px radius and almost no shadow.
- One blue accent (#0071E3) for buttons, links and selected states; text #1D1D1F, secondary #6E6E73.
- System font (-apple-system, SF Pro, Segoe UI, Inter). Medium weights, generous spacing, short labels.
- Grey sidebar flush left, the active item a white rounded rectangle; or a frosted sticky header for simple sites.
- Calm motion only: short fades. No gradients, no glow.`,
  },
  {
    key: 'aurora',
    name: 'Aurora',
    aka: 'Mesh gradient, northern lights, Stripe-style hero',
    tone: 'dark',
    mood: 'Dreamy and modern: slow-moving blurred colour clouds behind crisp white text.',
    bestFor: 'Landing pages, product launches, login screens and hero sections.',
    palette: [
      { name: 'Deep navy', hex: '#0B1026' },
      { name: 'Violet', hex: '#7C5CFF' },
      { name: 'Teal', hex: '#22D3EE' },
      { name: 'Rose', hex: '#FB7185' },
      { name: 'White', hex: '#FFFFFF' },
    ],
    fonts: 'Inter or Satoshi, tight letter spacing on big headings.',
    shapes: 'Large rounded cards with light glass, pill buttons, big headline.',
    motion: 'Three or four huge blurred colour blobs drift slowly behind everything (20–30 s loops).',
    brief: `Design this in an "Aurora" style:
- Dark navy background (#0B1026) with 3–4 huge, heavily blurred colour blobs (violet #7C5CFF, teal #22D3EE, rose #FB7185) that drift slowly on 20–30 second loops.
- Content on light frosted glass panels (white 8%, 20px blur, white 15% border).
- Big bold headline with tight letter spacing (Inter/Satoshi), short subtitle, a white pill primary button and an outline pill secondary button.
- Keep text crisp white; let the colour live only in the background. Respect reduced motion.`,
  },
  {
    key: 'neumorphism',
    name: 'Soft UI',
    aka: 'Neumorphism, soft extruded buttons',
    tone: 'light',
    mood: 'Soft, tactile and gentle, like buttons pressed out of the same clay.',
    bestFor: 'Small control panels, music or smart-home apps, calculators.',
    palette: [
      { name: 'Base grey', hex: '#E6E9EF' },
      { name: 'Light shadow', hex: '#FFFFFF' },
      { name: 'Dark shadow', hex: '#B8BEC9' },
      { name: 'Text', hex: '#4A5468' },
      { name: 'Accent', hex: '#6C7BFF' },
    ],
    fonts: 'Nunito or Poppins, rounded and friendly.',
    shapes: 'Same colour for page and controls; depth comes from two shadows (light top-left, dark bottom-right). Pressed state = inset shadows.',
    motion: 'Buttons sink in when pressed (shadow flips to inset).',
    brief: `Design this in a "Soft UI" (neumorphism) style:
- Page and controls share one colour (#E6E9EF). Raised elements use two shadows: -6px -6px 14px #FFFFFF and 6px 6px 14px #B8BEC9. Pressed/active elements use the same shadows inset.
- Rounded corners (16–24px), round icon buttons, a single accent (#6C7BFF) used sparingly.
- Rounded font (Nunito/Poppins), text #4A5468.
- Make sure text contrast still passes; add a clear focus style.`,
  },
  {
    key: 'brutal',
    name: 'Neo-brutalism',
    aka: 'Neubrutalism, bold flat, Gumroad style',
    tone: 'light',
    mood: 'Loud, playful and confident. Thick black outlines and hard shadows.',
    bestFor: 'Creative brands, campaigns, student or youth sites, portfolios.',
    palette: [
      { name: 'Cream', hex: '#FFF7E6' },
      { name: 'Black', hex: '#111111' },
      { name: 'Yellow', hex: '#FFD23F' },
      { name: 'Pink', hex: '#FF6FB5' },
      { name: 'Blue', hex: '#4D96FF' },
    ],
    fonts: 'Space Grotesk or Archivo Black for headings; plain sans for text.',
    shapes: '3px black borders on everything, hard offset shadows (6px 6px 0 #111), small radius, flat bright fills.',
    motion: 'Buttons jump on hover and squash flat on click (shadow disappears).',
    brief: `Design this in a "Neo-brutalism" style:
- Cream background (#FFF7E6). Every card and button has a 3px solid #111 border and a hard offset shadow (6px 6px 0 #111), 8px radius.
- Flat bright fills: yellow #FFD23F, pink #FF6FB5, blue #4D96FF. No gradients, no blur.
- Chunky headings (Space Grotesk / Archivo Black), simple sans for body.
- Hover: element moves up-left 2px; click: moves down-right so the shadow disappears.`,
  },
  {
    key: 'bento',
    name: 'Bento grid',
    aka: 'Bento box layout, Apple keynote tiles',
    tone: 'light',
    mood: 'Organised and modern: a neat box of differently-sized tiles, each telling one thing.',
    bestFor: 'Feature pages, portfolios, "about us", product overviews.',
    palette: [
      { name: 'Off-white', hex: '#F4F4F0' },
      { name: 'Charcoal', hex: '#1F1F1F' },
      { name: 'Sage', hex: '#C9D6B8' },
      { name: 'Sand', hex: '#EAD7B7' },
      { name: 'Coral', hex: '#F28B66' },
    ],
    fonts: 'Inter Tight or Geist, large numbers and short headings.',
    shapes: 'A grid of rounded tiles (24px) in different sizes and soft colours; one dark hero tile.',
    motion: 'Tiles pop in one after another; slight lift on hover.',
    brief: `Design this as a "Bento grid":
- Off-white page (#F4F4F0). Content sits in a grid of rounded tiles (24px radius, 12–16px gaps) of different sizes (1×1, 2×1, 1×2, 2×2).
- Each tile shows ONE idea: a big number, a short heading, an icon or a small image.
- Soft fills (sage #C9D6B8, sand #EAD7B7, coral #F28B66) with one dark charcoal (#1F1F1F) hero tile.
- Font Inter Tight / Geist. Tiles stagger in on load and lift slightly on hover.`,
  },
  {
    key: 'clay',
    name: 'Claymorphism',
    aka: 'Clay UI, puffy 3D, toy-like',
    tone: 'light',
    mood: 'Friendly and fun, like soft plasticine shapes.',
    bestFor: 'Kids and learning apps, onboarding screens, playful brands.',
    palette: [
      { name: 'Lilac bg', hex: '#EDE7FF' },
      { name: 'Peach', hex: '#FFB4A2' },
      { name: 'Mint', hex: '#A0E7C8' },
      { name: 'Sky', hex: '#9ED2FF' },
      { name: 'Ink', hex: '#3B2F63' },
    ],
    fonts: 'Baloo 2 or Fredoka, round and chunky.',
    shapes: 'Very round (28–40px) pastel shapes with an inner light highlight, inner dark edge and a soft outer shadow.',
    motion: 'Bouncy springs: things squish on tap and bounce in.',
    brief: `Design this in a "Claymorphism" style:
- Light lilac background (#EDE7FF). Cards and buttons are puffy pastel shapes (peach #FFB4A2, mint #A0E7C8, sky #9ED2FF) with 28–40px radius.
- Each shape has an inner white highlight at the top-left, an inner darker edge at the bottom-right and a soft outer drop shadow, so it looks like clay.
- Round chunky font (Baloo 2 / Fredoka), dark violet text (#3B2F63).
- Springy, bouncy motion: squish on tap, bounce in on load.`,
  },
  {
    key: 'luxury',
    name: 'Dark luxury',
    aka: 'Black and gold, editorial, high-end',
    tone: 'dark',
    mood: 'Elegant and exclusive, like a hotel or jewellery brand.',
    bestFor: 'Premium services, restaurants, real estate, events and invitations.',
    palette: [
      { name: 'Black', hex: '#0C0C0C' },
      { name: 'Charcoal', hex: '#1A1A1A' },
      { name: 'Gold', hex: '#C9A45C' },
      { name: 'Champagne', hex: '#EDE3CF' },
      { name: 'Grey', hex: '#8A8A8A' },
    ],
    fonts: 'Cormorant Garamond or Playfair Display for headings; Montserrat (thin, wide letter spacing) for small caps.',
    shapes: 'Square-ish corners, thin gold lines and frames, lots of black space.',
    motion: 'Slow and graceful: gold lines draw across, text fades up gently.',
    brief: `Design this in a "Dark luxury" style:
- Near-black background (#0C0C0C), charcoal panels (#1A1A1A), thin 1px gold (#C9A45C) lines and frames.
- Headings in an elegant serif (Cormorant Garamond / Playfair Display), champagne colour (#EDE3CF); small labels in Montserrat capitals with wide letter spacing, grey #8A8A8A.
- Little to no rounding, generous empty space, one gold outline button.
- Slow motion: gold rules draw across, text fades up.`,
  },
  {
    key: 'terminal',
    name: 'Terminal',
    aka: 'Hacker, retro computer, cyber',
    tone: 'dark',
    mood: 'Technical and nerdy: green text on black, like a server console.',
    bestFor: 'Network tools, developer pages, IT status boards.',
    palette: [
      { name: 'Black', hex: '#05080A' },
      { name: 'Green', hex: '#39FF88' },
      { name: 'Dim green', hex: '#1F7A4A' },
      { name: 'Amber', hex: '#FFB000' },
    ],
    fonts: 'JetBrains Mono or IBM Plex Mono everywhere.',
    shapes: 'Square boxes drawn with thin lines, no shadows, scan-line texture.',
    motion: 'Text types itself out with a blinking cursor.',
    brief: `Design this in a "Terminal" style:
- Black background (#05080A) with a very faint scan-line texture. All text in a monospace font (JetBrains Mono / IBM Plex Mono).
- Bright green (#39FF88) for main text, dim green (#1F7A4A) for borders and secondary text, amber (#FFB000) for warnings.
- Square boxes with thin lines, a prompt symbol (>) before headings.
- Text types itself out with a blinking block cursor.`,
  },
]
