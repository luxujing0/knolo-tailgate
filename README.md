# Tailgate

A Knolo pack for agents that need to check a decision after retrieving the rules.

Three crates fit in six slots. At Elm, FILM is due, but PLATE is in the way. Changing lanes just moves the blockage to another stop. Can a verified volume report justify dispatch?

**[Open the interactive puzzle](https://luxujing0.github.io/knolo-tailgate/)** or download [index.html](index.html) and open it offline. Choose **Test this change** to move PLATE's delivery from Forge to Elm. With the same three crates and the same five receipts, one of four layouts now works. Step through the stops or edit the manifest. These are fictional exercises.

![A two-lane van at Elm with PLATE blocking FILM at the rear door](preview.png)

## Run the handoff

Use Node.js 20.20 or newer and npm. From the repository root, install the locked Knolo tools once. All checks after installation run locally.

~~~sh
npm ci --prefix tools --ignore-scripts --no-audit --no-fund
node scripts/check.mjs
~~~

The check runs the tests, compares the page to its sources, mounts the released image in a clean workspace, verifies and cites the redacted receipts, reads the referenced objects over MCP, compares all three answers, then rebuilds the image. Fresh query IDs and timestamps vary. The image and source map must match. Scratch files stay under `.work/`. For dependency-free solver and snapshot checks only, run `node scripts/check.mjs --local`.

| Try a narrower question | Saved output | Reason |
| --- | --- | --- |
| `node scripts/replay.mjs --volume-only` | [withheld](results/volume.json) | The volume screen can reject an overload. It cannot establish access. |
| `node scripts/replay.mjs` | [blocked](results/crossing.json) | INK, FILM and PLATE each need a different lane. There are two. |
| `node scripts/replay.mjs cases/same-drop.json` | [feasible](results/same-drop.json) | INK travels alone. PLATE and FILM leave together, last in first out. |

For a new case, use **Export case** in the page, then run `node scripts/replay.mjs manifest.json`. Stops are zero-indexed in JSON. The page numbers them from one. [Seven fixtures](cases/) cover shared stops, a five-cycle, lane overflow and total overload.

## Check a single source

~~~sh
node tools/node_modules/@knolo/cli/bin/knolo.mjs receipt verify proof/crossing.json --pack proof/skills.v5
node tools/node_modules/@knolo/cli/bin/knolo.mjs receipt cite proof/crossing.json --pack proof/skills.v5
~~~

[Image](proof/skills.v5) · [Query map](proof/index.json) · [Bundle](proof/crossing.json) · [Verify output](proof/crossing.verify.json) · [Cite output](proof/crossing.cite.json)

~~~text
sha256     2e90a71b067089905ac0b66769061ee508a1eaef77f98bfed3f2c5b5bc2f63d0
stateRoot  sha256-6f6c8c67033ebd5d62d4759c90b58f28ffd22d730da92da8f8cc8298765de928
~~~

A receipt checks query integrity against a pinned image. It cannot establish authorship, truth or use of a rule. An agent host can reuse [the coverage check](src/evidence.mjs) and [receiver](scripts/replay.mjs) to bind a role to an expected query, a returned object and a reviewed source file. Trust in the release, policy and mapping remains with the recipient. Tests swap all 20 wrong pairs of otherwise valid receipts and exercise all 32 subsets of the five roles.

## How much does replay catch?

| Screening rule | Cases cleared | Impossible trips cleared |
| --- | ---: | ---: |
| Total capacity | 45,656 | 1,161 |
| Capacity and two-colorable crossing graph | 45,257 | 762 |
| Lane depth, assignment and replay | 44,495 | 0 |

[The test](test/route.test.mjs) enumerates 62,016 cases, all multisets of zero to five trips on six stops at four lane depths. A [separate simulator](test/oracle.mjs) searches loading orders and lane choices without using the graph. It agreed on the enumeration and 4,096 seeded larger cases. These counts describe the test space only. [Totals](results/baseline.json)

The [solver](src/route.mjs) separates strictly interleaved trips. Within a lane the other trips can nest, with farther destinations loaded first at a shared pickup. It flips connected components relative to one another until it finds a feasible layout or exhausts all options. Each candidate must fit at every stop. A successful answer includes a replay. A refusal identifies an overload, an odd cycle or a failed placement for each orientation. The model covers at most eight unit crates, two identical lanes of depth one to four, and two to twelve fixed stops. No temporary removal, weight, securement or road-safety judgments.

## Provenance

Original rules, fixtures, code and illustration under [Apache-2.0](LICENSE). OpenAI Codex produced the implementation, examples, writing and tests, with separate AI review. The user directed the project. Only five project-authored rule files enter the image. No personal memory, transcripts, credentials or customer data. The offline page shows recorded CLI output and reruns the solver in the browser.

Built for [Knolo challenge #294, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) using [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [portable receipts](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [verified answers](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md).
