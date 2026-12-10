# Design System

Phase 3 — Design · Draft for approval · 2026-12-08
Implements: brief §3.1 (design system), NFR-10 (accessibility), NFR-11 (responsiveness)

## 1. Design direction

**Subject:** an internal platform that moves employee ideas through evaluation, review, decision and delivery, with AI specialists advising at each step.
**Audience:** employees submitting ideas, reviewers and committee members judging them, owners delivering them, admins configuring the AI. Mostly desktop, in working hours.
**Primary job:** make it obvious, for any idea, *where it is, why it scored what it did, and who decides next.*

### Principles

1. **AI advises, people decide — and you can see the difference.** Everything AI-generated carries the marigold AI mark (left rule + "AI" tag). Human decisions, reviews and actions are in ink. No AI element ever uses the primary (pine) action colour.
2. **Show the reasoning before the number.** Scores never appear alone: always with a range or confidence, and one click from the rationale.
3. **Incomplete is never dressed as complete.** Partial, heuristic and provisional states have their own visual treatment (dashed outlines, status banners), not a footnote.
4. **The idea's journey is the spine.** The Loop rail (§7.1) is the one signature element and appears on every idea page. Everything else stays quiet.
5. **Density for people who work here daily.** Compact tables and panels, generous only where people read (rationale, comments).

### What was considered and rejected

| Default considered | Why rejected |
|---|---|
| Blue/indigo primary with gradient hero cards | Reads as any SaaS dashboard; carries no meaning here |
| Cream background with serif display and clay accent | A common generated look; also too soft for a decision tool |
| Monospace for IDs and scores | Template habit; tabular figures in the UI typeface do the job |
| Identical rounded cards for everything with the same shadow | Flattens hierarchy; panels here use borders, shadows only on overlays |
| All-caps eyebrow labels over every section | Noise; sections are named by their headings |

## 2. Colour

### 2.1 Core palette

| Token | Hex | Role |
|---|---|---|
| `ink` | `#1B2430` | Primary text, sidebar background, human-decision elements |
| `ink-muted` | `#5B6675` | Secondary text, metadata |
| `canvas` | `#F3F5F7` | App background (cool, not cream) |
| `surface` | `#FFFFFF` | Panels, tables, inputs |
| `line` | `#DCE1E7` | Panel borders and dividers (decorative) |
| `line-strong` | `#7D8796` | Input and checkbox borders, chart axes (3.6:1, meets the 3:1 UI-boundary rule) |
| `pine` | `#155E52` | Primary actions, links, focus ring, selected navigation |
| `pine-dark` | `#0E453C` | Primary hover/pressed |
| `pine-tint` | `#E3F0ED` | Selected rows, primary subtle backgrounds |
| `marigold` | `#E0A21B` | AI mark (rules, chip rings). Decorative only (2.3:1 on white): always paired with an "AI" text tag in `marigold-ink`, never used for text or as the only boundary of a control |
| `marigold-ink` | `#7A5300` | AI text on light backgrounds (6.9:1 on white) |
| `marigold-tint` | `#FDF4DC` | AI panel backgrounds |

### 2.2 Semantic colours

| Token | Hex | Use |
|---|---|---|
| `success` | `#276B43` | Approved, completed, on track, agent succeeded |
| `warning` | `#9A4A0C` | Needs revision, at risk, partial, overdue |
| `danger` | `#B3261E` | Rejected, failed, off track, destructive actions |
| `info` | `#2F6599` | Submitted, in progress, neutral notices |
| Each has a `-tint` | `#E6F2EA` / `#FBEBDD` / `#F9E3E1` / `#E3ECF6` | Badge and banner backgrounds |

### 2.3 Idea status colours

Status badges use a tint background, a darker text colour and a leading glyph (so colour is never the only signal).

| Status | Glyph | Text / tint |
|---|---|---|
| Draft | ○ | `#5B6675` / `#EEF1F4` |
| Submitted (AI evaluating) | ◔ | `#2F6599` / `#E3ECF6` |
| AI evaluated | ◑ | `#7A5300` / `#FDF4DC` |
| Under review | ◕ | `#5A3F9E` / `#EEE8F8` |
| Needs revision | ↺ | `#9A4A0C` / `#FBEBDD` |
| Committee review | ◉ | `#3F4C8A` / `#E6E9F5` |
| Approved | ✓ | `#276B43` / `#E6F2EA` |
| Rejected | ✕ | `#B3261E` / `#F9E3E1` |
| Parked | ‖ | `#5B6675` / `#EEF1F4` |
| In implementation | ▶ | `#155E52` / `#E3F0ED` |
| Completed | ★ | `#1F5C3A` / `#DDEFE3` |
| Merged / Withdrawn | ⇢ / – | `#5B6675` / `#EEF1F4` |

