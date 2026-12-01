# @saitory/divo-wasm

Thin wasm-bindgen facade over `divo-core` (cargo git dependency on `base`):
`dispatch(command, requestJson) -> responseJson`, same IPC contract.

Lands after L1 — see ADR-L1 D2 for the risk note on `ProjectStore` and the
server-IPC fallback.
