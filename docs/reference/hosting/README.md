# Hosting

Technical reference for static PWA hosting and COOP/COEP cross-origin isolation requirements (baseline 2026-11-30).

## Decision

- **Stay on Vercel Hobby for non-commercial open-source hosting.** Keep a migration plan ready for Cloudflare Workers with static assets (not Cloudflare Pages).
- **Triggers to migrate or upgrade:** any commercial use (selling, payments, ads, paid hosting work), monthly data transfer approaching the Hobby limit (~70 GB of the 100 GB allowance), or platform availability changes.
- **Asset size guard:** keep individual static assets (such as the OCCT WASM bundle, measured at ~21.9 MiB) under 25 MiB per file so Cloudflare Workers remains a clean drop-in option.

## Rationale

- Moving prematurely adds migration cost without functional gain: `COOP` (`same-origin`), `COEP` (`require-corp`), `CORP` (`same-origin`), `.wasm` MIME types, preview deploys, `/spike` isolation verification, and offline checks would all need re-verification.
- Both hosts support the required isolation headers identically; keeping headers strict preserves compatibility for future threaded WASM builds.

## Sources

- App hosting headers: `app/vercel.json`
- Hosting architecture: [ARCHITECTURE.md](../../../ARCHITECTURE.md) §8
