# Payment gateway integration readiness (existing staging service)

The provider-neutral verification contract is a prerequisite only. There is no payment provider adapter, webhook endpoint, production ledger, or payout integration in this change. Real payments remain disabled; no configuration switch enables them. The admin readiness endpoint is read-only and authenticated.

## Next implementation after a provider is selected
1. Confirm the authorized merchant/provider relationship and obtain official sandbox documentation. Keep credentials in server-side secret storage; do not put them in Git or frontend code.
2. Implement a provider adapter using authenticated server-to-server lookups; verify webhook signatures against the exact raw body with replay protection where supported. A notification alone is not settlement; confirm authenticated provider status. Reject mismatched merchant, local request ID, amount in minor units, currency, kind and nonsettled status. Never use a manually typed reference, receipt image or customer PIN/OTP as settlement evidence.
3. Persist a unique provider-event/transaction identifier scoped to the provider and a unique local posting request identifier; ensure repeat notifications cannot create another credit. Use a transaction with locked intent, immutable ledger entries, reconciled amount, status transition and audit entry. Do not reuse the simulated dev_balance_events ledger for real money.
4. Implement payout separately: validate beneficiary, available settled funds, reservation, external provider confirmation and final reconciliation. Handle pending/failure/refunds/reversals without falsely reporting success.
5. Pass provider sandbox tests, adversarial webhook tests, idempotency/concurrency tests, reconciliation and operational approval before proposing a separate production activation.

Existing Android staging requests and test review gates are unchanged. Do not deploy a production integration until these steps are independently verified.
