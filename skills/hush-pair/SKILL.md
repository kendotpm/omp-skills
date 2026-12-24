---
name: hush-pair
description: Pair a disposable HushReview Android simulator with its Windows review companion over Tailscale, without putting a pairing code in chat. Use for an authorized Hush simulator pairing or re-pair, not a real device or an ordinary reconnect.
---

# Hush simulator pairing

Install this directory on both machines under `~/.omp/agent/skills/hush-pair`. Run scripts from this directory with Node 24. Check `node --test trial.test.mjs`. Installation alone starts nothing.

Use only a disposable synthetic session and an isolated HushReview AVD. If the reader already opens, stop. Never clear a key, unpair, replace a live service, or create a second session to run this. The resulting registration persists beyond the two-minute ticket.

## Prepare without issuing a ticket

1. Windows: confirm the stock review companion is running with its usual peer-pinned TLS on port 17845, localhost certificate, synthetic PCM queue and no memory consent. Record registration and work receipt counts. Preserve the selected session, device database, review TLS and queue. Make a disposable source copy without hard links. Run `node stage.mjs <absolute-path-to-copy/windows>` and `node --check <absolute-path-to-copy/windows>/companion.mjs`. Stop on a version mismatch. Do not edit the installed skill or stock source.
2. Mac: use the existing review transport and verify the untouched first slot, zero with five blanks, on the 1080×2340 emulator. Set these environment variables locally, never in the public repo:
   - `ADB` (absolute path if not on PATH), `REVIEW_SERIAL` (`emulator-` plus port), `REVIEW_PACKAGE` (Android host ID), `REVIEW_APP` (installed Hush ID ending in `.preview`), `REVIEW_SHA256` (approved preview package digest).
   - `REVIEW_HOST` (Windows Tailscale IPv4), `REVIEW_CA` (public review CA file), `REVIEW_CA_SHA256` (independently verified file digest).
   - `PICKER_SHA256` (trusted empty-picker digest). For a new layout, first verify the blank state and touchpad geometry. Only before issuance, calculate the reference with `"$ADB" -s "$REVIEW_SERIAL" exec-out screencap | node -e 'const b=require("node:fs").readFileSync(0);if(b.length!==16+1080*2340*4)process.exit(1);console.log(require("node:crypto").createHash("sha256").update(b.subarray(16+302*4320,16+830*4320)).digest("hex"))'`. Never calibrate against a partially entered code.
3. Mac: run `node mac.mjs` with stdin held open. The helper validates stock TLS and the picker, then prints only a temporary **public** key. Send that key to the Windows operator through an authenticated channel. Keep the process alive. Both sides expire after ten minutes.

## Pair once and restore stock

1. Windows: verify the Mac peer and key. Stop only the disposable review companion and wait for its lease to release. Launch the staged copy with the same review configuration (`HUSH_BIND` Windows tailnet IP, `HUSH_PEER` Mac tailnet IP, `HUSH_DNS=localhost`, `HUSH_REVIEW_PCM` set) plus `HUSH_RELAY_PUBLIC` set to the public key for that process only. Confirm the listener belongs to it. Do not manually issue a ticket.
2. Mac: once Windows confirms readiness, reopen the preview at the empty picker. Type `PAIR` and Enter into the waiting helper. Leave the simulator alone. No screenshots, tracing, clipboard, logs or manual API claims during entry. A signed one-use claim obtains the normal ticket; the helper sends ordinary swipe and tap gestures. Input completion alone is not success.
3. Windows: verify one additional device and unchanged work receipts. On success **or failure**, stop the overlay, remove its process setting, restore stock with the same session and database, and discard the disposable copy. On failure stop rather than replaying gestures; let any ticket expire. Never share digits or private keys.
4. Mac: after stock is ready, cold-open the app without clearing data. Confirm the same synthetic reader and bookmark without another code. Report the result and any mismatch; capture only a sanitized reader after successful registration.
