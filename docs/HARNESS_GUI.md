# Harness GUI

The Harness Tasks view edits the same `feature_list.json` and `progress.md` files used by the agent harness.

## Feature editing

- **Add feature** opens an editor for ID, title, priority, status, dependencies, definition of done, notes, and evidence when status is `done`.
- **Edit feature** loads the selected feature and preserves unknown JSON fields.
- IDs must be unique and contain only letters, numbers, dots, underscores, or hyphens. Priorities are non-negative integers.
- Dependencies must name existing feature IDs and cannot name the feature itself.
- A `done` feature requires non-empty evidence. Existing evidence is retained when editing other fields.
- At most one feature may be `in_progress`. Creating another active feature or switching another feature to active while one exists is rejected; the existing **In progress** button intentionally demotes the previous active feature to `todo`.
- Every save serializes the existing contract and reads both files back to verify the round-trip. Progress `Current` and `Recent` are updated through the existing progress-document helpers.

## External changes

The store keeps a `HarnessSnapshot` with a monotonically increasing `revision`, FNV-1a `contentHash` values, the exact feature/progress text, and the read source.

- **Check disk** compares both current files with the snapshot without replacing the open view.
- A detected change shows the changed filenames and offers **Reload**, **Keep mine**, and **View diff**.
- **Reload** reads the external version and establishes a new baseline.
- **Keep mine** preserves the open view and advances the baseline to the observed disk version. The next explicit save writes the open version.
- **View diff** displays side-by-side text for the baseline and external version.
- Saving first checks for external changes. A detected conflict blocks every write until the user chooses Reload or Keep mine. There is no automatic overwrite or post-save reload.
- The palette's **Reload harness files** action runs the same external-change check.

The two-file write uses the existing platform abstraction. A platform-level atomic two-file transaction is still a follow-up if required.

## Shared actions

`src/desktop/actionRegistry.ts` provides `registerAction`, `unregisterAction`, and `getRegisteredActions`. `ensureHarnessActions()` idempotently registers the verbs shared by the command palette and future voice integration.

| Action | ID | Behavior |
| --- | --- | --- |
| New harness feature | `harness-new-feature` | Opens Harness, then dispatches `agent-gui:new-feature` after the view can mount |
| Reload harness files | `harness-reload` | Opens Harness and checks for external changes |
| Initialize harness | `harness-init` | Dispatches `agent-gui:run-command` with `{ command: "init", cwd }` |
| Audit harness | `harness-audit` | Dispatches `agent-gui:run-command` with `{ command: "audit", cwd }` |
| Start handoff | `harness-handoff` | Opens Runtime and starts the existing handoff session |
| Approve | `approval-approve` | Dispatches `agent-gui:approval` with `{ decision: "approve" }` and resolves the existing approval queue |
| Reject | `approval-reject` | Dispatches `agent-gui:approval` with `{ decision: "reject" }` and resolves the existing approval queue |
| Attach Cursor | `cursor-attach` | Dispatches `agent-gui:cursor-attach` |
| Stop active session | `session-stop` | Calls the existing session store's `stopActive()` |

`builtinPalettePlugins` contributes the registered list as **Harness** and retains the existing Windows, Layouts, Profiles, Attach, Runtime, and Project plugins. Command runners remain owned by the parent UI and listen for the documented events.

## Verification

```sh
npx vitest run tests/harness-gui.test.ts
npx tsc -b --pretty false
```

The focused tests cover feature validation and field round-trips, the active-feature invariant, dependency errors, evidence handling, store write verification, external-change detection and resolution, event payloads, registry idempotence, and preservation of existing palette actions. The Tasks layout stacks the feature list and detail pane below 640px and uses a side-by-side diff at larger widths.

Latest verification:

- `GOMAXPROCS=2 GOGC=50 npx vitest run tests/harness-gui.test.ts --maxWorkers=1 --minWorkers=1 --pool=forks --poolOptions.forks.singleFork`: **11 tests passed**.
- `npx tsc -b --pretty false`: **exit 0** after concurrent voice/runtime edits settled.

Playwright covers the web shell at 1440px and 720px (`npm run test:e2e`). That is not a Tauri window. Headless GTK/Broadway against `.tools/gui-sysroot` dies on pixbuf PNG load (`docs/DESKTOP_SMOKE.md`); live Cursor ACP still needs a host with a real display (`./scripts/desktop-host-preflight.sh`). Constraining esbuild/Vitest to one worker avoids intermittent `pthread_create: Resource temporarily unavailable`.
