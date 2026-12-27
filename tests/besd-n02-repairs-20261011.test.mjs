import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scoreQuestion, validateQuestion } from "../scripts/content/question-contract.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const unitDirectory = path.resolve(
  here,
  "../content/backend-system-design-interview/api_contracts_service_boundaries_and_request_flows",
);
const expectedAnswers = {
  B02: [
    "credential_epoch_enforced", "durable_job_resource", "expand_compatible_data", "atomic_overlap_guard",
    "index_watermark_freshness", "reserved_priority_compute", "stable_payment_intent_reconcile", "durable_risk_priority_admission",
    "immutable_export_snapshot", "single_cutoff_report", "bounded_ingest_isolation", "provider_bulkhead_deadline",
    "attributed_durable_append", "monotonic_revision_guard", "billable_intent_ledger", "explicit_allocation_state",
  ],
  B03: [
    "fraud_durable_unary_accept", "payroll_durable_export_job", "report_typed_unary_snapshot", "telemetry_stream_flow_control",
    "notification_durable_async_handoff", "audit_unary_durable_append", "parcel_unary_revision_guard", "extraction_unary_accept_status",
    "ticket_unary_pending_status", "tenant_authorized_unary_page", "metadata_unary_freshness_result", "iot_durable_command_status",
    "webhook_http_dedup_ack", "document_conditional_unary_write", "inventory_atomic_reserve", "progress_idempotent_unary_set",
    "price_conditional_unary_publish",
  ],
  B04: [
    "fraud_durable_pending", "ticket_async_intent", "support_bounded_sync_read", "metadata_sync_get", "iot_async_command",
    "webhook_async_delivery", "document_sync_compare_swap", "inventory_sync_atomic_claim", "progress_sync_idempotent_set",
    "price_sync_conditional_publish", "revocation_pending_until_enforced", "transcode_durable_accept", "rollout_flag_data_separation",
    "booking_sync_atomic_commit", "search_async_index_sync_query", "route_durable_priority_job", "payment_async_unknown",
  ],
  B05: [
    "stock_cursor_candidates", "learner_cursor_tiebreaker", "price_revision_cursor", "session_scoped_cursor", "job_status_stable_page",
    "rollout_revision_pinned_query", "slot_candidate_freshness", "search_cursor_bound_context", "route_priority_cursor",
    "payment_history_and_intent", "fraud_priority_fair_cursor", "payroll_pinned_export_pages", "report_snapshot_cursor",
    "telemetry_bounded_time_cursor", "notification_attempt_cursor", "audit_sequence_snapshot_page", "parcel_carrier_sequence_page",
  ],
  B06: [
    "index_dual_version_cursor", "route_additive_optional_field", "payment_version_unknown", "fraud_safe_legacy_priority",
    "payroll_versioned_pinned_artifact", "finance_explicit_unit_version", "telemetry_optional_dual_compat", "notification_version_pending",
    "audit_actor_versioned_evidence", "carrier_revision_staged", "extraction_operation_compat", "ticket_versioned_pending",
    "support_tenant_version_gate", "media_status_additive", "iot_device_version_stage", "webhook_delivery_id_stage",
  ],
  B07: [
    "notification_bounded_retry", "audit_stable_append_ack", "carrier_retry_monotonic", "extraction_unknown_reconcile", "ticket_unknown_status",
    "support_cancel_authorized", "metadata_bounded_semantic_retry", "iot_cancel_wait_dedup", "webhook_single_retry_owner",
    "edit_conditional_retry", "inventory_intent_atomic_retry", "progress_idempotent_retry_owner", "price_conditional_retry",
    "revocation_enforcement_state", "transcode_job_poll_separation", "rollout_bounded_reversible", "booking_unknown_atomic_retry",
  ],
  B08: [
    "iot_scoped_priority_admission", "webhook_partner_budget", "collab_fair_cas", "stock_per_sku_atomic", "progress_account_idempotent_budget",
    "price_merchant_budget", "credential_security_budget", "transcode_weighted_fair", "rollout_cohort_budget", "booking_fair_atomic",
    "index_budget_watermark", "route_priority_lanes", "payment_quota_stable_intent", "fraud_durable_priority_bands",
    "payroll_export_budget", "financial_query_budget_cutoff",
  ],
  B09: [
    "transcode_compute_boundary", "rollout_cohesive_owner", "booking_slot_owner", "search_projection_service", "route_planner_isolation",
    "payment_intent_owner_adapter", "fraud_admission_owner", "payroll_export_owner", "finance_snapshot_projection",
    "telemetry_ingest_query_split", "notification_worker_boundary", "audit_write_trust_boundary", "parcel_ingest_projection",
    "extraction_job_billing_owner", "ticket_inventory_status_boundary", "support_search_scoped_projection", "media_metadata_owner_projection",
    "iot_transport_effect_owner",
  ],
};
const criticalFacts = {
  B02: ["remain unexpired for 30 minutes", "worker may crash immediately after acceptance", "old and new app versions coexist for a week", "different valid idempotency key", "processed only through 8360", "urgent route within 100 ms", "cannot tell whether it charged the customer", "must never disappear after an acceptance response", "tax-rules revision 17", "period ending at 2026-09-30", "40,000 events per second", "request deadline is 500 ms", "seven-year retention period", "different event ID", "response is lost after the provider may have started", "allocation authority may already have reserved a seat"],
  B03: ["within 100 ms", "takes four minutes to render", "available in 150 ms", "bursts to 50,000", "request budget is 150 ms", "treat the API's success reply as proof", "revisions may arrive out of order", "response can be lost", "within 200 ms", "partitioned by tenant", "up to 20 seconds stale", "offline for six hours", "duplicate deliveries are possible", "expectedRevision=12", "One unit remains in stock", "must not increment progress more than once", "reject a stale price"],
  B04: ["120 ms response budget", "times out after 300 ms", "completes in 80 ms", "20 seconds stale", "offline and may not reconnect for six hours", "at most 8 attempts over 24 hours", "revision 12", "One stock unit remains", "retry after a lost response", "cache invalidation may take two seconds", "nodes may take two seconds", "250 ms deadline", "versions coexist for a week", "overlapping appointment ranges", "indexing can lag by 15 seconds", "within 100 ms", "response times out"],
  B05: ["another buyer may reserve stock", "share the same timestamp", "immutable revisions", "list is capped at 100 rows", "share a creation timestamp", "policy revision 72", "15 seconds stale", "continue to later pages for up to 10 minutes", "priority and arrival sequence", "charge outcome is unknown", "without starving routine work forever", "snapshot 550 under rules revision 17", "New entries arrive before page 2", "Multiple events share timestamps", "for one tenant", "ledger sequence 9200", "arrive out of order"],
  B06: ["Old mobile clients remain active for a month", "no coordinated deployment is possible", "stable paymentIntentId", "some v1 producers omit it", "download an old v1 export years later", "explicit currency", "Old producers remain active", "stable deliveryId", "source cannot prove who performed", "revisionless delivery", "no stable intent identity", "stable allocation intent ID", "a caseId copied from another tenant returns that tenant's case", "HTTP 404", "many devices remain on v1", "reject unknown fields"],
  B07: ["at most three attempts", "response is lost", "revision 41 event is also delayed", "outcome can remain unknown", "must not allocate another seat", "300 ms deadline", "retrying a 404 cannot repair it", "may have reached the device", "at-least-once", "version conflict", "Two distinct reserve intents", "at most twice", "limited to two", "may still accept old sessions", "poll is canceled at 250 ms", "100 ms deadline", "distinct idempotency keys"],
  B08: ["urgent safety commands take priority", "one partner’s backlog must not consume every delivery worker", "same document revision must still conflict", "one unit left", "up to 30 progress updates per minute", "within two seconds", "revoking a leaked credential act on what the reply tells them", "interactive preview capacity must remain available", "reversible without incompatible data writes", "overlapping requests must never both be confirmed", "source writes must remain durable", "100 ms SLO", "must not be charged twice", "High-risk cases must persist", "reproducible under their exportId", "one consistent cutoff"],
  B09: ["25 minutes and consumes GPU", "roll back within five minutes", "tolerate 10 seconds of staleness", "15 seconds of index lag", "100 ms deadline", "reconciled before a new charge", "durable before the caller receives accepted", "same bytes for the same period and rules revision", "10-second projection lag", "50,000 events per second", "500 ms request budget", "seven-year retention policy", "out-of-order updates", "charge once per user intent", "one authoritative seat inventory", "tenant-scoped", "stale or unavailable", "Duplicate physical action is unsafe"],
};
const nearestCounterexamples = {
  "B02": [
    {
      "optionId": "short_token_ttl",
      "feedbackNeedle": "Tokens issued earlier were signed with the old key. While that key stays trusted they keep verifying for up to 30 minutes after success."
    },
    {
      "optionId": "long_unary_execution",
      "feedbackNeedle": "A retry after a lost response would create a second job and transcode the video twice; the same client request has to resolve to the same job ID."
    },
    {
      "optionId": "rewrite_then_flag",
      "feedbackNeedle": "A flag rollback does not reverse an in-place data rewrite; old app versions can no longer read records changed to the incompatible shape."
    },
    {
      "optionId": "idempotency_only",
      "feedbackNeedle": "The two buyers send different keys, so both rows satisfy the constraint. It stops replays of one intent, not two intents claiming overlapping time."
    },
    {
      "optionId": "permanent_index_404",
      "feedbackNeedle": "The known source record is committed after the indexed watermark; a 404 without freshness state misreports lag as absence."
    },
    {
      "optionId": "priority_tag_shared_pool",
      "feedbackNeedle": "Priority orders the waiting line, not the running jobs. Once minute-long recomputations occupy the workers, an urgent request still waits past 100 ms."
    },
    {
      "optionId": "fresh_provider_key",
      "feedbackNeedle": "The provider may already have accepted the first request; a fresh identifier represents another charge rather than a retry of the same intent."
    },
    {
      "optionId": "best_effort_broker_ack",
      "feedbackNeedle": "A broker confirm on a non-durable queue does not survive a broker restart, so an accepted high-risk case can vanish."
    },
    {
      "optionId": "latest_recompute",
      "feedbackNeedle": "The rows are frozen but the rules are not, so a download after revision 18 takes effect can differ from the approved file."
    },
    {
      "optionId": "independent_latest_reads",
      "feedbackNeedle": "Under READ COMMITTED each statement takes its own snapshot, so a commit between two queries appears in one total and not in the other."
    },
    {
      "optionId": "shared_unbounded_pool",
      "feedbackNeedle": "Per-producer limits do not cap the total, and with one shared pool the combined burst can still take the connections that queries need."
    },
    {
      "optionId": "shared_worker_wait",
      "feedbackNeedle": "A second request adds calls in flight to a provider that is already slow, and for notifications it can send the message twice."
    },
    {
      "optionId": "mutable_audit_row",
      "feedbackNeedle": "A signature over a client-supplied actor shows that the record was not changed, not who acted; the actor has to come from the authenticated principal."
    },
    {
      "optionId": "arrival_order",
      "feedbackNeedle": "A partition preserves the order in which events were appended. A delayed revision 41 appended after 42 is still delivered after it and overwrites newer state."
    },
    {
      "optionId": "new_job_each_retry",
      "feedbackNeedle": "A retry runs in a new job process, so the key changes and the provider treats the second call as new, billable work."
    },
    {
      "optionId": "timeout_means_failed",
      "feedbackNeedle": "An in-flight claim can commit after that check; seeing none yet does not prove failure, and reporting it as final invites a second allocation."
    }
  ],
  "B03": [
    {
      "optionId": "fraud_stream_only",
      "feedbackNeedle": "Enqueueing is durable, but auto-acknowledgment removes the message on delivery; a worker restart before the review is recorded loses an accepted case."
    },
    {
      "optionId": "payroll_long_unary",
      "feedbackNeedle": "A thread in the API process dies with a restart or deploy, leaving an ID whose export never finishes and that nothing recovers."
    },
    {
      "optionId": "report_stream_single_value",
      "feedbackNeedle": "The caller needs one bounded final value; four partial messages leave the client to add them and to handle a stream that ends early."
    },
    {
      "optionId": "telemetry_unary_per_event",
      "feedbackNeedle": "At 50,000 events per second, unbounded unary calls can overwhelm ingestion and compete with the query path."
    },
    {
      "optionId": "notification_typed_sync",
      "feedbackNeedle": "The provider may still deliver a call abandoned at 150 ms, so the retry can duplicate it; the first calls also skip the durable handoff and the 20-call cap."
    },
    {
      "optionId": "audit_stream_early_ack",
      "feedbackNeedle": "A queued event is not yet in the ledger, so success would claim an append that may still fail or be delayed."
    },
    {
      "optionId": "parcel_stream_order_assumed",
      "feedbackNeedle": "A stream preserves the order in which messages were written to it. A revision that is written late is consumed late and overwrites newer state."
    },
    {
      "optionId": "extraction_stream_only",
      "feedbackNeedle": "A crash after the provider call, or two retries arriving together, finds no saved job and calls the provider again, so the work is billed twice."
    },
    {
      "optionId": "ticket_long_rpc",
      "feedbackNeedle": "Until the claim ends there is no record of the intent: a repeat sent in that window starts a second allocation, and a status check finds nothing."
    },
    {
      "optionId": "typed_stream_all_tenants",
      "feedbackNeedle": "A valid token identifies the agent; it does not show membership in the tenant named by the request, so an agent could name another tenant and read its history."
    },
    {
      "optionId": "metadata_stream_single_get",
      "feedbackNeedle": "A matching ETag shows the projection row has not changed since the last response; it says nothing about how far the projection lags the source."
    },
    {
      "optionId": "iot_stream_is_delivery",
      "feedbackNeedle": "Receipt shows that the message arrived, not that the physical action happened; execution has to be reported by the device that performs it."
    },
    {
      "optionId": "grpc_stream_required",
      "feedbackNeedle": "A replay window checks the age of a signed request, not whether the event was handled: a retry sent inside the window runs the side effect again."
    },
    {
      "optionId": "document_stream_order",
      "feedbackNeedle": "The second write expects 12 while the document is at 13. Since 12 does not exceed 13, the stale edit is accepted and overwrites the first."
    },
    {
      "optionId": "inventory_rpc_implies_atomic",
      "feedbackNeedle": "Both transactions can read 1 before either commits, and writing the computed value 0 succeeds twice; READ COMMITTED does not prevent that lost update."
    },
    {
      "optionId": "progress_stream_scalar",
      "feedbackNeedle": "A retry that arrives after the 60-second window, or a resubmission with a new request ID, increments the counter again for the same completion."
    },
    {
      "optionId": "price_stream_is_authority",
      "feedbackNeedle": "A delayed or disconnected consumer can miss the notification; the stream is not the authoritative publication record."
    }
  ],
  "B04": [
    {
      "optionId": "fraud_fire_and_forget",
      "feedbackNeedle": "When the analyst backlog exceeds an hour, the broker expires waiting cases, so an accepted high-risk case disappears before it is reviewed."
    },
    {
      "optionId": "ticket_long_sync",
      "feedbackNeedle": "For several seconds the claim is still running and has no record, so the client would read a pending request as failed and might buy a second seat."
    },
    {
      "optionId": "support_async_every_read",
      "feedbackNeedle": "The query finishes in 80 ms, so an operation resource adds a second round trip and stored state for a result that fits in the original request."
    },
    {
      "optionId": "metadata_async_get",
      "feedbackNeedle": "The caller asked for a bounded read. A job acknowledgment gives neither the value nor its state, and GET gains ingestion work as a side effect."
    },
    {
      "optionId": "iot_sync_wait",
      "feedbackNeedle": "A reboot clears working memory, so a command redelivered afterwards looks new and the physical action is repeated."
    },
    {
      "optionId": "webhook_sync_retry",
      "feedbackNeedle": "If the worker crashes after deleting the queued item, the event is gone before it reaches the partner or the dead-letter state."
    },
    {
      "optionId": "document_async_queue",
      "feedbackNeedle": "The requirement is a direct conflict result for a bounded write; asynchronous acceptance would hide that decision from the caller."
    },
    {
      "optionId": "inventory_async_confirm",
      "feedbackNeedle": "Confirmation precedes the authoritative claim, so both buyers can be promised the same unit."
    },
    {
      "optionId": "progress_async_job",
      "feedbackNeedle": "A retry routed to another instance, or arriving after a restart, finds no record of the request ID and increments progress again."
    },
    {
      "optionId": "price_async_ack",
      "feedbackNeedle": "Success would mean the cache holds 42 while the authority still holds 41; an eviction or a lost write lets checkout confirm the old revision."
    },
    {
      "optionId": "revocation_success_on_write",
      "feedbackNeedle": "A committed epoch is not an enforced one: a node that has not polled yet still authorizes the old session after the caller was told it was revoked."
    },
    {
      "optionId": "transcode_sync",
      "feedbackNeedle": "The request deadline is far shorter than the workload and should not control accepted job lifetime."
    },
    {
      "optionId": "rollout_flag_reverses_schema",
      "feedbackNeedle": "Between the flag switching off and the job finishing, old readers still meet new-format records, and rollback depends on a long reverse migration."
    },
    {
      "optionId": "booking_async_confirm",
      "feedbackNeedle": "Ranges can overlap with different start times, for example 10:00–11:00 and 10:30–11:30; both rows satisfy the constraint and both are confirmed."
    },
    {
      "optionId": "search_sync_index_write",
      "feedbackNeedle": "The query time says when the index was read, not what it had applied; a record written 5 seconds earlier may still be missing from the index."
    },
    {
      "optionId": "route_all_sync",
      "feedbackNeedle": "A worker that picks up a minutes-long job while idle stays busy with it, so a dispatch request arriving next waits far beyond 100 ms."
    },
    {
      "optionId": "payment_sync_timeout_failure",
      "feedbackNeedle": "The provider may have charged before the timeout, so a final failure can prompt a duplicate payment."
    }
  ],
  "B05": [
    {
      "optionId": "offset_no_order",
      "feedbackNeedle": "The update succeeds even when another buyer reserved the unit after the page loaded, so the earlier reservation is overwritten."
    },
    {
      "optionId": "timestamp_only",
      "feedbackNeedle": "Completions sharing a timestamp can straddle a page boundary: a strict comparison skips the rest of the tie and an inclusive one repeats it."
    },
    {
      "optionId": "offset_live_prices",
      "feedbackNeedle": "Rows may move as prices change, and a feed item is not proof it is still the authoritative checkout price."
    },
    {
      "optionId": "global_search_filter",
      "feedbackNeedle": "A signature protects the cursor from edits, but the caller still chooses the account parameter and can list another account’s sessions."
    },
    {
      "optionId": "timestamp_only_jobs",
      "feedbackNeedle": "Several jobs can share a timestamp, so a cursor holding just the time skips some of them or repeats them on the next page."
    },
    {
      "optionId": "latest_policy_each_page",
      "feedbackNeedle": "New decisions inserted at the top shift the later offsets, so rows are repeated across pages during the scan."
    },
    {
      "optionId": "slot_page_guarantees",
      "feedbackNeedle": "Two users can both hold a page younger than 15 seconds showing the same slot. A fresh page is not a claim, so both bookings would be confirmed."
    },
    {
      "optionId": "last_key_only",
      "feedbackNeedle": "A next request with different filters or sort continues another query from the old position, which skips or repeats results."
    },
    {
      "optionId": "arrival_only",
      "feedbackNeedle": "Offsets count rows in a queue that keeps changing, so a newly queued urgent plan shifts later pages and repeats or skips rows."
    },
    {
      "optionId": "timestamp_cursor_new_intent",
      "feedbackNeedle": "Elapsed time does not settle the provider’s outcome; the first charge may have succeeded, so a new charge can bill the customer twice."
    },
    {
      "optionId": "priority_no_tiebreaker",
      "feedbackNeedle": "While new high-risk cases keep arriving, the high-risk cursor does not run out and routine cases are starved indefinitely."
    },
    {
      "optionId": "latest_rows_on_retry",
      "feedbackNeedle": "The snapshot fixes the source rows but not the calculation; once the rules revision moves past 17, page 2 no longer matches page 1."
    },
    {
      "optionId": "live_page_reads",
      "feedbackNeedle": "Each request opens a new transaction with its own snapshot, so page 2 can include entries that page 1 could not see."
    },
    {
      "optionId": "timestamp_only_cursor",
      "feedbackNeedle": "Several events share a timestamp, so resuming after the last one drops the rest of that group that did not fit on the page."
    },
    {
      "optionId": "global_attempt_search",
      "feedbackNeedle": "The tenant must come from the server's authorization decision; a caller who edits the query string could page another tenant's attempts."
    },
    {
      "optionId": "wallclock_only",
      "feedbackNeedle": "Event time is not the append sequence: skewed or late-stamped entries fall on the wrong side of the cutoff and can tie."
    },
    {
      "optionId": "arrival_time_projection",
      "feedbackNeedle": "The history would be right, but a delayed older event is also the most recently received one and would move the current state back."
    }
  ],
  "B06": [
    {
      "optionId": "replace_v1_now",
      "feedbackNeedle": "Old clients send absolute offsets and hold no cursor; redefining what offset=100 means returns different results for a request that still looks valid."
    },
    {
      "optionId": "required_enum_now",
      "feedbackNeedle": "Old readers look for duration at its original place. Moving it removes a field they depend on, however tidy the new shape is."
    },
    {
      "optionId": "enum_in_boolean",
      "feedbackNeedle": "A v1 reader acts on the boolean, not on the meaning of 202: it sees false, treats the charge as finally failed and submits another one."
    },
    {
      "optionId": "missing_means_low",
      "feedbackNeedle": "A majority is not coverage: the v1 producers that remain would have their cases, possibly high-risk ones, rejected by the new consumers."
    },
    {
      "optionId": "reinterpret_old_bytes",
      "feedbackNeedle": "A units field does not restore the original row grouping, and v1 readers that receive v2 output under an old ID would misread the export."
    },
    {
      "optionId": "reuse_total_field",
      "feedbackNeedle": "Old readers will parse cents as whole currency units and misreport the amount."
    },
    {
      "optionId": "new_reader_requires_field",
      "feedbackNeedle": "This exercises new consumers alone. Old consumers receive v2 events during rollout, and a reader that rejects unknown properties would fail there untested."
    },
    {
      "optionId": "pending_as_false",
      "feedbackNeedle": "Old clients read the boolean and do not know the new field, so they still treat false as final and create a second delivery."
    },
    {
      "optionId": "backfill_default_actor",
      "feedbackNeedle": "Labelling unproven actions as “system” records an actor that no evidence supports, which is worse than saying the actor is unknown."
    },
    {
      "optionId": "require_before_producers",
      "feedbackNeedle": "This rejects legacy traffic without first preserving it in a quarantine/replay path; it can lose updates during the overlap."
    },
    {
      "optionId": "new_id_each_legacy_retry",
      "feedbackNeedle": "A new job ID makes an ambiguous retry look like a new intent and can cause a second provider charge."
    },
    {
      "optionId": "unknown_as_failed",
      "feedbackNeedle": "The seat may already be reserved; reporting failure and accepting a new allocation request can give the caller a second ticket."
    },
    {
      "optionId": "default_public_tenant",
      "feedbackNeedle": "That derives scope from the data being requested, not from the caller: whoever sends a caseId is granted its owner’s tenant."
    },
    {
      "optionId": "empty_means_all",
      "feedbackNeedle": "Old readers ignore the optional status, so a 200 for a missing asset looks to them like a successful record."
    },
    {
      "optionId": "send_new_to_all",
      "feedbackNeedle": "Old firmware may reject the new fields, or drop them and still execute a replay; neither gives it a replay guard."
    },
    {
      "optionId": "add_fields_everywhere",
      "feedbackNeedle": "Optional means the sender may leave a field out. A receiver that rejects unknown properties still fails when the new fields arrive."
    }
  ],
  "B07": [
    {
      "optionId": "retry_every_layer",
      "feedbackNeedle": "Independent retry loops multiply attempts and can exceed both the caller SLA and provider capacity."
    },
    {
      "optionId": "new_id_retry",
      "feedbackNeedle": "A new ID describes a second append and can duplicate the same administrator action."
    },
    {
      "optionId": "retry_as_new_event",
      "feedbackNeedle": "A retry becomes indistinguishable from a new update and may bypass dedup or monotonic order."
    },
    {
      "optionId": "new_billable_id",
      "feedbackNeedle": "A longer deadline makes timeouts rarer but a lost response stays possible, and the new job can bill work the first one already did."
    },
    {
      "optionId": "timeout_failed_new_id",
      "feedbackNeedle": "The first claim may already have committed, so a new ID can reserve a second seat."
    },
    {
      "optionId": "skip_auth_on_deadline",
      "feedbackNeedle": "Closing the caller’s connection ends the wait, not the database work; unless the signal reaches the query, it keeps consuming capacity."
    },
    {
      "optionId": "retry_404_forever",
      "feedbackNeedle": "Stacked retry layers multiply: four attempts at each of three layers can turn one read into 64 source calls during an outage."
    },
    {
      "optionId": "fresh_id_on_timeout",
      "feedbackNeedle": "A gateway that accepts a cancel has not undone an action the device may already have performed, so the new command can repeat it."
    },
    {
      "optionId": "new_id_retry",
      "feedbackNeedle": "A new ID defeats deduplication and makes retries appear as separate logical events."
    },
    {
      "optionId": "drop_precondition",
      "feedbackNeedle": "The precondition then passes, but the saved edit was made against revision 28 and replaces the other collaborator’s changes without a merge."
    },
    {
      "optionId": "idempotency_equals_stock",
      "feedbackNeedle": "Deduplication recognizes a repeat of the same intent; the two buyers hold different keys, so both claims pass and can take the one unit."
    },
    {
      "optionId": "increment_each_attempt",
      "feedbackNeedle": "The progress counter changes before the response, so ignoring a duplicate response does not undo duplicate increments."
    },
    {
      "optionId": "retry_stale_as_current",
      "feedbackNeedle": "Using 52 as the precondition lets the check pass while still writing the older price, so checkout sees the obsolete value again."
    },
    {
      "optionId": "timeout_success",
      "feedbackNeedle": "A central commit is not enforcement: nodes that have not refreshed still accept old sessions after callers were told the revocation succeeded."
    },
    {
      "optionId": "cancel_kills_job",
      "feedbackNeedle": "The worker may be replaced during its 25 minutes; state held in its memory disappears with it, so the accepted work is lost."
    },
    {
      "optionId": "retry_migration_forever",
      "feedbackNeedle": "An ambiguous timeout can repeat an irreversible or non-idempotent migration and break rollback."
    },
    {
      "optionId": "idempotency_is_exclusion",
      "feedbackNeedle": "Deduplication works per key; two different keys are two valid intents, so nothing compares their ranges."
    }
  ],
  "B08": [
    {
      "optionId": "global_rate_only",
      "feedbackNeedle": "Front placement helps a command already queued. A queue filled with ordinary commands still rejects a new safety command."
    },
    {
      "optionId": "global_retry_pool",
      "feedbackNeedle": "A sleeping worker is still occupied. One partner with a large backlog and long Retry-After values can park the whole pool while other partners’ events wait."
    },
    {
      "optionId": "global_quota_bypass_cas",
      "feedbackNeedle": "Another write can commit while this one waits in the queue, so a check made on entry lets a stale edit overwrite it."
    },
    {
      "optionId": "quota_confirms_stock",
      "feedbackNeedle": "A queue place is not a stock claim: places free up as requests leave, so later requests are admitted and confirmed beyond the stock."
    },
    {
      "optionId": "increment_on_retry",
      "feedbackNeedle": "An atomic increment is safe against concurrent updates but not against repeats; a retry after a lost response adds the completion again."
    },
    {
      "optionId": "one_global_price_quota",
      "feedbackNeedle": "One merchant’s bulk revisions fill the shared line, so another merchant’s fresh price waits behind thousands of rows, and writing at peak leaves no headroom for checkout."
    },
    {
      "optionId": "throttle_success",
      "feedbackNeedle": "Requests spread across instances each meet a fresh counter, so the real budget grows with the number of instances."
    },
    {
      "optionId": "one_job_one_token",
      "feedbackNeedle": "Equal job counts are not equal load: one tenant's GPU-heavy jobs can take many times the capacity of another's light ones."
    },
    {
      "optionId": "rate_limit_only",
      "feedbackNeedle": "A per-minute request limit does not bound what one request does; a single admitted change can still reach all 10,000 accounts."
    },
    {
      "optionId": "fair_queue_is_invariant",
      "feedbackNeedle": "Enqueue order says who arrived first, not what has already committed: two workers can confirm overlapping ranges while processing neighbouring items."
    },
    {
      "optionId": "drop_source_on_index_limit",
      "feedbackNeedle": "Index throttling then delays or fails source writes, so data the source could safely store depends on index capacity."
    },
    {
      "optionId": "shared_fifo",
      "feedbackNeedle": "A long batch backlog can place urgent work behind minutes of computation."
    },
    {
      "optionId": "new_intent_on_429",
      "feedbackNeedle": "The existing intent may still be pending or charged; a new identity can duplicate the effect."
    },
    {
      "optionId": "single_fifo",
      "feedbackNeedle": "With no bands, a routine burst can fill the depth limit, and the next high-risk case is turned away or waits behind all of it."
    },
    {
      "optionId": "global_export_quota",
      "feedbackNeedle": "A concurrency limit does not bound a period: a tenant can run exports back to back all day and consume large amounts of CPU."
    },
    {
      "optionId": "mix_snapshots",
      "feedbackNeedle": "Different source cutoffs can produce a total that never existed at one point in time."
    }
  ],
  "B09": [
    {
      "optionId": "split_without_journal",
      "feedbackNeedle": "When the API process restarts or is replaced during a release, the jobs it accepted disappear with it, although their status has to be durable."
    },
    {
      "optionId": "split_flag_data",
      "feedbackNeedle": "Redeploying code does not change records already written in the new form, so old readers still meet data they cannot interpret."
    },
    {
      "optionId": "split_check_commit",
      "feedbackNeedle": "The projection can be ten seconds behind, so two requests both pass validation and the database stores overlapping rows."
    },
    {
      "optionId": "index_becomes_source",
      "feedbackNeedle": "Polling by update time misses hard deletes and late commits, and it reads current rows, so a rebuild does not replay the source changes."
    },
    {
      "optionId": "split_shared_workers",
      "feedbackNeedle": "A synchronous call ties the 100 ms path to a saturated planner: urgent requests wait or time out even though the two are deployed apart."
    },
    {
      "optionId": "split_intent_issuance",
      "feedbackNeedle": "A timeout does not show that the first provider declined. Failing over starts a second charge in a service that cannot see or reconcile the first."
    },
    {
      "optionId": "async_lossy_handoff",
      "feedbackNeedle": "A crash between the commit and the publish leaves an accepted case that analysis never receives and nothing knows to resend."
    },
    {
      "optionId": "workers_latest_payroll",
      "feedbackNeedle": "A new record reads payroll data as it stands at retry time, so a correction between attempts yields a different file for the same period and revision."
    },
    {
      "optionId": "independent_service_cutoffs",
      "feedbackNeedle": "Projections lag by different amounts, so a change committed before the cutoff can appear in one total and be missing from another."
    },
    {
      "optionId": "split_shared_pool",
      "feedbackNeedle": "The bursts now reach the query database through the consumer, so analyst queries still compete with up to 50,000 writes per second."
    },
    {
      "optionId": "provider_in_gateway",
      "feedbackNeedle": "The record survives, but a slow provider still holds gateway requests, sends that need more than 400 ms are cut off, and nothing retries the pending ones."
    },
    {
      "optionId": "split_writer_untrusted",
      "feedbackNeedle": "Audit history and its retention then sit under each writer’s control, so a service or its operator can alter or expire the records that describe its own actions."
    },
    {
      "optionId": "projection_owns_sequence",
      "feedbackNeedle": "A partition preserves the order of appends, not of carrier revisions. A late revision 41 appended after 42 is delivered after it and rolls the state back."
    },
    {
      "optionId": "two_identity_services",
      "feedbackNeedle": "Each retried job raises the attempt number and produces a new key, so the provider treats it as a new request and bills again."
    },
    {
      "optionId": "presentation_allocates",
      "feedbackNeedle": "Two services can allocate the same seat before reconciliation."
    },
    {
      "optionId": "index_bypasses_auth",
      "feedbackNeedle": "Permissions copied at sign-in stay unchanged for the whole session, so a revoked or transferred case keeps appearing long after the 10-second index lag."
    },
    {
      "optionId": "cache_owns_metadata",
      "feedbackNeedle": "An expiring projection cannot be the durable source of truth."
    },
    {
      "optionId": "gateway_only_dedup",
      "feedbackNeedle": "A device that acted and lost its reply looks the same as one that never received the command, so redelivery repeats the action."
    }
  ]
};
const requiredMechanisms = {
  B02: ["credential epoch", "durable job ID", "Expand readers and writers compatibly", "non-overlap atomically", "indexed-through watermark", "Reserve compute capacity", "one durable payment intent", "Durably admit high-risk cases", "immutable export ID", "consistent snapshot", "isolate telemetry ingestion", "bulkhead", "integrity-protected audit append", "authoritative revision", "stable extraction intent", "allocation intent"],
  B03: ["Durably enqueue", "durable export job ID", "consistent database snapshot", "bidirectional stream", "Durably hand off", "durably appended", "authenticated HTTP", "stable billable intent", "durable allocation intent ID", "Authorize by tenant", "as-of age", "Persist the command", "stable event ID", "expectedRevision matches", "atomic inventory claim", "idempotently", "newer"],
  B04: ["Durably enqueue", "durable allocation intent", "bounded authorized page synchronously", "synchronously", "Durably accept", "Durably enqueue one delivery", "compare-and-swap", "Claim stock atomically", "idempotently", "authoritative price synchronously", "authorization checks enforce it", "durable transcode job ID", "stored records readable", "atomic guard", "Return search results synchronously", "urgent routing capacity", "original payment intent"],
  B05: ["stable SKU-and-unit keyset cursor", "completion time plus module ID", "immutable price revisions", "authenticated account", "creation time and job ID", "policy revision 72", "start time plus slot ID", "filters, sort, index watermark", "urgency and arrival sequence", "UNKNOWN intents", "bounded fairness rule", "same export ID", "same accounting cutoff", "event time and event ID", "delivery ID and attempt sequence", "ledger sequence cutoff", "carrier revision and event ID"],
  B06: ["versioned cursor contract", "optional etaConfidence", "nonterminal 503 plus status Location", "safe absent-priority rule", "v1 exports immutable", "versioned amount representation", "deviceMetadata optional", "RETRY_PENDING", "authenticated actor IDs", "Quarantine revisionless carrier events", "Hold unmatched legacy retries UNKNOWN", "stable intent", "authenticated identity", "404 for missing and 503 for unavailable", "Stage gateway and device support", "v2 envelope"],
  B07: ["one retry owner", "same operation ID", "same event identity", "existing extraction operation", "same allocation intent", "Propagate cancellation", "explicitly transient source failures", "same device sequence ID", "one sender", "original expected revision", "atomically", "one service own", "same revision precondition", "pending until", "independently", "explicit rollback result", "same booking intent"],
  B08: ["per-device bounded admission", "each partner’s attempt budget", "per-tenant fair admission", "Bound the reserve queue", "per-account budget", "Give each merchant a publish budget", "per-user security budgets", "weighted fair worker admission", "by cohort and rate", "per booking resource", "separately", "reserved urgent route lane", "tenant attempt limits", "durable admission", "per tenant and period", "per-tenant cost budget"],
  B09: ["GPU transcode jobs separately", "flag rules and their audit record", "transactional booking owner", "separate projection", "Isolate bursty batch planning", "one owner", "durable high-risk admission", "immutable export identity", "bounded read projection", "Split telemetry ingestion from interactive query capacity", "delivery workers", "authenticated immutable audit append", "carrier event ordering", "billable intent identity", "seat reservation atomicity", "tenant-aware source owner", "source owner", "device sequence/dedup"],
};
const idOffsets = { B02: 16, B03: 17, B04: 17, B05: 17, B06: 16, B07: 17, B08: 16, B09: 18 };
const ids = Object.keys(expectedAnswers);
const questionsByUnit = Object.fromEntries(ids.map((unit) => {
  const file = `BESD-N02-${unit}.json`;
  const questions = JSON.parse(readFileSync(path.join(unitDirectory, file), "utf8"));
  return [unit, questions];
}));
const allQuestions = ids.flatMap((unit) => questionsByUnit[unit]);

