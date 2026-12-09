# Touch ID spike: can Electron sign answers?

This was run on macOS with Electron 38.8.6 (Chromium 140). The script is `touchid-electron.js` next to this file. Run it with `npx electron docs/spikes/touchid-electron.js` while the queue server is up and a passkey is pinned.

The script opens http://localhost:4747 in an Electron window and tries the same passkey calls the page makes.

| Check | Result |
|---|---|
| Page origin | `http://localhost:4747`, the origin the pinned key was enrolled on |
| `PublicKeyCredential` exists | yes |
| `isUserVerifyingPlatformAuthenticatorAvailable()` | `false` |
| `getClientCapabilities().userVerifyingPlatformAuthenticator` | `false` |
| `navigator.credentials.get()` with the pinned credential id, rp id `localhost` | no Touch ID sheet, no answer after 30 seconds (its own timeout was 20) |
| `navigator.credentials.create()` on the platform authenticator | no Touch ID sheet, no answer after 30 seconds |

## What it means

Electron has no WebAuthn prompt and no platform authenticator on macOS, so its window can't show Touch ID at all. Even if it could, a passkey made in a browser is kept in that browser's own store, which other apps can't read. An Electron app would need a new key, and a new key means pinning again.

## Options

- (a) Electron signs on its own. Ruled out by the table above.
- (b) The app hands only the signing step to the default browser and comes back. The browser page's origin is `http://localhost:4747`, so the pinned passkey signs exactly as it does in a browser tab. This is the fallback the app uses today.
- (c) A native helper that signs with a Secure Enclave key behind Touch ID (LocalAuthentication). That needs a new key type in `lib/sign.js` and a second pinned key. This is what `app/native/dq-signer.swift` does now, with (b) kept as the fallback.
