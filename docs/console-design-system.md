# Console design system — "สมุดประจำเดือน" (the monthly logbook)

**Status**: Implemented (Oct 2026). Source: Claude Design handoff, direction 1b + building view
(`KS Console Logbook.dc.html`). Supersedes the visual sections of
[specs/2026-08-15-console-shell-design.md](specs/2026-08-15-console-shell-design.md); that spec's
decisions about data, routes and behaviour still stand.

The console looks like the paper it replaces: a notebook with a page for each month. The month is
six steps you work through, and the building is the room register. Every screen uses the same marks
for status.

## Tokens (`tailwind.config.mjs`)

| Token | Value | Use |
|---|---|---|
| `console-paper` | `#FBF6E9` | Page background |
| `console-spine` | `#F3EDDD` | Sidebar, quiet panels, "already done" asides |
| `console-card` | `#FFFFFF` | Cards, input wells |
| `console-sunk` | `#E6DFCC` | Progress tracks, inactive tabs |
| `console-ink` | `#1E2D4A` | Text, primary buttons, heavy rules |
| `console-ink-soft` / `-faint` | `#4E5566` / `#6B6F78` | Secondary text / placeholders |
| `console-rule` | `#A9BCD0` | Light rule under every ledger line |
| `console-line` / `-strong` | `#DCD2BB` / `#CFC6B3` | Card borders / input borders |
| `console-margin` | `#E7B9B2` | The red margin line (`bg-console-ruled`) |
| `console-highlight` | `#F2DE7C` | The highlighter: current step, active nav, current row |
| `console-ok` (+`-bg`) | `#2D6A4F` | ✓ done |
| `console-crit` (+`-bg`) | `#B0443A` / `#FFF7F4` | ? missing data, problems: the "margin pen" |
| `console-print` | `#8C8073` | Rules on paper documents (bill, receipt, collection sheet) |

Breakpoint **`desk:` = 900px** is the only layout switch: at 900px and wider the spine sidebar shows,
and below that the bottom tab bar does.

**Type**: Sarabun for everything you read. **Mali** (`font-hand`) only for page titles, room numbers,
digits and ticks. **IBM Plex Mono** (`font-figure`) for money and dial figures. Thai needs a Mali
line-height of at least 1.4, because lower values clip tone marks.

## Rules

1. **Marks everywhere**: ✓ done · ○ not yet · ? missing data (dashed red) · — not needed · ½ part-done
   and blocked. See `lib/console/marks.ts` and `Mark.astro`.
2. **Problems are grouped** into one card per reason with one fix (`ProblemCard`, `lib/console/problems.ts`).
   Never one row per problem.
3. **Phone**: text at least 16px (15px for secondary text), taps at least 44px. The billing round is always visible.
4. **No sheet IDs or ticket IDs** in the UI. Say why in plain words.
5. **One primary button per screen.** Variants: `primary`, `secondary`, `ok` (confirm done), `danger`
   (the fix in a problem card), `highlight` (only on the dark ทำต่อ card), `quiet`.
6. **Filters highlight; they never hide** (building view).
7. Missing ("?", nobody recorded it) and absent ("—", recorded as none) must never look alike.

## Spacing and Thai text (owner, 13 ธ.ค. 2569: "design มันอัดๆ กันหน่อย")

The pages are read by people at a desk or in a stairwell, often older family members, and in Thai.
Crowding is the most common failure: lines nearly touching, a warning that reads as the next line
of a paragraph, a button sitting right under the text. Each block gets its own space.

1. **Thai running text uses `leading-[1.7]`** (`PROSE` in `lib/console/ui.ts`), not the 1.5 the
   console reset gives `p`. Thai stacks vowels and tone marks above and below the line (ทิ้ง, ผู้),
   so at 1.5 two wrapped lines of 15–16px Sarabun almost touch. Headings and single-line labels
   can stay tighter.
2. **One idea per block.** Use a lead sentence, then the consequences as a short list, then any
   "if this, use that instead" note as its own `Notice`. Don't put all three in one paragraph.
3. **Vertical rhythm, by relationship:**
   - label to its field, or heading to its content: `mb-1`–`mb-3`;
   - between items in a list or rows in a `dl`: `space-y-1.5`–`2` / `gap-y-1`;
   - between blocks inside a section: `mt-5`;
   - between sections: `DetailSection` (`py-5`).
