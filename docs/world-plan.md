# Portfolio world: Japan and beyond (plan)

Status: plan approved to start on 2026-12-06 ("Ok start and save the plan as doc"). Phase 2 (the rail line = Kafka MVP at `/world` and `/ja/world`) is being built on `feat/world-rail`.

> **"When I'd pick" notes are still drafts**, written for Suvam to rewrite in his own voice. Phase 2 basis badges were confirmed on 2026-12-06: partitions, the consumer group, backpressure, and the 1-vs-3 partitions decision are **Partly mine**; lag, retries, the DLQ, the retries decision, and the delivery decision (he has used both at-least-once with idempotency and exactly-once) are **Experience** ("From my work"). Later-phase tags remain drafts until confirmed. Nothing here is a production metric: the world is a simulation of how the architecture works.

## 1. Why

Suvam asked whether the portfolio has to stay a small Japanese garden, or whether it could open full screen (landscape/portrait aware) and cover more: more of Japan, the whole of Japan, "more and more".

The answer is yes, with one locked rule: **recruiter marketability comes first.** The home page stays recruiter-first (backend depth visible in seconds). The world is an optional deep-dive on its own route, linked from the garden.

## 2. Concept

A full-screen Japan world that the garden opens into. Each place is a system Suvam builds, shown as a simulation. The garden stays as one stop.

Zoom levels match system scale:

| Zoom    | Scene                                  | System scale                            |
| ------- | -------------------------------------- | --------------------------------------- |
| Garden  | The existing karesansui                | One node: partitions in the gravel      |
| Town    | Shibuya crossing, konbini, post office | Services: federation, payments, DLQ     |
| Country | Shinkansen network                     | Cluster: Kafka topic and partitions     |
| World   | Regions (optional, last)               | Multi-region: replication, latency, CAP |

## 3. Places and systems

Basis tags: **Experience** ("From my work") = something Suvam did (Phase 2 confirmed on 2026-12-06; later-phase tags are still drafts); **Partly mine** = some of it is his work; **General** = a known architecture demo, not his production experience.

| Place                               | System                           | What the visitor sees                                                                             | Basis                        |
| ----------------------------------- | -------------------------------- | ------------------------------------------------------------------------------------------------- | ---------------------------- |
| Shinkansen lines 新幹線             | Kafka topic and partitions       | Three parallel lines. Trains with the same key always take the same line, so order holds per key. | Partly mine                  |
| Stations 駅                         | Consumers and a consumer group   | A station crew owns lines. Stop a crew and lines rebalance; with 1 line, the second crew idles.   | Partly mine                  |
| Delays                              | Lag and retries                  | Waiting trains are lag. A failed stop is retried with backoff (Experience: upGrad Kafka).         | Experience                   |
| Platforms                           | Backpressure                     | A full platform pauses fetching from that line.                                                   | Partly mine                  |
| Lost and found / post office 郵便局 | DLQ and replay                   | Messages that keep failing go to the post office; replay sends them back onto their line.         | Experience                   |
| Shibuya crossing 渋谷               | GraphQL Federation join          | Streams from several subgraphs meet in one scramble that answers one query.                       | Experience                   |
| Konbini counter コンビニ            | Payments and idempotency         | A payment slip number is the idempotency key: pay twice and the same receipt comes back.          | Experience (confirm wording) |
| Kyoto garden 庭                     | Existing stop                    | Partitions, consumer group and idempotent MongoDB writes, framed as the garden.                   | Experience                   |
| Vending machines 自販機             | Cache and TTL                    | Machine stock is the cache; the sell-by date is TTL.                                              | General                      |
| Ticket gates 改札                   | Rate limiting                    | Gates admit at a steady rate with a small burst bucket.                                           | General                      |
| Earthquake early warning            | Circuit breaker, fail fast       | Trains brake when a tremor is detected, then probe before resuming.                               | General                      |
| Rail depot 車両基地                 | k8s autoscaling, scale up vs out | Rush hour adds trains (pods); a bigger train is vertical scaling.                                 | Experience (k8s, confirm)    |
| Multi-leg trip booking              | Saga with compensations          | Train, hotel and flight reserved in steps; a failure cancels the earlier ones.                    | General                      |