function optionFor(question, optionId) {
  const option = question.interaction.options.find((candidate) => candidate.optionId === optionId);
  assert.ok(option, `${question.questionId}: expected option ${optionId} exists`);
  return option;
}

function feedbackFor(question, optionId) {
  return question.feedback.messages.find((message) => message.kind === "wrong_option" && message.targetId === optionId);
}

test("the 134 repaired rows keep the approved unit offsets and reviewed single-choice decisions", () => {
  assert.equal(allQuestions.length, 134);
  let correctChoicesThatAreLongest = 0;
  for (const unit of ids) {
    const questions = questionsByUnit[unit];
    assert.equal(questions.length, expectedAnswers[unit].length, `${unit} row count`);
    questions.forEach((question, index) => {
      const label = `${unit} row ${index + 1}`;
      assert.equal(question.questionId, `besd-n02-${unit.toLowerCase()}-i${String(index + 1 + idOffsets[unit]).padStart(3, "0")}`, `${label} identity`);
      assert.equal(question.answer.optionId, expectedAnswers[unit][index], `${label} accepted decision`);
      assert.ok(question.prompt.includes(criticalFacts[unit][index]), `${label} preserves decisive scenario fact: ${criticalFacts[unit][index]}`);
      assert.equal(question.interaction.type, "choice_single", `${label} interaction type`);
      assert.equal(question.interaction.options.length, 5, `${label} option count`);
      assert.equal(question.interaction.options.filter((option) => option.optionId === question.answer.optionId).length, 1, `${label} has one keyed option`);
      const validation = validateQuestion(question);
      assert.equal(validation.valid, true, `${label} canonical contract: ${validation.errors.join("; ")}`);
      assert.equal(Object.hasOwn(question, "constraints"), false, `${label} has no answer-revealing editorial constraints`);
      const correctText = optionFor(question, question.answer.optionId).text;
      assert.equal(question.prompt.includes(correctText), false, `${label} does not copy the answer into its prompt`);
      if (correctText.length >= Math.max(...question.interaction.options.filter((option) => option.optionId !== question.answer.optionId).map((option) => option.text.length))) correctChoicesThatAreLongest += 1;
    });
  }
  assert.ok(correctChoicesThatAreLongest < allQuestions.length / 2, "correct choices are not systematically the longest option");
});

