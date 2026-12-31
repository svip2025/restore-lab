# Pending overlay · DRAFT-GUARD

An acknowledgement can hide a transient lost edit.

Replay the shortest failing prefix in this finite model. edit → refresh.
Observed A@0 · r2 · cedar. Expected A@0 · r2 · cedar +ink*.
A clean order is edit → ack → refresh.

Keep the unacknowledged edit separate from the server base. Remove it when the matching acknowledgement arrives. Compare every visible prefix because the final acknowledged value can hide an earlier flicker.

Evidence scope

The injected fault violates 1 of 3 allowed orders. The guarded reducer violates 0.
With only the declared order constraints, record UNKNOWN for an individual run. Collect a completion sequence before attributing a defect.
Counts describe enumerated schedules. They carry no frequency estimate. This is a synthetic example.

Run `node src/demo.mjs draft` to compare every step against the history oracle.