## 4. Trade-off decision moments

Each moment is a one-line real-world scenario with two options and **no right or wrong answer and no score**. The world shows what each choice does **now** and **a year later** (simulated growth), then a short "When I'd pick" note in decision-record style (context, choice, what would change my mind).

UX rules: non-modal and always skippable; native radio buttons (keyboard and screen reader friendly); results announced politely; reduced motion shows a static before/after; EN and JA strings from one dictionary; every card shows its basis badge.

| #   | Place            | Decision                                    | Basis                     | Phase |
| --- | ---------------- | ------------------------------------------- | ------------------------- | ----- |
| 1   | Shinkansen lines | 1 partition vs 3 partitions                 | Partly mine               | 2     |
| 2   | Station platform | Retry with backoff vs straight to DLQ       | Experience                | 2     |
| 3   | Konbini counter  | At-least-once + idempotency vs exactly-once | Experience                | 2     |
| 4   | Shibuya crossing | Sync join vs async read model from events   | Experience                | 3     |
| 5   | Vending machines | Short vs long cache TTL                     | General                   | 3     |
| 6   | Bank             | Strong vs eventual consistency              | General                   | 3     |
| 7   | Town hall        | Monolith vs microservices                   | Experience                | 3     |
| 8   | Rail depot       | Scale up vs scale out                       | Experience (k8s, confirm) | 3     |

| #   | Option A: now, then a year later                                                             | Option B: now, then a year later                                                                              | When I'd pick (DRAFT, pending Suvam)                                                                |
| --- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| 1   | 1 partition. Now: strict global order, simplest. Later: one consumer caps throughput.        | 3 partitions. Now: parallel, order per key only. Later: changing the key mapping is hard, so plan for growth. | 3, keyed by account or entity, unless true global order is required.                                |
| 2   | Retry. Now: hides short blips. Later: a poison message blocks its partition and lag grows.   | DLQ at once. Now: flow keeps moving. Later: a pile of failures nobody owns or replays.                        | Bounded retries with backoff for transient errors, DLQ for poison, with an owner and a replay tool. |
| 3   | At-least-once + idempotency. Now: simple and fast. Later: portable; duplicates are harmless. | Exactly-once. Now: more setup and latency. Later: the guarantee stops at the Kafka boundary.                  | At-least-once with idempotent writes by default; exactly-once only for Kafka-to-Kafka processing.   |
| 4   | Sync join. Now: fresh and simple. Later: tail latency and coupling.                          | Async read model. Now: fast reads, maybe stale. Later: needs schema discipline and replay.                    | Join for freshness-critical views; a read model when one slow subgraph hurts.                       |
| 5   | Short TTL. Now: fresh. Later: high origin load at peak.                                      | Long TTL. Now: low load. Later: stampede on expiry, surprise staleness.                                       | Short TTL plus jitter for volatile data; long TTL with explicit invalidation for stable data.       |
| 6   | Strong. Now: correct balances. Later: slower, unavailable during a partition.                | Eventual. Now: fast and available. Later: conflicts to merge.                                                 | Strong for money movement, eventual for feeds and notifications.                                    |
| 7   | Monolith. Now: ships fastest. Later: coupled deploys, teams collide.                         | Microservices. Now: ops and network tax. Later: independent scaling and ownership.                            | Modular monolith first; split along team or scaling seams.                                          |
| 8   | Scale up. Now: instant. Later: a ceiling and a single point of failure.                      | Scale out. Now: needs stateless design. Later: elastic and resilient.                                         | Scale out stateless workers; scale up the database first, then partition.                           |

Garden fit (later, after Phase 2): one stone gets a tiny chooser, 3 partitions or 1, which re-rakes the gravel into a single lane, reusing the world's decision engine (about half a day).

## 5. Roles and districts

Visitors can optionally pick a role (for example `?role=sre`) so that role's district comes first. Scope starts with backend, HLD and DB; other roles arrive one district at a time.