test("each row scores its concrete accepted choice and every wrong candidate as a negative case", () => {
  for (const unit of ids) {
    for (const [index, question] of questionsByUnit[unit].entries()) {
      const label = `${question.questionId} — ${question.prompt}`;
      const correctId = expectedAnswers[unit][index];
      const correctOption = optionFor(question, correctId);
      const mechanism = requiredMechanisms[unit][index];
      assert.ok(correctOption.text.includes(mechanism), `${label}: preserves the decision mechanism “${mechanism}”`);
      const nearest = nearestCounterexamples[unit][index];
      const nearestOption = optionFor(question, nearest.optionId);
      assert.notEqual(nearestOption.optionId, correctId, `${label}: nearest counterexample is not accepted`);
      const nearestFeedback = feedbackFor(question, nearest.optionId);
      assert.ok(nearestFeedback?.text?.startsWith(nearest.feedbackNeedle), `${label}: nearest counterexample feedback preserves its causal explanation`);
      const shuffled = {
        ...question,
        interaction: {
          ...question.interaction,
          options: [...question.interaction.options].reverse(),
        },
      };

      const nearestNegative = scoreQuestion(shuffled, { type: "choice_single", optionId: nearest.optionId });
      assert.equal(nearestNegative.earnedPoints, 0, `${label}: concrete counterexample “${nearestOption.text}” remains incorrect`);
      const accepted = scoreQuestion(shuffled, { type: "choice_single", optionId: correctId });
      assert.equal(accepted.earnedPoints, 1, `${label}: accepted scenario scores`);
      assert.equal(accepted.maxPoints, 1, `${label}: single-choice score ceiling`);
      assert.equal(accepted.correctOptionId, correctId, `${label}: correct identity remains stable after shuffle`);

      for (const option of question.interaction.options) {
        if (option.optionId === correctId) continue;
        const rejected = scoreQuestion(shuffled, { type: "choice_single", optionId: option.optionId });
        assert.equal(rejected.earnedPoints, 0, `${label}: counterexample “${option.text}” stays incorrect after shuffle`);
        const feedback = feedbackFor(question, option.optionId);
        assert.ok(feedback?.text?.trim(), `${label}: counterexample “${option.text}” has causal feedback`);
        assert.notEqual(feedback.text, correctOption.text, `${label}: wrong feedback does not expose the accepted option verbatim`);
        assert.equal(feedbackFor(shuffled, option.optionId).text, feedback.text, `${label}: wrong feedback is stable after shuffle`);
      }
    }
  }
});

