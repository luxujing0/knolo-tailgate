# Tailgate

**[Recover the scrambled handoff](https://luxujing0.github.io/knolo-tailgate/#recover)** · [Loading puzzle](https://luxujing0.github.io/knolo-tailgate/) · [Download the single offline page](https://github.com/luxujing0/knolo-tailgate/raw/main/index.html)

Five genuine Knolo receipts arrive in the wrong slots. An agent could throw them away and search again. **How many searches does it actually need?**

1. Open [the scrambled handoff](https://luxujing0.github.io/knolo-tailgate/#recover). All five receipts verify against the embedded image. Zero match their assigned questions. The trip stays on hold.
2. Choose **Reassign & verify**. The receiver uses the query and the entire returned excerpt to put each answer back. The same trip now clears, with zero new searches. **Restore original** brings back the exact packet.
3. Choose **Duplicate one**. The crossing rule arrived twice, so lane depth is missing. Rearranging the evidence cannot fill that gap. Use **Save packet** and [one local MCP search](#recover-a-packet) to finish the job.

The [original loading puzzle](https://luxujing0.github.io/knolo-tailgate/) tests a different failure. FILM is due at Elm, but PLATE blocks the door. Changing lanes just moves the blockage to another stop. Choose **Test this change** to deliver PLATE one stop earlier. One of four layouts now works. Step through the stops or edit the manifest. These are fictional exercises.

![A two-lane van at Elm with PLATE blocking FILM at the rear door](preview.png)

## Run the handoff

Use Node.js 20.20 or newer and npm. From the repository root, install the locked Knolo tools once. All checks after installation run locally.

~~~sh
npm ci --prefix tools --ignore-scripts --no-audit --no-fund
node scripts/check.mjs
~~~

The check runs the tests, recompiles the offline page, mounts the released image in a clean workspace, verifies and cites the redacted receipts, reads the referenced objects over MCP, compares all four reports, then rebuilds the image. Fresh query IDs and timestamps vary. The image and source map must match. Scratch files stay under `.work/`. With Node alone, `node scripts/check.mjs --local` runs the solver tests and the embedded verifier against the released files. It skips recompilation of the Knolo runtime, MCP, CLI and image rebuild.

### Recover a packet

~~~sh
node scripts/handoff.mjs --demo shuffle --repair
node scripts/handoff.mjs --demo duplicate --export example.json
node scripts/handoff.mjs example.json --repair
~~~

The first command recovers all five roles from the original bytes. The second writes a duplicate packet to a new file and inspects it without searching. The last command queries only **lane depth** via local MCP. It exports a redacted receipt, runs CLI verify and cite, and checks the referenced text with MCP get. Examine `searches` and `artifacts` in the JSON output. Each repair writes a new directory with the two reports, an audit and `repaired.json`. The input remains unchanged.

**Round trip.** Open the [same route](https://luxujing0.github.io/knolo-tailgate/#recover), choose **Open packet** and load `repaired.json`. Expand **Compare this decision with the command line** and compare `after.json`. A fresh search produces a fresh receipt ID, so compare files from the same run. Packets carry evidence only. For a different route, pass `--manifest manifest.json` and open that same manifest in the page.

<details>
<summary>Packet format and receiver contract</summary>

The packet has two fields. Set `version` to `tailgate-transfer-v1`. Set `slots` to an object keyed by any subset of `summary`, `access`, `crossing`, `depth` and `replay`. Each value is the **original UTF-8 JSON string** of a redacted receipt from this image. Keep the original whitespace for the citation digest. Limits are 128 KiB per file and 16 KiB per receipt.

The [receiver](src/handoff.mjs) trusts the local image, policy, expected queries and object map. A packet cannot supply new rules. Knolo verifies each receipt, then the application checks the principal, decision, pinned image, plan, query, object and complete returned span. One test shortens a valid excerpt by one byte. Core still verifies its integrity, but the receiver refuses to credit the incomplete rule. A receipt ID or timestamp by itself cannot establish who sent it.

First call `inspectTransfer` to get credited rows, moves, duplicates, invalid slots and missing rules. Keep the original. On approval, `repairTransfer` makes a new packet from verified bytes. It prefers correctly placed copies. The page stops there. Only the [CLI with --repair](scripts/handoff.mjs) looks up missing rules. Both receivers verify the result again. Volume is optional for a full decision but can veto an overload on its own.

</details>

### How much work can be reused?

The [exhaustive test](test/handoff-transfer.test.mjs) assigns any of five released receipts to each of five slots. An independent search for the smallest set of replacements agrees on all 3,125 packets. All 120 permutations of five distinct receipts need zero new searches.

| Missing required rules | 0 | 1 | 2 | 3 | 4 |
|---|---:|---:|---:|---:|---:|
| Packets | 360 | 1,560 | 1,080 | 124 | 1 |

That totals **4,096 searches** against 12,500 for fetching all four required rules every time. The enumeration caches the five Core checks. A [separate integration test](test/handoff-cli.mjs) counts actual local search records in zero-, one- and two-search cases. The comparison counts required searches only. It excludes verification, other MCP calls and the optional screen. It makes no claim about production frequency, time or cost.

### Explore the loading rules

| Try a narrower question | Saved output | Reason |
| --- | --- | --- |
| `node scripts/replay.mjs --volume-only` | [withheld](results/volume.json) | The volume screen can reject an overload. It cannot establish access. |
| `node scripts/replay.mjs` | [blocked](results/crossing.json) | INK, FILM and PLATE each need a different lane. There are two. |
| `node scripts/replay.mjs cases/same-drop.json` | [feasible](results/same-drop.json) | INK travels alone. PLATE and FILM leave together, last in first out. |
| `node scripts/replay.mjs cases/same-drop.json --swap` | [withheld](results/swapped.json) | Same trip, five successful verifications. The crossing and depth slots received one another's evidence. |

### Bring your own case

Use **Export case** to save a manifest. **Open manifest** accepts JSON up to 16 KiB, validated against [the same schema as the CLI](src/route.mjs). Stops are zero-indexed in JSON. The page numbers them from one. [Seven fixtures](cases/) cover shared stops, a five-cycle, lane overflow and total overload.

Under **Compare this decision with the command line**, run the displayed command in the repository. Choose **Compare CLI result** and open the UTF-8 output. For a quick comparison on the five-receipt test, select [swapped.json](results/swapped.json). The browser compares the manifest, image pin, credited sources, volume screen and decision, including ordered arrays. Only the CLI reads the source over MCP. Local files stay on your machine.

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

Original rules, fixtures, application code and illustration under [Apache-2.0](LICENSE). OpenAI Codex produced the implementation, examples, writing and tests, with separate AI review. The user directed the project. Only five project-authored rule files enter the image. No personal memory, transcripts, credentials or customer data.

The offline page embeds the exact image and bundles. [The build](scripts/browser.mjs) uses the locked TypeScript compiler to package the published [Knolo Core 6.2.4](NOTICE) receipt verifier. It runs locally on every evidence selection. For the built-in examples the release citation must match. For imported receipts the receiver computes a fresh digest and labels saved examples separately. Check the provenance of the release before trusting its code or rule map.

Built for [Knolo challenge #294, lane 3](https://github.com/HiveForensics-AI/knolo-core/issues/294) using [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md), [portable receipts](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) and [verified answers](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/verified-answer.md).
