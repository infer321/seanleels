# Slit Lamp Simulator · Design system

**What it is:** a browser simulator for learning the slit lamp exam. You work a 3D slit lamp by its own levers and the drawn view through the oculars answers in the same frame. Around that one instrument sit five places: Learn the lamp (what each dial does, `#tutorial`), Learn the exam (guided lessons, `#learn`), Cases (find the sign and say what it is), Procedures, and Free practice. Status: Work in progress.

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
| `--surface` | #ffffff | #13131a | Things you use: the view panel, the controls panel, the screen panel |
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

The lamp stands in a dim room in both themes, like a real exam, so the beam is the brightest thing in it. In the ocular view the room light is about a third of full, enough to know at once that it is an eye. Signs stay fainter than that outside the beam, so the room light never gives one away. Text over the room uses `--scene-text` on `--scene` (contrast 16:1) and `--scene-line` for outlines.
- **Soft edges and blur** are allowed on the beam, because a defocused slit beam is soft. This is the subject being taught, not decoration.

The page chrome around them (panels, controls, text) follows every house rule: no gradients, glows or shadows.

## Typography

| Role | Family | Size token | Weight |
| --- | --- | --- | --- |
| Tool title (h1) | Newsreader | `--fs-h2` 26px, `--fs-h3` 20px on phones: this is a tool's header, not a landing page | 400 |
| Screen title (h2, in the step strip) | Newsreader | `--fs-h3` 20px | 500 |
| Panel heading (h2) | Newsreader | `--fs-h3` 20px | 500 |
| Body, control labels | IBM Plex Sans | `--fs-ui` 16px | 400 / 500 |
| Values, hints, meta | IBM Plex Sans | `--fs-meta` 14px | 400 |
| Badge only | IBM Plex Sans, uppercase, tracked 0.08em | `--fs-badge` 12px | 500 |

Control values use tabular figures so numbers do not jump while a slider moves. Uppercase is for the status badge only.

## Spacing and layout

The 4px scale (`--space-1` … `--space-13`), no off-scale values.

The lamp and the ocular view are the instrument. They stay on the page and never reload; only the screen panel changes. The view is the largest thing on the page, because what the learner sees is what is being taught; the lamp comes second. From 1280px the page is one arrangement everywhere, so nothing moves between places:

- **Wide (from 1280px):** the step strip across the top, then the screen panel, the lamp and the view side by side. The sliders are last, under the lamp. The view's column is as wide as the window's height allows (the circle up to 760px), the lamp's is never wider than it, and the panel takes what is left. Which eye and the coach's switch sit in the two top corners the circle leaves empty, so the coach's line and the eye stay above the fold. For one lesson, case or procedure the panel is as tall as the lamp and scrolls by itself, so the text, the next button, the lamp and the view are in sight together at 1440 × 900 and 1280 × 720. A list scrolls with the page. The panel must work at 320px wide.
- **Middle (960 to 1279px):** the strip, then the lamp beside the view, then the screen panel, then the sliders. The strip and the view stay in sight while the page scrolls, here and on a wide page.
- **Phone (< 960px):** the view and the step strip stay pinned; the lamp, the screen panel and the sliders follow. The open dial is a bar pinned at the bottom edge, so the eye, the step and the one control are in sight together however far the page is scrolled (not on a window under 560px tall). On a list the lamp is shorter, so the list starts on the first screen.
- **Where the hand works next (below 1280px).** The panel and the lamp are one above the other there, so the one this step needs comes first. A screen says which with `setNow({ work: 'panel' })` or `'lamp'` (the default). Reading a history, answering and every procedure put the panel first; examining an eye puts the lamp first.
- **Very short windows** (under 520px tall and under 960px wide: a phone on its side, or 200% zoom) pin only the step strip.
- **The panel follows the step.** When a step changes, the panel scrolls itself so the current step is in sight. The page never moves for it.
- Max width `--w-sim` 1760px, so a big monitor makes the lamp and the view bigger. Text lines stay within `--measure`.
- Panel padding `--space-6` (`--space-4` on phones); gap between panels `--space-6`.

## The first visit

A new learner lands on the start menu (`#start`): two bordered choices, Learn the lamp and Learn the exam, and one quiet line to the other places. The lamp and the eye are not shown there. The next thing to do has the gold button: the lamp until its dials are tried, then the exam. The page title always leads back to this menu. Until a lesson is finished, only those two show in the row of places, the anatomy key is hidden, and one quiet "Skip to cases and practice" button stands for the rest. A link straight to a case or a procedure still works, and shows the places from then on. The caption uses plain words ("Medium beam · the cornea is almost sharp") until then. A returning learner goes back to the dial or the lesson they left; with lessons done, the next one opens.

## Shape and depth

2px radius on panels, buttons, inputs and the badge. The view is a circle inside its square panel (the eyepiece field). No shadows: depth comes from hairlines and `--surface`.

## Components

