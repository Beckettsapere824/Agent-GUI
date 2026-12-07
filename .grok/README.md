# .grok / agent harness

This folder is the **operating harness** notes. It is not a Grok Bot manifest and it does not call the xAI API.

The product Grok path (a graph agent node + optional Responses API turn) is documented in [`docs/GROK.md`](../docs/GROK.md).

Root harness files + `docs/` + `tools/assert_no_stub.sh` are the **persistent operating harness** for AgentPanel.

Pattern source: [agent-harness](https://github.com/Beckettsapere824/agent-harness) (read-only when transplanting).

| File | Purpose |
|------|---------|
| `../AGENT.md` | Operating contract |
| `../MEMORY.md` | Status / log |
| `../feature_list.json` | Scope + evidence |
| `../progress.md` | Continuity (**Next exact**) |
| `../session-handoff.md` | Handoff |
| `../runs.md` | Duration log |
| `../docs/HARNESS_LESSONS.md` | Failure ledger |
| `../init.sh` | Startup + `npm run build` |
