# Home hero design QA

- Source visual truth: `/var/folders/zz/plh2wmr116j7kc0xybjxq9340000gn/T/codex-clipboard-aaea5edc-3fcd-445a-b08b-4425b5a2d125.png`
- Implementation screenshot: `/tmp/buildgraph-home-trace-v5/resources/page@2d4c86b9decb08bbac58952c9eb7410e-1783757457181.jpeg`
- Side-by-side comparison: `/tmp/buildgraph-home-hero-comparison-v5.jpg`
- Viewport: desktop Chromium, 1280 × 720 trace capture
- State: authenticated user with a partial 3/8 quote and WARN graph result

## Full-view comparison evidence

The final implementation matches the newly selected left-side composition: a pale-blue canvas, compact service badge, two-line promise, one-line explanation, three connected process controls, and two CTAs. The former CPU/GPU/motherboard artwork has been removed from the hero.

## Focused region comparison evidence

The side-by-side comparison isolates the reference and the rendered hero at matching visual scale. Headline wrapping, process order, icon treatment, button hierarchy, and vertical spacing are clearly readable; no additional detail crop is required.

## Required fidelity surfaces

- Fonts and typography: the existing Korean sans stack and heavy two-line headline reproduce the source hierarchy without introducing a new font dependency.
- Spacing and layout rhythm: the outer frame and 1fr/420px split remain product-consistent while the left content follows the reference's compact vertical sequence and connected horizontal process flow.
- Colors and visual tokens: existing ink, commerce blue, pale-blue surfaces, semantic green/amber states, and slate borders remain consistent with the product design system.
- Image quality and asset fidelity: the selected reference contains no decorative product imagery, so the hero artwork was removed. Existing repository SVGs remain limited to the quote-slot panel.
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
5. Replaced the decorative hero artwork with the selected three-step flow and confirmed desktop and 390px mobile behavior.

## Implementation checklist

- [x] Match the selected desktop hero composition
- [x] Replace decorative hero artwork with the selected process flow
- [x] Preserve working AI and self-quote actions
- [x] Render live progress and all eight slots
- [x] Keep all eight part categories identifiable without relying on image recognition
- [x] Preserve semantic PASS/WARN/FAIL presentation
- [x] Verify production build and the full home test suite

## Follow-up polish

- P3: a future viewport-specific art crop could slightly enlarge the motherboard scene on very wide monitors.

final result: passed