- **Levers.** Each working part of the lamp carries a small ring marker. Its name shows when the mouse is on it, or for all of them with "Names", which starts off; its number shows only on the dial. With a mouse the rings stay faint until it is near, and in a lesson only the needed one is bright. The part under the mouse, and the one whose dial is open, get a thin `--scene-accent` outline. Never a glow. Drag the part or its marker, or focus the marker and use the arrow keys (`role="slider"`). Markers have a 44px hit area and never overlap: one that has to move aside keeps a thin line to its part, and all eight show on every phone size. The joystick follows the main direction of the hand, so pushing it straight up only focuses. The part the current step needs has a filled `--scene-accent` marker. A part that doesn't work gets no marker.
- **Dial.** Click a part, or press an arrow, Enter or Space on its marker (Tab alone opens nothing), and one large copy of it opens in the corner of the room where it covers the fewest other parts. It moves the way the part does: a knob turns, a wheel rolls, the light arm swings on an arc, the filter lever goes between four stops, the joystick is a round pad seen from above. It has the name, the number, buttons for small steps, and a close button. One is open at a time. A click on the empty room or Esc closes it. A click on a number goes to it, and holding a button keeps going. A lesson opens the one its step needs, a moment after the hand is done with the last one. On phones it is a bar at the bottom edge; on a very short window a lesson doesn't open it. Flat lines in `--scene-text` on `--scene`, the moving pointer in `--scene-accent`.
- **Room buttons.** Quiet buttons for where you stand: the examiner's seat, close to the eye, from above.
- **Sliders.** The same controls as sliders, folded under "Use sliders instead", and open when the 3D lamp can't run. Native `<input type="range">`, one per control, each with a visible label and a live value (`<output>`). Track `--border-strong`, thumb `--accent`, at least 44px tall hit area. Magnification uses a slider over its five drum steps, announced as "10×".
- **Buttons.** Primary (accent fill): one per view, counting the strip and the panel together, such as "Show me" in a lesson. When the next action is one button, it is in the strip, which is always in sight. Secondary (`--border-strong` outline): "Reset", "Start again". Quiet (accent text): toggles like "Anatomy key", disabled at 50% opacity during the quiz, when the reference figure's labels are hidden too. All ≥ 44px, 2px accent focus ring offset 3px.
- **The button to press next** stays at the bottom edge of a long panel (`next-action`), and what happened after a press is said in the strip.
- **Places.** A plain row of five links under the title, on the page background. The current one has `aria-current="page"`, heading color and a 2px `--accent` underline. No tabs, no icons, no menu to open. On phones three names are shorter ("Lamp", "Exam", "Practice") so all five fit on one row.
- **Step strip.** One strip, `--accent` left edge, that always says where you are and what to do now: the screen's title, the count, the step, a hint, feedback, and at most two buttons. Every screen fills the same strip. On a change of place, focus goes to the title in it, which is always in sight. When an earlier step comes undone, the strip asks for that one first. The strip, the lit part, its dial and the coach always name the same control. Beside the strip the panel is a plain checklist, without the count or the hint again; phones show the hint in the panel instead.
- **Tutor** (the coach in the code). With it on, a solid arrow in the scene accent points at the lamp part the line is about, and that part's name shows. The arrow holds still. Its switch is a bordered button reading "Tutor on" or "Tutor off", filled when on. One line right under the eye, in `--heading` at weight 500: what is off, then what to do ("You are too far left. Push the joystick right."). Only the first thing to fix, in the order an examiner would: light, position, beam, focus. A blurry view is focused before it is magnified. It waits until the controls stop, and it uses the same tests that pass a step or count a sign, so the two can't disagree. The switch sits beside the eye's name: on in lessons, off in Free practice, each remembered, and not there in cases and procedures. After a case, a missed sign says what the closest look still needed. Its space is kept, even when it is switched off on a wide page, so nothing moves. On a phone it takes the caption's place.
- **Learn the lamp.** The most basic place: 11 dials, one at a time, nothing to pass. The panel is a list of dials; the open one has two to four buttons that set it ("Thin", "Medium", "Wide", the one in use with a 2px `--heading` border). The arrow points at the part, its dial is open, and the line under the eye says what that setting shows. "Show me" goes through the settings, about two seconds each, then back; any touch of the lamp stops it. Always plain words. The Tutor switch, anatomy key and lid button are not there.
- **Lists.** Lessons, cases, procedures: hairline-ruled rows (`list`, `item`), a title, one line of text, and a `status` at the end in words ("Done", "Not started"). Never cards.
- **Choices.** Radio rows with hairlines (`choices`), whole row ≥ 44px and clickable, the native radio in `--accent`.
- **Tour.** Short steps, played from Help only (the first lesson is how a new learner starts). One row in the page (a bar at the bottom edge on phones) with the step, "Next" and "Skip". The part it talks about gets a 2px `--accent` outline. It covers nothing you need and can be ignored. It leaves out what is not on the page yet.
- **Help.** A native `<dialog>`: keys, dragging, what is not modelled, sources, values with no source, and "Clear my progress" with its confirmation in place. The backdrop is `--scene` at 60%.
- **Loading and failure.** While a screen loads, one line says so. If it can't load, the panel says so in plain words, with "Try again". The lamp keeps working.
- **Patient and why.** Every lesson opens with two short lines: a made-up patient, then why the skill matters. The how comes after.
- **Exam.** A finished lesson can be taken again with no help: each step shows a goal without settings, and there is no hint, coach, lit part, Show me, figure or intro. A wrong answer says only "Not yet." The result (wrong answers, date) is kept.
- **Look again.** A case with something missed is offered again after two days, at the top of the cases list, and the Cases link says how many.
- **Plain pages.** `checklist.html` (for a real slit lamp) and `results.html` (to show a preceptor) use `css/page.css`, print on one sheet, and say they are not checked and not a certificate.
- **Lesson steps.** A hairline-ruled ordered list, not cards. The current step shows "Now" and its hint; a done step shows "Done" in `--ok`; a setup step whose condition has since broken shows "Changed" in `--warn` and says why (each step lists the earlier ones it depends on). A step, including the quiz, does not pass while one of those is undone. A step is judged when the learner stops moving a control, not while a slider passes over the target. Steps already met complete together. A reload or a detour returns to the same step; "Restart" begins again. Feedback is announced in one `aria-live="polite"` region.
- **Quiz selects.** Native `<select>` per marker (A, B, C), labelled, ≥ 44px.
- **Sources.** `sources` is a small list of links at `--fs-meta`. A value with no source is said to have none.
- **Status badge.** "Work in progress", `--border-strong` outline, `--muted` text, next to the title.
- **Footer.** Not-medical-advice line, "Content last updated", link back to seanleels.com.

