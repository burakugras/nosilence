# 0174: A mosaic behind the greeting on Home

Date: 2026-12-28

Changes ADR 0168, which took the band of pattern off Home, and ADR 0173.

## Context

Home's band of circles went when the page put people first. With the page
calmer (ADR 0173), Burak missed it: the greeting had become the plainest part
of the app. He asked for it back, touching the page's edges, and with another
pattern than the circles.

## Decision

- The greeting stands on a plain ground over a **mosaic**: square tiles with
  quarter and half circles, leaves, rings, triangles and dots. They are the
  shapes of people's own patterns and of the communities' marks.
- It touches the top and both sides of the page, up to the side column.
- The colours are the theme's pattern colours and the accent, so it changes
  with the look. A soft tone comes more often than the others.
- Tiles keep their size; a wide window shows more of them. Three rows, two
  where there is less room.
- The same mosaic for everyone and every time, and it does not move.

The lobby and the sign-in page keep their circles.

## Options considered

Burak saw them as a page to click through.

- **Bars like a voice recording**, moving while friends talk: says something
  about the app, but plainer.
- **Soft waves with a sun**: the calmest, and the least of this app.
- **Rings over rings**: close to the old circles; its thin lines tire the eye
  in the light theme.
- **A choice between them in the settings**: can still come later.

## Consequences

- What is under the greeting starts about 70 pixels lower.
- The mosaic is drawn once, as one path for each colour, so it costs little.