4. **The decision is its own step.** Buttons that end a block go in `ACTIONS`: `mt-6`, a rule
   above, `gap-3` between buttons, `size="lg"` on forms. They never sit directly under a paragraph.
5. **Separate destructive actions from everyday ones.** A link that removes or cancels sits apart,
   pushed to the end with `ml-auto` and in a softer tone. It always leads to its own page that
   explains the consequence and offers the safer alternative. The danger button asks once more
   (`guardForm`).
6. **`Notice` keeps whitespace** (`whitespace-pre-wrap`): keep its content on one line in the
   template, or the source's line breaks show on the page.
7. **Check at 390px and 1280px** with real Thai copy before calling a screen done. Look for
   wrapped lines that collide, and for anything crowding the bottom tab bar on a phone.

## Components (`src/components/console/`)

| Component | Purpose |
|---|---|
| `ConsoleFrame` | Page shell: spine/tab bar, ruled margin, optional `progress` for spine marks, `width="reading"` |
| `ConsoleNav` | Spine (≥900) + tab bar (<900) from `lib/console-sections.ts` |
| `PageHeader` | Eyebrow ("ขั้น 3 จาก 6"), Mali title, subtitle, back link, `actions` slot |
| `Button` | All buttons and button-links (`lib/console/ui.ts → buttonClass`, shared with React) |
| `Card` | `plain` · `problem` · `spine` · `ink` |
| `ProblemCard` | Grouped problem: title, room chips (each links to its own fix), one action |
| `Chip` | Small tag; `missing` is the dashed "?" chip |
| `Mark` | One logbook mark, with a spoken label |
| `StatTile` | "✓ 16 ออกบิลแล้ว" counts at the top of a step |
| `StepList` | The month's six steps as ruled lines, current one highlighted |
| `RoomTile` | A window of the building (`window` · `compact` · `mini`) |
| `Legend` | Key to marks |
| `FactList` | Label–value rows on dotted rules, with `missing` / `none` tones |
| `SegmentedNav` | Joined link choices |
| `Stepper` | − n + for counts (water occupants), with a plain field underneath |
| `Notice` | One-line "what just happened" message (`ErrorSummary` wraps it) |
| `LedgerTable` | The ruled ledger; a column keyed `room` is drawn in Mali |
| `DetailSheet` / `DetailSection` | Record card with ruled sections (forms, tenant page) |

View-models (pure, tested): `month-progress.ts` (steps, marks, next job), `building.ts` (tile
states), `problems.ts`, `tenant-register.ts`, `keypad.ts` (meter PIN pad), `logbook.ts` (month wording).

## Pages

| Route | Screen |
|---|---|
| `/console` | หน้าสมุด: the ทำต่อ card, six steps, grouped problems, building snapshot (it was a redirect) |
| `/console/meter-round/grid` · `/meter-round` | Step 1. Desk grid · phone round with PIN keypad |
| `/console/water` | Step 2. −/+ occupant steppers |
| `/console/bills` | Step 3. Stat tiles, grouped problem cards, ledger |
| `/console/payments` | Step 4. รับครบ fills the amount; settled rooms move to a side card |
| `/console/collection` | Step 5. A4 sheet on desk, "who hasn't paid" on phone |
| `/console/documents` | Step 6. Tick list, and the form posts straight to the combined print |
| `/console/rooms` | ตึกและห้อง: the building view (`?show=` filter, `?view=list` table) |
| `/console/rooms/:id` | หน้าห้อง: this month's four marks, lease, room facts, bill history |
| `/console/tenants` | ผู้เช่าและสัญญา: missing-lease group first |
| `/console/more` | อื่นๆ: every page, plus log out (phone's fourth tab) |

Forms, the tenant page, health and login use the same primitives. Printable documents keep their
paper layout and only take the type and print-rule tokens.

## Known trade-offs

- **Spine marks only appear where the page already has the figures.** Today that is หน้าสมุด.
  Computing them on every page would cost five uncached sheet reads per request (KS-55).
- **Water has no stored "confirmed" flag.** Step 2 counts as done once bills are issued, because the
  counts are written into the bills at that point.
