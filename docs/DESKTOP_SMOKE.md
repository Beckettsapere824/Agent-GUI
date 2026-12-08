# Desktop smoke — what already failed

R1 still needs a **real** AgentPanel window with Cursor ACP. The last attempt before the local sandbox died (Hong Kong **2026-12-08 02:36:45**) did not produce that evidence. Keep `.tools/` gitignored; do not rebuild it.

## What ran

Inside the egsp Docker sandbox (`/projects/egsp/.agent-gui-launch`):

1. A GTK Broadway display started (`broadway.log`: listening on `cursor-home/.cache/broadway6.socket`).
2. `agent-os` was launched against a copied GTK sysroot under `.tools/gui-sysroot`.
3. Every window attempt died in GTK while loading `Adwaita/16x16/status/image-missing.png`: **Unrecognized image file format** (`gdk-pixbuf-error-quark`). Last process log: `.tools/desktop-smoke/app-5.log` at **18:31:03 UTC** (02:31 HKT).
4. `LD_PRELOAD=.tools/gtk-png-compat.so` never attached: the loader looked for `/projects/egsp/.../gtk-png-compat.so` and reported **cannot open shared object file** (`app-4.log`). The `.so` on disk is a local pixbuf stub; it is not a product fix.

Xvfb fakeroot (`xvfb-nonroot.c`) and extra pixbuf probe binaries are the same dead end: they only exist to paper over a sysroot that cannot decode PNG.

## What this is not

- Not Cursor ACP attach, prompt, approval, or restart evidence.
- Not a reason to vendor GTK, Broadway, or Adwaita into this repo.

## What to run next

On a machine that already shows other GTK/WebKit apps:

```sh
./scripts/desktop-host-preflight.sh
# then the packaged or `npm run tauri:dev` host, and attach Cursor ACP from Runtime
```

`desktop-host-preflight.sh` exits 2 when `DISPLAY` and `WAYLAND_DISPLAY` are both empty (the Docker sandbox). A Cursor/WSL session can still print a display and exit 0; that only means a socket exists, not that GTK WebKit will start. Do not point `GDK_PIXBUF_MODULE_FILE` at `.tools/gui-sysroot`.