**Honesty rule:** areas Suvam has not shipped are framed as general architecture trade-offs with a visible badge. Never claim production AI agents, LangGraph or PostgreSQL experience.

| Role              | District                                    | Decision moments                                                                             | Basis (draft) | Honest framing                                                                                | Phase |
| ----------------- | ------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------- | --------------------------------------------------------------------------------------------- | ----- |
| Backend (default) | Shinkansen, station, post office, konbini   | Partitions 1 vs N; retry vs DLQ; at-least-once + idempotency vs exactly-once                 | Experience    | First person: Kafka retries and DLQs, idempotent writes. No production numbers.               | 2     |
| HLD / architect   | Tokyo: Shibuya, town hall, vending machines | Monolith vs microservices; sync join vs events; cache placement                              | Partly mine   | GraphQL Federation and a monolith split are his; cache placement is general unless confirmed. | 3     |
| DB architect      | Market and bank                             | SQL vs NoSQL; normalize vs denormalize; shard key; indexes vs write cost; strong vs eventual | Partly mine   | MongoDB tuning is his; SQL and PostgreSQL are general architecture, never his experience.     | 3     |
| LLD               | Craftsman workshop (joinery)                | Inheritance vs composition; strategy vs switch; sync vs async interfaces                     | Partly mine   | Daily TypeScript and NestJS; shown as design reasoning.                                       | 4     |
| Frontend          | Shopfront street                            | SSR vs SPA vs islands                                                                        | Partly mine   | This site is Astro islands; React experience.                                                 | 4     |
| DevOps / CI-CD    | Rail depot                                  | Trunk vs feature branches; blue-green vs canary vs rolling; monorepo vs polyrepo             | Partly mine   | Docker, AWS EC2 and k8s are in his stack; rollout strategies stay general.                    | 4     |
| SRE               | Control room                                | SLO tightness vs velocity; alert noise vs coverage                                           | Partly mine   | Monitoring work is his; no numbers beyond the resume.                                         | 4     |
| Data engineering  | Waterworks and dam                          | Batch vs streaming                                                                           | Partly mine   | Event pipelines are his; warehouses and stream engines are general.                           | 4     |
| Security          | Ticket gates and seals                      | Tokens vs sessions; secrets handling                                                         | General       | Badge: general architecture, not my production experience.                                    | 5     |
| QA                | Test track                                  | Unit vs e2e pyramid                                                                          | General       | General architecture only.                                                                    | 5     |
| AI architect      | Akihabara lab                               | RAG vs fine-tune; bigger vs smaller model; evals and guardrails; human in the loop           | General       | Never his work: no production AI agent, no LangGraph.                                         | 5     |
| EM / PM           | Castle town council                         | Build vs buy; tech debt now vs later                                                         | General       | Perspective cards, not a management claim.                                                    | 5     |

## 6. Tech choice

| Option                   | Verdict                                                                                   |
| ------------------------ | ----------------------------------------------------------------------------------------- |
| SVG / DOM + CSS          | UI, labels, the text twin and all controls                                                |
| **Canvas 2D**            | **Main renderer for the world** (no library, fine on mid and old phones, no WebGL needed) |
| Raw WebGL2               | Garden stop only (already shipped)                                                        |
| OGL                      | Optional later for one small 3D cutscene                                                  |
| three.js (WebGLRenderer) | Only if a 3D hero is wanted (about 190 kB min+gzip core)                                  |
| three.js WebGPURenderer  | Not now: about 87% support, third-party tests show higher CPU and a slow WebGL 2 fallback |

Shape:

- `/world` and `/ja/world` are server-rendered articles (headings, an explanation of every system and decision, basis badges). The canvas enhances that text; it is never the only copy.
- One deterministic simulation core drives the canvas, the live text log and the counters.
- The world script is its own lazy chunk, imported only on the world page. The home page gains one small link in the garden caption and no JS.
- Full screen reuses the garden's approach: a fixed full-viewport overlay as the baseline (iPhone allows the Fullscreen API only for video) plus the Fullscreen API where it exists; Esc, the close button and back close it. Orientation is never locked; the scene re-lays out for portrait (lines run top to bottom) and landscape (left to right).
- Accessibility: canvas is `role="img"` with a description; every action is a real button; decisions are native radio groups; a polite live region narrates important events (throttled); `prefers-reduced-motion` shows a still frame that only advances on interaction.
- i18n: one dictionary for EN and JA (です/ます), kanji labels with English glosses, system CJK fonts (no new webfont).
- SEO: unique title and description, canonical, hreflang EN/JA/x-default, sitemap entry, descriptive anchor text from the garden.

## 7. Performance budget (proposed, confirm after measuring Phase 2)

| Budget                         | Target                                                      |
| ------------------------------ | ----------------------------------------------------------- |
| Home page added JS             | 0 KB (only a link in the garden caption)                    |
| World first load               | Up to 120 KB gzipped JS; first district assets up to 400 KB |
| Each extra district            | Up to 150 KB gzipped, lazy                                  |
| Frame rate                     | 60 FPS target, adaptive down to 30; DPR capped at 2         |
| Idle                           | Pause when the tab is hidden or off-screen                  |
| Lighthouse for the world route | Performance 90+, accessibility 100                          |

## 8. Phases

| Phase                 | Scope                                                                                                                                                                   | Rough effort                     | Ships when                                                                  |
| --------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | --------------------------------------------------------------------------- |
| 1. Garden             | Full screen, stronger lag cue, smaller lanterns (merged in garden v5)                                                                                                   | Done                             | Merged                                                                      |
| 2. Rail and Kafka MVP | `/world` + `/ja/world`, text twin, simulation core, Shinkansen = Kafka (key routing, consumer group, lag, retries, backpressure, DLQ + replay), decision moments 1 to 3 | 8 to 12 focused days             | Lighthouse 90+, keyboard and reduced-motion pass, Suvam signs off the notes |
| 3. Town and data      | Shibuya federation, post office replay, konbini, market and bank, depot; moments 4 to 8; roles: backend, HLD, DB; deep links from case studies                          | 10 to 15 focused days            | Stop-or-go gate before more                                                 |
| 4. Role districts     | LLD, frontend, DevOps, SRE, data engineering; optional garden quick-moment                                                                                              | About 1.5 to 2 days per district | One district at a time                                                      |
| 5. Optional           | Security, QA, AI architect, EM/PM; world-map zoom; optional 3D cutscene                                                                                                 | 3 to 5 days roles; 10+ world map | Only if the job search still benefits                                       |

Effort assumes one developer with an AI coding agent, excluding Suvam's time to write his notes and a Japanese review.

## 9. Risks

| Risk                                       | Mitigation                                                                                             |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| Looks like a toy to recruiters             | Home unchanged; the world is a labelled optional deep-dive with full text on the same page.            |
| Scope creep (Bruno Simon took over a year) | Shippable phases and a gate after Phase 3.                                                             |
| Claiming work he has not done              | Basis badge on every card; Suvam signs off each Experience tag; AI, SQL and PostgreSQL always general. |
| Slow on phones                             | Canvas 2D, budgets above, adaptive frame rate, Lighthouse gate.                                        |
| iPhone fullscreen gap                      | Fixed overlay as the baseline.                                                                         |
| Japanese wording and culture               | Native review; generic, respectful scenes; no real brand logos or sacred sites as props.               |
| Inaccessible canvas                        | Same content as real DOM text and controls; reduced-motion mode.                                       |
| Content cost across many roles             | One district at a time; moments of about 20 seconds.                                                   |
| WebGPU and library churn                   | Avoided for now; the simulation is separate from the renderer.                                         |

## 10. References

Links checked on 2026-12-05 (HTTP 200 from the build box unless noted).

Interactive and world portfolios

