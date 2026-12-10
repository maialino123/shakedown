---
title: Hearth, a live 3D site
description: Shakedown explore on a live WebGL landing page and 3D PC builder, with a short film of the run.
sidebar:
  order: 1
---

<video controls preload="metadata" playsinline poster="/shakedown/showcase/hearth-demo-poster.jpg" style="width:100%;border-radius:8px">
  <source src="/shakedown/showcase/hearth-demo.mp4" type="video/mp4" />
  Your browser does not play MP4 video. <a href="/shakedown/showcase/hearth-demo.mp4">Download the film</a> (42 s, 4.6 MB).
</video>

[Hearth](https://hearth-pc-catalog.onrender.com) is a landing page and 3D PC builder from the same author as Shakedown. It has a scroll-driven film rendered in WebGL, a 3D "take the PC apart" viewer and a parts workbench. We ran `/shakedown:shakedown explore` against the deployed site on 2026-12-09 (UTC) with Shakedown 5.1.0 installed as a Claude Code plugin.

## What the run covered

| | |
|---|---|
| Checks | 17, each on two viewports (1280×800 desktop and 390×844 phone), 34 in all |
| Failed | 10 of 34 |
| Findings | 5 confirmed after the separate verifier re-checked them, 3 suspected |
| Evidence | 87 files: screenshots, DOM measurements and probe output |
| Time | 1,375 s (about 23 minutes) |

## Findings

| ID | Status | Finding |
|---|---|---|
| F-2 | Confirmed | A "GeForce RTX 3070" caption is drawn on top of the film frame at both viewports |
| F-3 | Confirmed | Below 768 px the scroll-scrubbed film still runs instead of being replaced by stills |
| F-4 | Confirmed | The link arrow renders as `â†’` on 23 links, because the shipped CSS holds double-encoded UTF-8 |
| F-7 | Confirmed | The catalog error state is unstyled: a 71×21 px default button and no page chrome |
| F-8 | Confirmed | On a phone, the sticky 3D panel hides the replacement controls, including the keyboard-focused "Try replacement" |
| F-1 | Suspected | At 1280×800 the hero headline and both actions start below the fold |
| F-5 | Suspected | The "Build PC" and "Devices" header links open a page headed "PC parts" |
| F-6 | Suspected | The apps page tells visitors to download or install while both controls say "Coming soon" |

The suspected findings depend on product intent, so Shakedown labelled them as hypotheses instead of defects.

Triage by the site's owner: F-3 is intended behaviour. The film is meant to run on every screen size, and the project document that promised stills on narrow screens is out of date. The finding was correct against that document and wrong for the product. None of the findings has been fixed yet; this page reports the run as it happened.

## What is published here

The film and this summary. The full `report.md`, scope lock and evidence stay with the product's private repository, so this case does not yet meet the full format described on the [showcase overview](/shakedown/showcase/). The three finding cards in the film (F-4, F-8, F-2) use the run's own screenshots.

## About the film

The site footage is a real recording of the live page, captured frame by frame in Chrome for Testing. The finding cards are screenshots from the run. The transition shots (light beams, glass panes, amber tags) are generated with Google Flow; the numbers on screen come from the report.

The site's 3D scenes include third-party work, credited in Hearth's [credits file](https://hearth-pc-catalog.onrender.com/film/credits.json), among them:

- "Samsung s24 ultra" by Sketcher, CC BY 4.0, [source](https://sketchfab.com/3d-models/samsung-s24-ultra-b05e35cc5fa540cba52e055b378c28bd)
- "Low Poly Mobile Controller" by AJVFX, CC BY 4.0, [source](https://sketchfab.com/3d-models/low-poly-mobile-controller-b0247b22a0ca46e4b746d1f90805478b)
- "Xbox Inalambric Controller (Black)" by DogexorRexUwU, CC BY 4.0, [source](https://sketchfab.com/3d-models/xbox-inalambric-controller-black-29cc9624894a4f2cae7d2a675044db45)
- "Fan connector socket housings" by DrLex, CC BY 4.0, [source](https://github.com/DrLex0/print3d-fan-header-socket)
- Grand Theft Auto VI screen artwork © Rockstar Games
