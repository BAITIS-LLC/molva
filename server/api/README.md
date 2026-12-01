# server/api — saitory-api

Rust/axum API for Studio (and later Classroom): auth, projects, signed lesson
packages, publish flow, render queue (Node + Remotion worker).

`divo-core` joins as a cargo git dependency on `base` — in-process IPC
commands, contract untouched. `divo-cli serve` remains the fallback transport.
