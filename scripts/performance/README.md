# reportshq performance benchmarks

Run `bun run bench` to measure the workload in `workloads.ts`. Results go to
`storage/benchmarks/current.json`; pass a filename to save another run.
`bun run bench:compare base.json current.json` exits nonzero on a regression.
`bun run bench:test` verifies the detector, including an intentional slowdown.

CI runs on pull requests, main pushes, weekly, and manually. It measures both
revisions sequentially on the same runner with the same current workload. PRs
compare the base SHA, pushes the previous SHA, and scheduled/manual runs the
parent commit. There are no production requests, application preloads, secrets,
or persistent databases. ReportsHQ uses an in-memory SQLite fixture.

Each case verifies its result, warms up for 200 ms, then records nine samples
of at least 150 ms each. The median must worsen by more than all three of:
30%, 0.01 ms per operation, and three times the combined median absolute
deviation. This tolerates noise while detecting sustained slowdowns. Missing
or incompatible measurements fail rather than silently passing. Reports and
revision/runtime metadata are retained as CI artifacts for 90 days; the job
summary shows the comparison. Add the Performance benchmarks job to branch
protection if merges must require it.

The initial workload measures a real product computation, not the full app.
Network, browser rendering, production database plans, and other application
paths need separate workloads. Extend `workloads.ts` using deterministic inputs
and output assertions. Keep setup outside the timed operation. A deliberate
workload/schema change must work against the selected base or explicitly update
the comparison policy; never accept a missing baseline as a performance pass.
