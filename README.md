# Franken14.github.io — Jugnu Gill Portfolio

Personal engineering portfolio for **Jugnu Gill**, built with **Astro 5**, **Tailwind CSS v4**, and **React interactive islands**, deployed to GitHub Pages at `https://franken14.github.io`.

## Highlights

- **Charcoal Obsidian + Graphite Slate + Telemetry Teal & Action Orange** dual-accent palette with flicker-free Dark/Light theme toggle.
- **Scannable Home Flow**: Hero + Telemetry Snapshot, Featured Systems, HCL Software Experience, Skills Matrix, Education & Achievements, and Copy-Email Contact.
- **Project Deep-Dives (`/projects/*`)**:
  - **Distributed Rate Limiter** — Custom SVG architecture diagram, Engineering Journal trade-offs, `hey` benchmarks (`48,402 RPS`, `8.9ms p99`), and an interactive **Token Bucket + `gobreaker` Circuit Breaker Simulator**.
  - **Stateful Incident Triage & Runbook Agent** — Custom SVG 3-layer diagram, Architectural Decision Matrix, and an interactive **LangGraph + Hybrid RRF + HITL Pipeline Explorer**.

## Local Development

```bash
npm install
npm run dev       # http://localhost:4321
npm run check     # TypeScript & Astro checks
npm run build     # Static output -> dist/
```

## Deploy to GitHub Pages

1. Create a public GitHub repository named `Franken14/Franken14.github.io`.
2. Push this repository to `main`:
   ```bash
   git remote add origin git@github.com:Franken14/Franken14.github.io.git
   git push -u origin main
   ```
3. In GitHub: **Settings → Pages → Build and deployment → Source → GitHub Actions**.
4. Every push to `main` automatically builds and publishes to `https://franken14.github.io`.
