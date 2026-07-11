# Home hero design QA

- Source visual truth: `/var/folders/zz/plh2wmr116j7kc0xybjxq9340000gn/T/codex-clipboard-72f48a7f-6b9e-4c65-95aa-247f087e34ac.png`
- Implementation screenshot: `/tmp/buildgraph-home-trace-v4/resources/page@af84b56b135b6b0109c1f9b735251081-1783756212450.jpeg`
- Viewport: desktop Chromium, 1280 × 720 trace capture
- State: authenticated user with a partial 3/8 quote and WARN graph result

## Full-view comparison evidence

The final implementation matches the selected composition: a pale-blue product canvas on the left, a fixed-width quote slot board on the right, floating CPU/GPU artwork above a motherboard scene, a compact two-line promise, and two CTAs. The right panel uses the same 2 × 4 visual slot rhythm, progress summary, and bottom continuation action as the source.

## Focused region comparison evidence

The captured first viewport is focused on the complete hero. Product silhouettes, status markers, slot imagery, headline wrapping, button spacing, panel boundaries, and the eight always-visible part labels are all legible without an additional crop.

## Required fidelity surfaces

- Fonts and typography: the existing Korean sans stack and heavy two-line headline reproduce the source hierarchy without introducing a new font dependency.
- Spacing and layout rhythm: the outer frame, 1fr/420px split, left-centered content, floating right-side artwork, and dense quote panel match the reference proportions.
- Colors and visual tokens: existing ink, commerce blue, pale-blue surfaces, semantic green/amber states, and slate borders remain consistent with the product design system.
- Image quality and asset fidelity: CPU, GPU, motherboard scene, and all eight slot images reuse the repository's production slot-board SVG assets. No CSS drawings or placeholder art were introduced.
- Slot identification: every image has a persistent `CPU`, `메인보드`, `메모리`, `GPU`, `저장장치`, `파워`, `케이스`, or `쿨러` label. Only the image and state marker are muted for unselected parts, so the category name remains readable.
- Copy and content: `견적 · 검증 · AS`, `견적부터 AS까지 책임집니다`, the two primary actions, quote count, total, and continuation action match the selected direction.

## Findings

- No actionable P0, P1, or P2 mismatch remains.
- The reference shows a PASS 6/8 quote while the fixture shows WARN 3/8. Status color, count, progress, and selected slots intentionally reflect live data rather than hardcoded reference values.
- Mock product-image requests below the hero may report expected `example.test` resolution errors. The hero uses local repository assets and produces no asset errors.

## Comparison history

1. Initial pass preserved an extra AI-completion link below the quote action, producing denser action hierarchy than the reference.
2. Removed the extra link and recaptured the same authenticated quote state.
3. Final comparison found no remaining P0/P1/P2 mismatch.
4. Added visible category labels below all eight part images and verified selected and unselected states in Chromium.

## Implementation checklist

- [x] Match the selected desktop hero composition
- [x] Reuse production part artwork
- [x] Preserve working AI and self-quote actions
- [x] Render live progress and all eight slots
- [x] Keep all eight part categories identifiable without relying on image recognition
- [x] Preserve semantic PASS/WARN/FAIL presentation
- [x] Verify production build and the full home test suite

## Follow-up polish

- P3: a future viewport-specific art crop could slightly enlarge the motherboard scene on very wide monitors.

final result: passed
