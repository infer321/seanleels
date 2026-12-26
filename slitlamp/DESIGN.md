# Slit Lamp Simulator · Design system

**What it is:** a browser simulator for learning the slit lamp exam. You work a 3D slit lamp by its own levers, the drawn view through the oculars answers in the same frame, and a guided lesson teaches one technique (an optic section of the cornea). Status: Work in progress.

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

The view (canvas), the 3D lamp (WebGL) and the flat lamp diagram (SVG) are illustrations, like the drawn previews on the home site. They are exempt from two house rules, and only they are:

- **Raw colors** are allowed in `js/view2d.js`, `js/lamp3d.js` and the lamp SVG, because they depict tissue, metal and light, not interface.
- **Shading and cast shadows** are allowed inside the 3D lamp, because they show its shape.

The lamp stands in a dim room in both themes, like a real exam, so the beam is the brightest thing in it. Text over the room uses `--scene-text` on `--scene` (contrast 16:1) and `--scene-line` for outlines.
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

- **Desktop (≥ 960px):** the current step across the top, the lamp (wider) beside the ocular view, then the feedback and quiz, then the lesson. Max width `--w-sim` 1200px.
- **Phone:** the ocular view and the current step stay pinned; the lamp, feedback, sliders and lesson follow. Hand, step and result are in sight together.
- Panel padding `--space-6` (`--space-4` on phones); gap between panels `--space-6`.

## Shape and depth

2px radius on panels, buttons, inputs and the badge. The view is a circle inside its square panel (the eyepiece field). No shadows: depth comes from hairlines and `--surface`.

## Components

- **Levers.** Each working part of the lamp carries a small ring marker with its name and value. Drag the part or its marker, or focus the marker and use the arrow keys (`role="slider"`). Markers have a 44px hit area. The part the current step needs has a filled `--scene-accent` marker. A part that doesn't work gets no marker.
- **Room buttons.** Quiet buttons for where you stand: the examiner's seat, close to the eye, from above.
- **Sliders.** The same controls as sliders, folded under "Use sliders instead", and open when the 3D lamp can't run. Native `<input type="range">`, one per control, each with a visible label and a live value (`<output>`). Track `--border-strong`, thumb `--accent`, at least 44px tall hit area. Magnification uses a slider over its five drum steps, announced as "10×".
- **Buttons.** Primary (accent fill): one per view, "Show me" in the lesson. Secondary (`--border-strong` outline): "Reset", "Restart lesson". Quiet (accent text): toggles like "Anatomy key", disabled at 50% opacity during the quiz, when the reference figure's labels are hidden too. All ≥ 44px, 2px accent focus ring offset 3px.
- **Lesson steps.** A hairline-ruled ordered list, not cards. The current step shows "Now" and its hint; a done step shows "Done" in `--ok`; a setup step whose condition has since broken shows "Changed" in `--warn` and says why (each step lists the earlier ones it depends on). A step, including the quiz, does not pass while one of those is undone. A step is judged when the learner stops moving a control, not while a slider passes over the target. Steps already met complete together. Feedback is announced in one `aria-live="polite"` region.
- **Quiz selects.** Native `<select>` per marker (A, B, C), labelled, ≥ 44px.
- **Status badge.** "Work in progress", `--border-strong` outline, `--muted` text, next to the title.
- **Footer.** Not-medical-advice line, "Content last updated", link back to seanleels.com.

## Imagery

- **Ocular view:** drawn on a canvas from the current controls, as a right eye lit from the temporal side. Cornea, lens and iris are drawn on separate layers and each is blurred by its own distance from the focal plane, so the joystick moves focus through the eye. The light and the microscope share one base, so the beam crosses the center of the view at whatever depth is in focus. The eye holds still. Opening the slit lights more tissue at the same brightness. Normal eye only. No photographs, no patient images, nothing copied from papers or other simulators.
- **3D lamp:** built in code from simple solids at true scale (1 unit = 1 cm), after the layout in the Haag-Streit BM 900 and BQ 900 instructions for use. No downloaded models, no maker's name or logo. Painted metal, black knobs, steel. The eye is a practice eye on a bracket, not a person. `vendor/three.min.js` is three.js 0.188 (MIT), trimmed to the parts used.
- **Lamp diagram:** a top-down SVG schematic (eye, microscope axis, illumination arm, beam). It moves with the angle and focus controls: the joystick moves the light and the microscope together. It stands in when the 3D lamp can't run (no WebGL, or `?flat` in the address).
- **Reference figure:** a static labelled SVG of a good optic section, shown in the lesson and when JavaScript is off.
- No icons, no emoji.

## Motion

Motion shows what a control does, and nothing else moves. There are no entrances, fades or loops, and the page is still when the controls are.

- **What moves:** only the ocular view and the lamp. Knobs roll, the drum and the filter lever click between stops, the joystick tilts and twists, and the arms and base travel at true scale. The camera moves only when asked. The beam, blur, magnification and lamp arm are drawn from one shared set of eased values in the same frame (`js/motion.js`), so they can't drift apart.
- **What never eases:** slider positions, numbers, captions and lesson checks. They change at once.
- **How:** a critically damped spring, which arrives without overshoot or bounce. No other easing.

| Pace | Used for | Arrives in about |
| --- | --- | --- |
| Track | Dragging, arrow keys | 0.1 s, so it stays with the hand |
| Step | One click of the magnification drum or filter lever | 0.3 s |
| Glide | Show me, Reset, a click far along a slider | 0.6 s, slow enough to see what moved |

- **Reduced motion:** with `prefers-reduced-motion: reduce`, the drawing goes straight to the new value.
- **Phones:** the current lesson step pins under the view, so the instruction and the thing it changes are both in sight.
