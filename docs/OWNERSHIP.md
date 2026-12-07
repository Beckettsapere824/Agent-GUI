# N-agent ownership

R5 extends the existing handoff card and `session-handoff.md` format. The graph workspace and runtime mounting stay outside this module; the parent surface supplies graph nodes and mounts `OwnershipPanel`.

## Data model

`src/agent/handoffModel.ts` adds optional `owners`, `queuedNodeIds`, `history`, and `updatedAt` fields to `HandoffCard`. Existing card fields and two-agent graph behavior remain source-compatible.

- `OwnershipState` is the canonical persisted value: `ownerNodeId`, `queuedNodeIds`, `history`, `updatedAt`.
- `OwnershipHistoryEntry` records `fromNodeId`, `toNodeId`, `action`, `summary`, `at`, and a stable `id`.
- Actions are `queued`, `delegated`, `rejected`, `cancelled`, or `completed`; foreign records using `complete` are accepted for compatibility.
- `normalizeOwnership(value)` removes duplicate/empty queue entries and removes the current owner from the queue.
- `ownershipSnapshot(state)` adds `owners`, `queue`, and `currentOwner` aliases.
- `ownershipFromCard(card)` and `ownershipCardFields(state)` convert between cards and persisted state.

Extended accepted cards stamp their owner and sender without clearing queued or unrelated agents. Extended rejected/cancelled cards leave graph ownership untouched. Legacy reject/cancel preserve the old test contract by clearing only the exact matching sender/receiver stamps; unrelated agent stamps are preserved.

## Store API

Import `useOwnershipStore` from `src/store/ownershipStore.ts`.

```ts
const store = useOwnershipStore.getState();
store.enqueue("agent-c");
store.delegate("agent-b", "agent-c");
store.reject("agent-b");
store.cancel("agent-b");
store.complete("agent-b");
store.transition("delegate", "agent-c", "agent-b");
store.currentOwner();
store.queue();
store.snapshot();
```

`enqueue`, `delegate`, `reject`, `cancel`, `complete`, and `transition` return `OwnershipResult`:

```ts
{ ok: true; ownership: OwnershipState }
{ ok: false; error: string }
```

Validation rejects empty ids, duplicate queue entries, self-delegation, and delegation by a non-owner. Reject/cancel record history while preserving owner and queue. Complete records history and advances to the first queued agent.

Additional methods:

- `replaceOwnership(state)` hydrates state without writing.
- `resetOwnership()` clears state.
- `loadFromSessionHandoff(markdown)` migrates and loads persisted ownership.
- `persist()` writes the current state and waits for the serialized file write.
- `persistFromCard(card)` hydrates an accepted card, or leaves local ownership unchanged for reject/cancel, then persists through the session document.

Mutations update state synchronously and schedule a serialized `session-handoff.md` write. Call `await store.persist()` when a caller must wait for earlier queued writes. `persistenceError` reports a failed background write.

## Markdown persistence

`AgentHandoffState` in `src/harness/sessionHandoffDoc.ts` gains optional `ownership`. `patchSessionHandoff` writes:

```md
## Ownership

- **Current owner:** agent-b
- **Queue:** ["agent-c"]
- **History:** [{"id":"event-1","fromNodeId":"agent-a","toNodeId":"agent-b","action":"delegated","summary":"Build it","at":"2026-12-07T09:00:00.000Z"}]
- **Updated:** 2026-12-07T09:00:00.000Z
```

`parseSessionHandoff` restores `handoff.ownership` and all existing handoff fields and steps. Its return shape stays unchanged for old files. `loadFromSessionHandoff` migrates old accepted files without `## Ownership` to an owner-only state with an empty queue and history. `Timing`, `Resume checklist`, `Known failure modes`, `Agent handoff`, and `Step log` remain intact.

## Panel API

`src/graph/OwnershipPanel.tsx` exports:

```tsx
<OwnershipPanel
  getNodeLabel={(id) => nodeLabelById[id] ?? id}
  showActions
  className="max-w-3xl"
/>
```

The panel reads the ownership store, shows current owner, ordered queue, newest-first history, and persistence errors. `showActions` defaults to `false`; enabling it adds delegate/reject/cancel/complete controls. Layout is responsive and uses the existing dark theme. The parent owns mounting and graph synchronization.

## Parent integration

1. On startup or file reload, read `session-handoff.md` through the existing platform API and call `loadFromSessionHandoff(text)`.
2. Build card compatibility fields with `ownershipCardFields(store.ownership)` and pass the card through the existing handoff commit path.
3. After any graph-derived delegation, update graph ownership with `applyHandoffToGraph` using a card carrying those optional fields. Queued and unrelated agents retain their stamps.
4. Mount `OwnershipPanel` in the parent workspace. Provide `getNodeLabel` from the graph and set `showActions` when controls are desired. Subscribe to `useOwnershipStore((state) => state.ownership)` to synchronize graph stamps after panel actions.
5. The store persists through the existing session-handoff document; no additional file, package, project-store, runtime, or Desktop change is required.

## Verification

Focused commands used in this change:

```sh
GOMAXPROCS=1 npx vitest run tests/ownership.test.ts --pool=threads --poolOptions.threads.singleThread --reporter=dot
GOMAXPROCS=1 npx vitest run tests/trace.test.ts --pool=threads --poolOptions.threads.singleThread --reporter=dot
npx tsc --noEmit --pretty false
```

The ownership suite passes 8 tests and the existing trace/handoff suite passes 11 tests. Repository-wide `tsc` still reports pre-existing errors in `src/agent/CursorSession.ts` and `src/voice/useVoiceInput.ts`; the R5 files typecheck cleanly. `OwnershipPanel` is ready for parent mounting and has not been browser-driven in this isolated task because no workspace route mounts it.
