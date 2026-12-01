# @saitory/divo-ipc

Typed IPC client for the DIVO core contract (`ipc-contract.json`).

Types are generated from the vendored contract at the pinned SHA — never
hand-copied, never modified. Two transports behind `call(command, json)`:

- HTTP — `POST /ipc/<command>` on `divo-cli serve` or `server/api`;
- WASM — `packages/divo-wasm` when the core runs inside the browser.
