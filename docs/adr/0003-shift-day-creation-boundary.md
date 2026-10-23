# 0003. Create shift days in one transaction, then edit through reconciliation

Status: accepted (2026-10-22). Issue #189; series reconciliation from #140.

## Context

`apply_series_schedule_reconciliation` requires an existing series, a pivot shift in that series, and the event that owns both. A new shift day has none of these rows. The function also handles one series at a time, while a shift day creates one independently editable series per slot. Calling it to create the day would require a separate bootstrap write and multiple RPC calls, losing the one transaction promised by #189.

## Decision

`create_shift_day` creates the event, each one-date series, and its shift in one Postgres transaction. The mock mirrors that unit of work. Each saved shift has a real `series_id` and a one-date schedule, so later series edits and removals use the existing reconciliation path and its delete guard. Eligible grades are stored on each shift; there is no `role_label` column in the schema.

## Consequences

- Creation uses a dedicated RPC instead of calling `apply_series_schedule_reconciliation`.
- The caller gets one complete event plan or an error; no partial day is published.
- Future series edits and deletes retain the behavior of ordinary series.
