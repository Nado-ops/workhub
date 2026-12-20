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
    key: 'navy',
    name: 'Navy glass',
    aka: 'Keystone layout in navy and gold, executive dashboard',
    tone: 'dark',
    mood: 'Calm, confident and expensive. A private bank’s dashboard: midnight navy, warm gold, soft glass.',
    bestFor: 'Business dashboards, client portals, CRMs and internal tools that must look professional.',
    current: true,
    palette: [
      { name: 'Midnight navy', hex: '#0F1A2C' },
      { name: 'Panel top', hex: '#2A4A7A' },
      { name: 'Blue glow', hex: '#4068AA' },
      { name: 'Gold accent', hex: '#D4AF6A' },
      { name: 'Warm-white rail', hex: '#F3EFE6' },
      { name: 'Amber badge', hex: '#E9B95C' },
      { name: 'Sky blue', hex: '#6FA8DC' },
    ],
    fonts: 'Plus Jakarta Sans for text and buttons; Instrument Serif (regular) for page titles and big headline numbers.',
    shapes: 'Rounded pills and 20px cards, a 30px floating side panel, hair-thin light edges, soft deep shadows. No glows.',
    motion: 'White notch slides to the active menu item; menu groups fold open; pages fade up; cards arrive one by one; charts draw in; faint stars twinkle.',
    brief: `Design this in the "Navy glass" style (executive glass dashboard):
- Background: midnight navy #0F1A2C with a soft blue glow (rgba(64,104,170,.38)) across the top and a faint warm gold glow bottom-right; a few tiny white stars that slowly twinkle.
- Cards: glass — rgba(22,36,58,.74), 1px rgba(255,255,255,.07) border, a faint white shine at the top, deep soft shadow, 20px radius. No backdrop blur on cards (keeps text sharp).
- Side menu: floating rounded panel (30px radius), glossy navy gradient (#2A4A7A at the top to #111F3A at the bottom), with a warm-white rail (#F3EFE6) down its right edge holding square quick-action buttons (the first one a gold gradient).
- Menu items are glass pills with a thin line icon, label and amber (#E9B95C) count bubbles. The active item becomes a warm-white pill that joins the rail with curved "scoops" above and below, and it SLIDES to the new item when you navigate. Groups fold open; sub-items hang off a thin line with dots, the current one has a gold dot.
- Top bar: breadcrumb, a wide glass search pill with ⌘K, a date/time pill with a green dot, round icon buttons, a gold button, initials avatar.
- Page header: small soft-gold (#D9BC82) capital date line, a big Instrument Serif title, muted subtitle; on the right a dark glass pill button and a gold gradient pill button (#E9CF98 → #D4AF6A, dark text, no glow).
- Big numbers in Instrument Serif; trend pills show real differences ("+2 vs last week").
- Charts: smooth gold line with a soft gold fill; bar charts in quiet navy (#34496B) with the latest bar gold; second series sky blue (#6FA8DC).
- Icons: thin Lucide line icons only, never emojis. Text font Plus Jakarta Sans. No glowing focus rings.
- Motion: pages fade up, cards stagger in, charts draw in. Respect reduced motion. Must feel grown-up, never toy-like.`,
  },
  {
    key: 'keystone',
    name: 'Keystone plum',
    aka: 'Dark glassmorphism, plum dashboard, "Admin Dashboard V40" (Work Hub before navy)',
    tone: 'dark',
    mood: 'Rich, calm and premium: frosted glass floating on a glowing magenta night sky.',
    bestFor: 'Dashboards, admin panels, CRMs and internal tools you look at all day.',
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
    key: 'sticky',
    name: 'Sticky scroll story',
    aka: 'Scrollytelling, pinned sections, scroll-driven icons (the TO ELEVATE website effect)',
    tone: 'dark',
    mood: 'Cinematic and guided: the page pins in place while icons fly in and lock into position, then lets you move on.',
    bestFor: 'Landing pages, "how it works" sections, programme journeys, product tours, proposals.',
    palette: [
      { name: 'Deep ink', hex: '#0B1220' },
      { name: 'Panel', hex: '#121B2E' },
      { name: 'Sky', hex: '#7DD3FC' },
      { name: 'Gold', hex: '#E4C06E' },
      { name: 'Text', hex: '#F1F5F9' },
    ],
    fonts: 'Instrument Serif for the big headline, Plus Jakarta Sans for the steps.',
    shapes: 'Large rounded icon tiles (20px) on a full-height pinned panel; a thin progress line shows how far through the story you are.',
    motion: 'As you scroll, the section sticks to the screen. Each icon slides and fades in at its own point, then stays put ("gets stuck"). When all steps are in, the section un-sticks and the page carries on.',
    brief: `Build a "Sticky scroll story" section (scrollytelling):
- Outer section is tall (about 300–400vh). Inside it, a panel with position: sticky; top: 0; height: 100vh stays pinned while the user scrolls through the outer section.
- Work out progress = how far the user has scrolled through the outer section (0 to 1), using a scroll listener or CSS scroll-driven animations (animation-timeline: view()).
- Split the story into 3–5 steps. Each step has a line icon (Lucide) in a rounded tile; as progress passes that step's point, its icon slides up and fades in, its text appears, and then it STAYS in place (it does not animate out).
- Show a thin progress line along the side or bottom. The headline changes per step (Instrument Serif).
- When the last step is in, the section stops sticking and normal scrolling continues.
- Smooth, not bouncy: ease-out, 400–600ms per item. With reduced motion, show all steps at once with no movement.
- Colours: deep ink #0B1220, panel #121B2E, sky #7DD3FC for active items, gold #E4C06E for the final step.`,
  },
  {
    key: 'liquid',
    name: 'Liquid glass',
    aka: 'iOS 26 / visionOS glass, refraction, light-bending panels',
    tone: 'light',
    mood: 'Futuristic and premium: thick, clear glass panels that catch light and bend the colours behind them.',
    bestFor: 'Product launches, app landing pages, media players, premium mobile apps.',
    palette: [
      { name: 'Deep blue', hex: '#1B3A8A' },
      { name: 'Coral', hex: '#FF7A59' },
      { name: 'Lilac', hex: '#B59CFF' },
      { name: 'Glass white', hex: '#FFFFFF' },
      { name: 'Ink', hex: '#0B1020' },
    ],
    fonts: 'SF Pro Display or Inter Display, semibold headings with tight letter spacing.',
    shapes: 'Very round (28–36px) clear panels with a bright top-left edge, a darker bottom-right edge, strong blur and a little saturation boost. Pill controls.',
    motion: 'A light sheen sweeps across the glass; panels gently float; controls press in with a soft squish.',
    brief: `Design this in a "Liquid glass" style:
- Behind everything, a rich, colourful backdrop (deep blue #1B3A8A, coral #FF7A59 and lilac #B59CFF shapes or a photo) so the glass has something to bend.
- Panels are thick clear glass: white 14–18% fill, 28–36px radius, backdrop blur 24px with saturation 180%, a bright 1px top-left inner highlight and a soft darker bottom-right edge, plus a gentle drop shadow.
- White, crisp text (SF Pro Display / Inter Display). Pill buttons and segmented controls, also glass.
- Motion: a slow diagonal light sheen across panels, subtle float, soft press-in on tap. Keep text contrast high; respect reduced motion.`,
  },
  {
    key: 'beam',
    name: 'Midnight beam',
    aka: 'Linear / Vercel style, gradient borders, light beams, dot grid',
    tone: 'dark',
    mood: 'Sharp, technical and very premium: near-black, hairline grids and a beam of light tracing the edges.',
    bestFor: 'SaaS dashboards, developer tools, network and IT tools, product sites.',
    palette: [
      { name: 'Near black', hex: '#07080C' },
      { name: 'Card', hex: '#0E1016' },
      { name: 'Hairline', hex: '#23262F' },
      { name: 'Indigo', hex: '#7C83FF' },
      { name: 'Cyan', hex: '#5EEAD4' },
      { name: 'Text', hex: '#EDEEF2' },
    ],
    fonts: 'Inter or Geist; headings with a soft white-to-grey gradient; Geist Mono for numbers and code.',
    shapes: 'Slightly rounded (12–16px) cards with 1px hairline borders, a faint dot grid behind, gradient borders on the hero card.',
    motion: 'A beam of indigo-to-cyan light travels around the hero card’s border; cards lift slightly on hover; a spotlight follows the mouse.',
    brief: `Design this in a "Midnight beam" style:
- Near-black background (#07080C) with a very faint dot grid and a soft indigo glow at the top centre.
- Cards #0E1016 with 1px hairline borders (#23262F), 12–16px radius. The main card has an animated gradient border: a beam of indigo (#7C83FF) to cyan (#5EEAD4) light that travels around it.
- Headings in Inter/Geist with a white-to-grey text gradient; numbers in Geist Mono.
- Subtle hover: card lifts 2px and a radial spotlight follows the cursor. No bright fills — colour only in light.
- Respect reduced motion.`,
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

]