### 2.4 Chart palette

Categorical (max 6 series, in order): `#155E52` pine, `#3F4C8A` slate blue, `#E0A21B` marigold, `#8C4F8F` plum, `#2F8FA3` teal, `#9A6B3F` umber. Planned vs. realised: planned = `line`-coloured outline bar with `ink-muted` hatch; realised = solid pine. Score distribution: single-hue pine ramp. Every chart has a table view toggle (NFR-10).

All text/background pairs meet WCAG 2.1 AA (4.5:1 body, 3:1 large text and UI boundaries); checked pairs are listed in §10.

## 3. Typography

**Typeface:** Public Sans (SIL Open Font License; self-hosted). One family, weights 400, 500, 600, 700. Tabular figures (`font-variant-numeric: tabular-nums`) for scores, counts, dates and IDs.

| Token | Size / line height | Weight | Use |
|---|---|---|---|
| `display` | 32 / 40 | 600 | Dashboard hero numbers, login heading |
| `h1` | 24 / 32 | 600 | Page titles (idea title) |
| `h2` | 19 / 26 | 600 | Section headings |
| `h3` | 16 / 24 | 600 | Panel headings |
| `body` | 15 / 24 | 400 | Rationale, descriptions, comments |
| `ui` | 14 / 20 | 400/500 | Tables, forms, buttons |
| `small` | 13 / 18 | 400 | Metadata, helper text |
| `micro` | 12 / 16 | 500 | Badges, chips (sentence case, never all caps) |
| `score` | 40 / 44 | 700 | Overall score on the evaluation panel |

Body text in reading areas is capped at 72 characters per line. Letter-spacing 0, except `display` (−0.01em).

## 4. Spacing, layout and grid

- **Spacing scale (4-pt):** 4, 8, 12, 16, 20, 24, 32, 40, 48, 64.
- **App frame:** sidebar 240 px (collapsible to 64 px), top bar 56 px, content max width 1360 px, page padding 24 px (16 px below 1024 px).
- **Grid:** 12 columns, 24 px gutters. Idea detail uses 8 + 4 (content + decision column); dashboards use 3- or 4-up stat rows above 6 + 6 or 8 + 4 chart rows.
- **Breakpoints:** `sm` 640, `md` 768, `lg` 1024, `xl` 1280, `2xl` 1536. Desktop-first from 1280; tablet (768) fully usable with the sidebar collapsed; mobile is read-mostly (NFR-11): stacked panels, tables become lists, admin screens show a "best on a larger screen" note.
- **Alignment:** left-aligned everywhere; numbers right-aligned in tables; only empty states and the login card are centred.

## 5. Shape and elevation

| Element | Radius | Elevation |
|---|---|---|
| Inputs, buttons, badges, chips | 6 px | none |
| Panels, tables | 8 px | 1 px `line` border, no shadow |
| Popovers, menus, notification panel | 8 px | `0 6px 24px rgba(27,36,48,.14)` |
| Modals, drawers | 12 px | `0 16px 48px rgba(27,36,48,.22)` + scrim `rgba(27,36,48,.45)` |

Status-driven outlines: **dashed** 1.5 px border for provisional or partial AI content; **solid** for complete.

## 6. Iconography and imagery

Lucide icons, 1.75 px stroke, 16/20 px. No illustrations or stock imagery. Empty states use a single icon plus direct copy. People are shown as initials avatars (no photos, fictional data).

## 7. Signature and domain components (summary)

Full specs in [ui-component-specification.md](ui-component-specification.md).

### 7.1 Loop rail (signature)

A horizontal track across the top of every idea page showing the lifecycle: Draft → Submitted → AI evaluated → Under review → Committee → Decision → Implementation → Completed. Completed stages are solid pine, the current stage is a filled node with its label and age ("Under review · day 2 of 5"), future stages are outlined. Revision loops are drawn as a small return arc with a count ("Revised 1×"). Parked, rejected, merged and withdrawn end the rail with their glyph. This is the one bold element in the system.