test("answer keys and feedback do not contain the retired generic marker or inherited broad references", () => {
  const inheritedReferences = new Set([
    "https://spec.openapis.org/oas/latest.html",
    "https://grpc.io/docs/what-is-grpc/introduction/",
    "https://amazon.jobs/content/en/how-we-hire/sde-ii-interview-prep",
    "https://docs.cloud.google.com/architecture/framework",
  ]);
  for (const question of allQuestions) {
    assert.notEqual(question.answer.optionId, "primary_decision");
    assert.equal(question.interaction.options.some((option) => option.optionId === "primary_decision"), false);
    assert.equal(question.feedback.messages.some((message) => message.targetId === question.answer.optionId), false);
    assert.equal(question.feedback.messages.some((message) => /primary decision is|the distractors either/i.test(message.text)), false);
    for (const reference of question.sourceRefs ?? []) {
      assert.equal(inheritedReferences.has(reference), false, `${question.questionId}: broad inherited source ${reference}`);
    }
  }
});

test("B01 source remains byte-for-byte unchanged", () => {
  const b01Path = path.join(unitDirectory, "BESD-N02-B01.json");
  const digest = createHash("sha256").update(readFileSync(b01Path)).digest("hex");
  assert.equal(digest, "44a20c4737692a7832322866a7568aaa28b83255d9d63493312b02f52c9a771a");
});
