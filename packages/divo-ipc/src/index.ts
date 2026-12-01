/**
 * @saitory/divo-ipc — typed IPC client for the DIVO core contract.
 *
 * The command names and payload types are GENERATED from
 * vendor/divo/ipc-contract.json (pinned by vendor/DIVO-SHA); the contract
 * itself is never modified here. Both transports expose one interface:
 *
 *   call(command, requestJson) -> Promise<responseJson>
 *
 * Transports (landed in later milestones):
 * - HTTP: POST /ipc/<command> against `divo-cli serve` (fallback/dev path)
 *   or the lessons server/api relay;
 * - WASM: dispatch into packages/divo-wasm when the core runs in-browser.
 */
export interface IpcTransport {
  call(command: string, request: unknown): Promise<unknown>;
}
