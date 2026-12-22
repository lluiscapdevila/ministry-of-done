# Default journey implementation evidence

Baseline: `S33`, 2026-12-07. Scope: the approved three-screen journey, all twelve primitives exercised in one default case, existing capabilities retained, local commits only. The [design](design/default-journey.md) describes the sequence, authority boundaries and SDK adaptations.

## Evidence and limits

The shared versioned scenario runs real PostgreSQL, the pinned Inngest SDK/Dev Server and Chromium. It requires a native waiting notice and signature listener before signing, restarts the worker and reloads the browser, then verifies one completion, twelve proof predicates, native cancellation and both objective score acknowledgements targeting the original experiment run. Desktop arrival/signature/completion and mobile screenshots were inspected. The main path passed in 68.8 seconds including setup, worker restart and screenshot/assertion overhead; this is not a production latency claim.

A second scenario exercises lost signature transport, withdrawal and private evidence; it passed in 61.1 seconds and explicitly withholds the wait-for-event proof when that signal is absent. A third cancels the original workflow after all four stamp effects persist, starts a fresh recovery run and verifies completion without redoing those effects. The latter passed in 62.3 seconds including setup/cleanup. Native failure diagnostics exposed and drove fixes for early timer wakeups, replayed stamp work, and SDK parallel discovery/race behavior. No mock progress counter earns a primitive badge.

Additional pure regressions reject missing/truncated evidence, overlapping queues, wrong priority order, duplicate batch members and feedback substituted for an objective score. UI tests cover readiness gating, settled failed explanations and bounded evidence polling. Existing browser scenarios now explicitly choose their original standard profile, preserving their coverage rather than silently testing a different default.

The initial failed native attempts are retained under ignored `.local/journey-*` logs. Earlier aggregate candidates exposed legacy test assumptions about the default profile and asynchronous dialog focus restoration; those helpers were corrected without weakening assertions. Cloud execution, public deployment, live model quality and provider behavior remain unverified and outside this authorized slice.

## Engineering scores

Fixed rubric v1 is unchanged. Scores describe the implemented local scope, not architectural perfection or contest placement.

| Dimension | Before | After | Evidence and remaining gap |
|---|---:|---:|---|
| Code complexity/manageability | **10/10** | **10/10** | Cohesive workflow, proof and presentation modules; strict boundary contracts; runtime maximum remains 15, scripts 13, with no functions above 15. New capabilities add code; no LOC reduction is claimed. |
| Overall architecture | **10/10** | **10/10** | Transactional state remains authoritative; native execution is observed separately; version/scenario ownership, idempotent work, terminal guards and recovery are preserved. |
| Software engineering standards | **9/10** | **9/10** | Native/browser failure regressions and additive migration/package coverage. Remote CI and public acceptance remain open. |
| Agentic AI engineering readiness | **8/10** | **8/10** | Validated fixture explanations, native experiments and original-run objective score attribution. Fixture success does not establish live model quality or Cloud aggregation. |

## Reproduction

Use the pinned Node 22.23.5/pnpm 9.15.0 toolchain. `pnpm check:journey` (also `pnpm demo:journey`) runs the new scenarios; `pnpm check` includes them and every previous local tier. `pnpm metrics:complexity` uses the unchanged metric. Generated logs, screenshots, traces, score wire receipts and database observations stay under ignored `.local/`; none are published.

Fresh archive `S48` passed frozen installation and the complete aggregate gate in **896.5 seconds: 190 tests/scenarios, zero failures or skips** (179 Node tests and 11 native compatibility scenarios, with static checks separately passing). This includes all three journey scenarios, legacy browser/native/database coverage, local Connect, dump/restore and the standalone seven-migration package. Final amendments change Markdown only.

The exact tested source archive, logs, native traces, score wire receipts, screenshots and measurements are retained under ignored `.local/journey-verified-S48/`. All three desktop screens and the mobile render were inspected. The verified standalone package was relocated to `.local/release-app`, preserving the previous package; all 191 manifest hashes and 942 internal dependency links were checked after relocation. The temporary checkout was removed, all 109 recorded service ports are closed and no verification process remains. Docker was not rerun for this slice; prior container evidence is not relabeled as validation of this code.

## LOC and complexity

Same physical TS/MJS/SQL/HTML/CSS inventory as earlier reports; whitespace/comments included, docs/config/builds/generated evidence excluded. The unchanged 60-line SVG is separate. Baseline source was remeasured from a Git archive with the unchanged metric.

| Scope | Before | After | Change |
|---|---:|---:|---:|
| Runtime | 6,638 | 8,239 | +1,601 |
| Scripts | 3,622 | 3,808 | +186 |
| Tests | 4,746 | 5,101 | +355 |
| Shared probes/scenario definitions | 828 | 836 | +8 |
| SQL | 333 | 351 | +18 |
| **Total** | **16,167** | **18,335** | **+2,168** |

Runtime: 67→80 TS files, 486→647 functions, max 15→15. All source including probes: 75→89 files, 537→698 functions, max 15→15. Scripts: 33→34 TS files, 416→438 functions, max 13→13. All scopes have zero functions above 15. This slice adds runtime demonstrations and observable proof, so it increases LOC; maintainability is supported by explicit modules and regression seams rather than a reduction claim.