## Imagery

- **Ocular view:** drawn on a canvas from the current controls, as a right or left eye (right by default). Zero degrees is straight on; the light can come from either side. Cornea, iris and the front and back of the lens are drawn on separate layers and each is blurred by its own distance from the focal plane, so the joystick moves focus through the eye. The light and the microscope share one base, so the beam crosses the center of the view at whatever depth is in focus. The eye holds still. Opening the slit lights more tissue at the same brightness, except that the clear cornea and lens thin out, so a healthy pupil stays black. The eye is healthy unless a case, a procedure or Free practice puts a sign on it. No photographs, no patient images, nothing copied from papers or other simulators.
- **3D lamp:** built in code from simple solids at true scale (1 unit = 1 cm), after the layout in the Haag-Streit BM 900 and BQ 900 instructions for use. No downloaded models, no maker's name or logo. Painted metal, black knobs, steel. The eye is a practice eye on a bracket, not a person. `vendor/three.min.js` is three.js 0.188 (MIT), trimmed to the parts used.
- **Lamp diagram:** a top-down SVG schematic (eye, microscope axis, illumination arm, beam). It moves with the angle and focus controls: the joystick moves the light and the microscope together. It stands in when the 3D lamp can't run (no WebGL, or `?flat` in the address).
- **Reference figure:** a static labelled SVG of a good optic section, shown in the lesson and when JavaScript is off.
- No icons, no emoji.

## Print

Printing gives only the screen panel, on white: no lamp, view, header, buttons, or form controls. The page keeps a small line that says it came from a simulator. Use `no-print` to leave something out and `print-only` for something that appears only on paper.

## Versions

Browsers keep old copies of scripts and styles for hours. `index.html` asks for each of them with `?v=` and a number made from their contents, through an import map, so a change always loads and all the files match. After changing any JS or CSS, run `node slitlamp/tests/stamp.mjs`; a test fails if it was forgotten. The site still has no build step: the files are served as they are.

## Motion

Motion shows what a control does, and nothing else moves. There are no entrances or fades. The one thing that moves on its own is the patient's eye.

- **What moves:** only the ocular view and the lamp. Knobs roll, the drum and the filter lever click between stops, the joystick tilts and twists, and the arms and base travel at true scale. The camera moves only when asked. The beam, blur, magnification and lamp arm are drawn from one shared set of eased values in the same frame (`js/motion.js`), so they can't drift apart.
- **What never eases:** slider positions, numbers, captions and lesson checks. They change at once.
- **How:** a critically damped spring, which arrives without overshoot or bounce. No other easing.

| Pace | Used for | Arrives in about |
| --- | --- | --- |
| Track | Dragging, arrow keys | 0.1 s, so it stays with the hand |
| Step | One click of the magnification drum or filter lever | 0.3 s |
| Glide | Show me, Reset, a click far along a slider | 0.6 s, slow enough to see what moved |

- **The eye is alive:** it blinks every 5 to 10 seconds and jumps a hair every 2 to 5 seconds, as a patient's does (`js/life.js`; timings by eye). "Hold eye still" stops it, it rests during procedures, and it never changes the lamp, the lesson or the caption.
- **Reduced motion:** with `prefers-reduced-motion: reduce`, the drawing goes straight to the new value and the eye holds still.
- **Changing place:** no transition. The panel changes at once and the lamp glides back to its start.
- **Phones:** the current step pins under the view, so the instruction and the thing it changes are both in sight.
