# Slit Lamp Simulator · Design system

**What it is:** a browser simulator for learning the slit lamp exam. Five controls change a drawn view through the oculars, and a guided lesson teaches one technique (an optic section of the cornea). Status: Work in progress.

**Audience:** medical students before their first ophthalmology rotation, and later residency program directors and faculty who land here from seanleels.com. Students use it on a laptop; it must still work on a phone.

**Feeling:** a quiet exam room. Calm, technical, precise. The only bright thing on the page is the slit beam.

**Relationship to seanleels.com:** a sister site of the clinical tools (`tools/`). It reuses their palette, fonts and spacing token for token. A new palette would add nothing: the instrument view already gives the tool its identity, and a teaching tool should look like the rest of Sean's clinical work. It shares the footer link back to seanleels.com, the favicon, the 4px scale, the 2px radius, the no-shadow rule and the contrast and accessibility rules.

**Theme:** follows the visitor's device. Print is always light. The ocular view is dark in both themes, because it shows a dark room through a microscope.

Not based on comparisons with real reference sites (UXKIN not connected). Decisions come from seanleels.com, the clinical tools and the audience.

---

## Color

Pages use token names from `tokens.css`, never raw hex. Values match `tools/tokens.css`.

| Token | Light | Dark | Role |
| --- | --- | --- | --- |
| `--bg` | #f8f6f1 | #0a0a0f | Page |
| `--surface` | #ffffff | #13131a | Things you use: the view panel, the controls panel, the lesson panel |
| `--border` | ink 10% | white 8% | Hairlines |
| `--border-strong` | ink 22% | white 16% | Slider tracks, inputs, badge outline |
| `--accent` | #7d5f26 | #c8a96e | **Primary (gold):** buttons, links, slider thumbs, focus ring. Nothing else |
| `--accent-hover` | #5f4719 | #e8c98e | Hover |
| `--on-accent` | #ffffff | #0a0a0f | Text on accent |
| `--heading` | #16161d | #f1efe9 | Headings, control names |
| `--text` | #2a2a33 | #e0e0ec | Body |
| `--muted` | #55556a | #a6a6bc | Descriptions, hints |
| `--subtle` | #6a6a7e | #8686a0 | Values, dates, meta |
| `--ok` | #276a46 | #8acfaa | Lesson step done |
| `--warn` | #8a5a00 | #e0b25c | Lesson step that was done and has since changed |
| `--risk` | #a3392a | #f08a7a | Border of a quiz answer that is wrong (never the only signal: the feedback text names the marker) |

Contrast: these pairs are the tools' checked pairs (all text ≥ 4.5:1 on `--bg` and `--surface` in both themes).

### The ocular view is an illustration

The view (canvas) and the lamp diagram (SVG) are illustrations, like the drawn previews on the home site. They are exempt from two house rules, and only they are:

- **Raw colors** are allowed in `js/view2d.js` and the lamp SVG, because they depict tissue and light, not interface.
- **Soft edges and blur** are allowed on the beam, because a defocused slit beam is soft. This is the subject being taught, not decoration.

The page chrome around them (panels, controls, text) follows every house rule: no gradients, glows or shadows.

## Typography

| Role | Family | Size token | Weight |
| --- | --- | --- | --- |
| Tool title (h1) | Newsreader | `--fs-title` 30–40px | 400 |
| Panel heading (h2) | Newsreader | `--fs-h3` 20px | 500 |
| Body, control labels | IBM Plex Sans | `--fs-ui` 16px | 400 / 500 |
| Values, hints, meta | IBM Plex Sans | `--fs-meta` 14px | 400 |
| Badge only | IBM Plex Sans, uppercase, tracked 0.08em | `--fs-badge` 12px | 500 |

Control values use tabular figures so numbers do not jump while a slider moves. Uppercase is for the status badge only.

## Spacing and layout

The 4px scale (`--space-1` … `--space-13`), no off-scale values.

- **Desktop (≥ 960px):** two columns. Left: the ocular view with the lamp diagram under it. Right: controls, then the lesson. Max width `--w-sim` 1200px.
- **Phone:** one column in this order: view, controls, lesson. The view keeps a square aspect and fills the width.
- Panel padding `--space-6` (`--space-4` on phones); gap between panels `--space-6`.

## Shape and depth

2px radius on panels, buttons, inputs and the badge. The view is a circle inside its square panel (the eyepiece field). No shadows: depth comes from hairlines and `--surface`.

## Components

- **Sliders.** Native `<input type="range">`, one per control, each with a visible label and a live value (`<output>`). Track `--border-strong`, thumb `--accent`, at least 44px tall hit area. Magnification uses a slider over its five drum steps, announced as "10×".
- **Buttons.** Primary (accent fill): one per view, "Show me" in the lesson. Secondary (`--border-strong` outline): "Reset", "Restart lesson". Quiet (accent text): toggles like "Anatomy key", disabled at 50% opacity during the quiz, when the reference figure's labels are hidden too. All ≥ 44px, 2px accent focus ring offset 3px.
- **Lesson steps.** A hairline-ruled ordered list, not cards. The current step shows "Now" and its hint; a done step shows "Done" in `--ok`; a setup step whose condition has since broken shows "Changed" in `--warn` and says why (each step lists the earlier ones it depends on). A step, including the quiz, does not pass while one of those is undone. A step is judged when the learner stops moving a control, not while a slider passes over the target. Steps already met complete together. Feedback is announced in one `aria-live="polite"` region.
- **Quiz selects.** Native `<select>` per marker (A, B, C), labelled, ≥ 44px.
- **Status badge.** "Work in progress", `--border-strong` outline, `--muted` text, next to the title.
- **Footer.** Not-medical-advice line, "Content last updated", link back to seanleels.com.

## Imagery

- **Ocular view:** drawn on a canvas from the current controls, as a right eye lit from the temporal side. Cornea, lens and iris are drawn on separate layers and each is blurred by its own distance from the focal plane, so the joystick moves focus through the eye. The light and the microscope share one base, so the beam crosses the center of the view at whatever depth is in focus. The eye holds still. Opening the slit lights more tissue at the same brightness. Normal eye only. No photographs, no patient images, nothing copied from papers or other simulators.
- **Lamp diagram:** a top-down SVG schematic (eye, microscope axis, illumination arm, beam). It moves with the angle and focus controls: the joystick moves the light and the microscope together. It replaces a 3D lamp for now.
- **Reference figure:** a static labelled SVG of a good optic section, shown in the lesson and when JavaScript is off.
- No icons, no emoji.

## Motion

Motion shows what a control does, and nothing else moves. There are no entrances, fades or loops, and the page is still when the controls are.

- **What moves:** only the ocular view and the lamp diagram. The beam, blur, magnification and lamp arm are drawn from one shared set of eased values in the same frame (`js/motion.js`), so they can't drift apart.
- **What never eases:** slider positions, numbers, captions and lesson checks. They change at once.
- **How:** a critically damped spring, which arrives without overshoot or bounce. No other easing.

| Pace | Used for | Arrives in about |
| --- | --- | --- |
| Track | Dragging, arrow keys | 0.1 s, so it stays with the hand |
| Step | One click of the magnification drum | 0.3 s |
| Glide | Show me, Reset, a click far along a slider | 0.6 s, slow enough to see what moved |

- **Reduced motion:** with `prefers-reduced-motion: reduce`, the drawing goes straight to the new value.
- **Phones:** the current lesson step pins under the view, so the instruction and the thing it changes are both in sight.