### 7.2 AI mark

Any AI-generated block: 3 px marigold left rule, `marigold-tint` background for panels, an "AI" tag (`micro`, marigold-ink on marigold-tint) and the method ("Multi-agent · 6 specialists" / "Heuristic estimate"). Hover on the tag explains: "Generated by AI to help reviewers. People make the decision."

### 7.3 Score with range

Large score (`score` token) + a horizontal 0–100 bar with the range as a lighter band and the point as a tick; confidence label beside it ("Medium confidence · likely 65–80"). When provisional: dashed bar and the word "Provisional".

### 7.4 Agent chip and progress row

Specialist chip: initial-based glyph in a marigold ring, agent name, status icon. Progress row adds elapsed time, model (for authorised roles) and retry count. States: waiting, running (animated ring), succeeded, retried, failed, skipped (capacity limit).

## 8. Motion

- Durations: 120 ms (hover, press), 200 ms (open/close), 320 ms (drawers).
- Easing: `cubic-bezier(.2,.8,.2,1)`.
- One orchestrated moment: the **live agent run** (chips light up as agents finish, then the score bar fills once aggregation completes).
- No entrance animations on page sections. `prefers-reduced-motion`: no ring animation, instant transitions.

## 9. Voice and copy

- Sentence case for everything, including buttons and badges.
- Buttons say what happens: "Submit idea", "Send to review", "Record decision", "Retry agent". The resulting toast repeats the verb: "Idea submitted", "Decision recorded".
- AI copy is advisory: "The specialists suggest…", never "You should…" or "Approved by AI".
- Errors say what happened and what to do: "This idea changed since you opened it. Reload to see the latest version." No apologies.
- Empty states invite action: "No ideas yet. Your first idea takes about five minutes."
- Demo data is labelled "Demo data" wherever it appears.

## 10. Accessibility

- Keyboard: every action reachable; visible focus ring 2 px pine + 2 px white offset; logical tab order; Esc closes overlays; focus returns to the trigger.
- Contrast pairs (computed with the WCAG 2.1 formula): ink/surface 15.7:1; ink-muted/surface 5.8:1; ink-muted/canvas 5.3:1; pine/surface 7.6:1; white/pine 7.6:1; white/ink (sidebar) 15.7:1; marigold-ink/marigold-tint 6.3:1; line-strong/surface 3.6:1; every status text/tint pair ≥ 5.1:1. Marigold (2.3:1) and `line` (1.3:1) are decorative only.
- Colour never carries meaning alone (status glyphs, text labels on score bands, patterns on planned bars).
- Forms: visible labels, errors linked with `aria-describedby`, error summary at the top on submit.
- Live regions: agent run progress and toasts are `aria-live="polite"`; errors `assertive`.
- Charts: table alternative and an accessible summary sentence.

## 11. Implementation tokens (Tailwind)

```js
// tailwind.config.ts (excerpt)
theme: {
  extend: {
    colors: {
      ink: { DEFAULT: '#1B2430', muted: '#5B6675' },
      canvas: '#F3F5F7', surface: '#FFFFFF', line: { DEFAULT: '#DCE1E7', strong: '#7D8796' },
      pine: { DEFAULT: '#155E52', dark: '#0E453C', tint: '#E3F0ED' },
      marigold: { DEFAULT: '#E0A21B', ink: '#7A5300', tint: '#FDF4DC' },
      success: { DEFAULT: '#276B43', tint: '#E6F2EA' },
      warning: { DEFAULT: '#9A4A0C', tint: '#FBEBDD' },
      danger: { DEFAULT: '#B3261E', tint: '#F9E3E1' },
      info: { DEFAULT: '#2F6599', tint: '#E3ECF6' },
    },
    fontFamily: { sans: ['"Public Sans"', 'system-ui', 'sans-serif'] },
    borderRadius: { control: '6px', panel: '8px', modal: '12px' },
    boxShadow: {
      pop: '0 6px 24px rgba(27,36,48,.14)',
      modal: '0 16px 48px rgba(27,36,48,.22)',
    },
  },
}
```

Tokens are defined once in `frontend/src/styles/tokens.css` as CSS variables and mapped into Tailwind, so the Phase 4 build and these mockups share one source.
