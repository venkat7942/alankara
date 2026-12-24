-- Queued emails hold password and invitation links. Staff may follow the queue, but not read what is in it.
revoke select on public.outbox from authenticated;
grant select (id, destination, type, idempotency_key, status, external_reference, attempts, error_history, next_attempt_at, locked_until, delivered_at, created_at) on public.outbox to authenticated;
