# seanleels.com

Personal site for Sean L.S. Lee, medical student at USC Keck School of Medicine. Static HTML served by GitHub Pages at [seanleels.com](https://seanleels.com).

## What's here

| Path | What it is |
| --- | --- |
| `index.html` | The main site: about, projects, publications, research, contact |
| `images/` | Headshot (`headshot.jpg` / `.webp`) and the link-preview card (`og-card.jpg`) |
| `files/Sean-Lee-CV.pdf` | Downloadable CV |
| `antibiotics/` | Antibiotic Stewardship Tool, the empiric regimen reference, served at [seanleels.com/antibiotics/](https://seanleels.com/antibiotics/). Regimens are in `data.js`, allergy and risk-factor rules in `rules.js` |
| `scores/` | Internal Medicine Scoring Calculator, served at [seanleels.com/scores/](https://seanleels.com/scores/). Score definitions are in `data.js` |
| `tools/` | Shared design files for the two clinical tools (`DESIGN.md`, `tokens.css`, `tools.css`), plus redirects from the old `tools/*.html` addresses |
| `eye-atlas/` | Eye Atlas, the anatomy-to-pathology study tool. The canonical address is [atlas.seanleels.com](https://atlas.seanleels.com); the copy at `seanleels.com/eye-atlas/` redirects there. Condition cards are in `data/` (one file per structure), the design system in `DESIGN.md` and `tokens.css`, figure rules in `DRAWING-RULES.md`, and the card format in `CARD-SCHEMA.md` |
| `reads/` | Second Look, paper appraisals. The canonical address is [reads.seanleels.com](https://reads.seanleels.com) (Vercel, root directory `reads`); each appraisal lives in its own folder, e.g. `reads/protocol-s/` |
| `case/` | Ophtho Case of the Day, a daily diagnosis game, served at [seanleels.com/case/](https://seanleels.com/case/). Cases and game logic are in `case/game.js`; it is `noindex` and out of `sitemap.xml` while in beta |
| `slitlamp/` | Slit Lamp Simulator, served at [seanleels.com/slitlamp/](https://seanleels.com/slitlamp/). The optics model is `slitlamp/js/optics.js` (tests: `node --test slitlamp/tests/*.test.js`; the browser ones need Playwright), the 3D lamp is `slitlamp/js/lamp3d.js` with its levers in `slitlamp/js/levers.js` (three.js is a local copy in `slitlamp/vendor/`, MIT), lessons are in `slitlamp/lessons/`, cases in `slitlamp/cases/cases.json`, disease signs in `slitlamp/js/findings/`, procedures in `slitlamp/js/procedures/`. Every medical claim carries a source or sits in an `unsourced` list. A clinician has not reviewed it yet. It is `noindex` and out of `sitemap.xml` while a work in progress |
| `phrases/` | Look Here, an eye exam phrase card in Spanish, Mandarin and Cantonese, served at [seanleels.com/phrases/](https://seanleels.com/phrases/). The phrases are in `phrases/index.html` itself (no data file); recordings go in `phrases/audio/`. It is `noindex` and out of `sitemap.xml` while a work in progress |
| `beforeyoupageophtho/` | Before You Page Ophtho, the pre-consult worksheet, served at [seanleels.com/beforeyoupageophtho/](https://seanleels.com/beforeyoupageophtho/). `beforeyoupageophto/` redirects to it |
| `dashboard/` | Private personal trackers (study, research, gym, piano). Not linked from the site, marked `noindex`, and meant to sit behind Cloudflare Access. Logged data lives in the browser's localStorage, not in this repo |
| `robots.txt`, `sitemap.xml` | Search engine hints |
| `CNAME` | Custom domain for GitHub Pages |

## Editing

Everything is plain HTML, CSS, and JavaScript with no build step. Edit a file, commit to `main`, and GitHub Pages publishes it within a minute or two.

When updating content, keep the class year, publications, and dates consistent with the CV PDF.