- Bruno Simon portfolio: https://bruno-simon.com/
- Bruno Simon case study (Awwwards, Mar 2026): https://www.awwwards.com/brunos-portfolio-case-study.html
- folio-2025 source (MIT): https://github.com/brunosimon/folio-2025
- CreativeDevJobs: best Three.js portfolios (2026): https://www.creativedevjobs.com/blog/best-threejs-portfolio-examples-2025
- samsy.ninja: https://samsy.ninja
- Jay Ransijn: https://jayransijn.com
- DappaSol: 3D website examples (Nov 2026): https://dappasol.com/guides/3d-website-examples/

Japan-themed web experiences

- Mini Tokyo 3D: https://minitokyo3d.com (source: https://github.com/nagix/mini-tokyo-3d)
- Misato town (Awwwards): https://www.awwwards.com/inspiration/misato-town-2d-illustrations-into-3d-using-webgl
- Nakameguro Koukashita (Awwwards): https://www.awwwards.com/sites/nakameguro-koukashita

System-design visualisations

- Kafka Flow: https://kafka-flow.com/
- Kafka Playground: https://dev48v.github.io/kafka-playground/
- Rehan Akbar's Kafka consumer group lab: https://www.rehanakbar.dev/labs/kafka-consumer-groups
- Kafka rebalancing lab: https://thetechintuition.com/interactive/kafka-rebalancing
- System Design Atlas, Kafka consumers: https://systemdesignatlas.dev/simulators/kafka-consumers
- Stability Sim: https://github.com/marcbrooker/stability-sim
- Circuit breaker and token bucket demo: https://circuit-breaker-token-bucket-demo.vercel.app/

Trade-off and decision UIs

- CAP Theorem Explorer: https://dmccreary.github.io/atam/sims/cap-theorem-explorer/
- CAP ATM simulation: https://arch-essence.com/simulations/cap-atm.html
- CAP Partition Choice Lab: https://completesystemdesign.dev/simulators/cap-theorem-partition-choice
- Smart Decisions (CMU SEI): https://smartdecisionsgame.com/
- Architecture Pattern Match: https://johnmunn.tech/interactive/architecture-patterns-game
- Incident Commander: https://incidentist.io/incident-commander
- P1 The Experience: https://p1theexperience.com/
- Own On-Call (VictorOps): https://devopsgame.victorops.com/
- Uptime Monitor: https://bnap.dev/games/uptime-monitor
- Architecture Decision Records: https://adr.github.io/

Rendering, platform and accessibility

- three.js WebGPURenderer manual: https://threejs.org/manual/pages/webgpurenderer
- Utsubo WebGPU migration guide (Sep 2026): https://www.utsubo.com/blog/webgpu-threejs-migration-guide
- Encrypted Cat Games: why we stayed on WebGL (Oct 2026): https://encryptedcatgames.com/devlog/destruction-cars-why-we-stayed-on-webgl/
- 3D Asset: WebGPURenderer vs WebGLRenderer benchmark (r187): https://3d-asset.com/guides/threejs-webgpurenderer-vs-webglrenderer-benchmark/
- three bundle size: https://bundlecheck.dev/package/three
- OGL: https://github.com/oframe/ogl
- WebKit bug 310661 (iPhone fullscreen): https://bugs.webkit.org/show_bug.cgi?id=310661
- caniuse: Fullscreen API: https://caniuse.com/fullscreen
- MDN: ScreenOrientation.lock(): https://developer.mozilla.org/en-US/docs/Web/API/ScreenOrientation/lock
- Astro client directives: https://docs.astro.build/en/reference/directives-reference/
- WCAG 2.2, text alternatives: https://www.w3.org/WAI/WCAG22/Understanding/text-alternatives.html

Hiring views

- ShowProof: how recruiters read developer portfolios: https://showproof.io/guides/how-recruiters-read-developer-portfolios/
- Cotomu (JA): engineer portfolio review: https://recruit.cotomu.jp/blog/engineer-portfolio-review
- LAPRAS NOTE (JA): https://note.lapras.com/interview/portfolio-hiring-01/
- Profy survey of hiring managers (2022): https://profy.dev/article/portfolio-websites-survey (did not open from the box on 2026-12-05)
