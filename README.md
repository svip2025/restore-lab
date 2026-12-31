# Restore Lab

**Can an edit disappear even when the last frame is correct?** Type a note, receive a refresh, then acknowledge the write. An implementation that drops the pending edit looks perfect at the end. It was wrong at step two.

Restore Lab pairs a small executable UI model with five Knolo troubleshooting cards. Each card gives a concrete failing prefix, what to observe and a command that reproduces it. The included data and applications are synthetic.

### See it

Download [Restore-Lab.html](Restore-Lab.html) and open it locally. Select **Pending overlay**, choose **edit → refresh → ack**, then toggle **Guarded**. No installation, account or web server is required. To inspect the same state transitions from a terminal, run the following with Node.js.

~~~sh
node src/demo.mjs draft
node src/demo.mjs rollback
node src/demo.mjs rollback cloud:cache
node src/demo.mjs rollback cache:cloud
~~~

The last three runs give UNKNOWN, FAIL and CLEAR. A single observed ordering constraint can resolve the ambiguity. The CLI labels the injected implementation and reports the guarded implementation separately.

| Case | Injected defect | Violating orders | Guarded |
| --- | --- | ---: | ---: |
| draft | A refresh clears a pending edit | 1 / 3 | 0 / 3 |
| rollback | Arrival order replaces revision order | 1 / 2 | 0 / 2 |
| absent | A miss clears a valid result | 1 / 2 | 0 / 2 |
| revisit | A previous visit to the same view is accepted | 2 / 4 | 0 / 4 |
| clear | A valid deletion is ignored | 1 / 1 | 0 / 1 |

The scheduler enumerates every topological order in each fixture. At each step an independent function reconstructs the expected state from history. FAIL means all permitted orders violate the model, CLEAR means none do, and UNKNOWN means the observed constraints still allow both. Counts have no probability weights. The scheduler is bounded to eight distinct events. The fixtures model a single pending edit and assume comparable revisions within one visit. They say nothing about server conflict resolution or the frequency of real incidents.

### Inspect the evidence

From the repository root, with Node.js 24 and npm on Linux, run the commands below.

~~~sh
npm ci --ignore-scripts --no-fund --no-audit
npm test
npm run verify
~~~

Only the dependency install needs network access. Verification compares the demo and cards to the model, replays both saved receipts, rebuilds the V5 image in a temporary home, checks its pins, and mounts the rebuilt image via local stdio MCP. It repeats both searches and checks the content IDs, redaction and CLI results. The read policy grants only query and read on chunks to the reader. Credentials, memory, personal files and transcripts are outside the pack.

| MCP query | Expected card | Saved receipt | CLI output |
| --- | --- | --- | --- |
| revisit epoch | ABA-FENCE | [epoch](proof/epoch.receipt.json) | [verify](proof/epoch.verify.json) · [cite](proof/epoch.cite.json) |
| pending overlay | DRAFT-GUARD | [overlay](proof/overlay.receipt.json) | [verify](proof/overlay.verify.json) · [cite](proof/overlay.cite.json) |

~~~sh
./node_modules/.bin/knolo receipt verify proof/epoch.receipt.json --pack pack/skills.v5
./node_modules/.bin/knolo receipt cite proof/epoch.receipt.json --pack pack/skills.v5
~~~

The receipt checks which bytes were retrieved. Use the executable model to test the example and collect real event ordering before attributing a production defect.

**[Image](pack/skills.v5) · [Pins](pack/pins.json) · [Policy](pack/policy.json)**

~~~text
sha256    9e63e498600a7ea17cc15ca33cce580583ba80c2217f68b33991fab9a17cc63d
stateRoot sha256-a6c5f01660b7de4c637a6fa08a644e0c393a39638c413c9b4255a31b2f92092a
~~~

To add a case, edit src/lab.mjs, the demo order in src/render.mjs and the folder count in src/proof.mjs. Add tests, then run **npm run build** to replace the generated files. Receipt IDs and timestamps change on regeneration. Update documentation if pins change. See the upstream [pack sharing](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/pack-share-mount.md) and [receipt bundle](https://github.com/HiveForensics-AI/knolo-core/blob/main/docs/guides/receipt-bundle.md) guides.

**License** · [Apache-2.0](LICENSE) for the project and its five original synthetic cards. Created with OpenAI Codex. Dependencies retain their own licenses.
