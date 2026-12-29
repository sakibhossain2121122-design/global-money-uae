/** Only a deliberately designated synthetic sample account can use the new admin test review. */
export function testDepositReviewAllowed(
 stagingGate: boolean, configuredCustomer: string | undefined,
 row: {customer_id?:unknown,fixture_only?:unknown,receipt_fixture_key?:unknown}
): boolean {
 return stagingGate === true &&
   typeof configuredCustomer === 'string' &&
   /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(configuredCustomer) &&
   row.customer_id === configuredCustomer &&
   row.fixture_only === true &&
   typeof row.receipt_fixture_key === 'string' &&
   /^synthetic:[a-z0-9_-]+$/.test(row.receipt_fixture_key);
}

/** The send request must be a synthetic fixture belonging to the same dedicated test account. */
export function testSendReviewAllowed(
 stagingGate:boolean, configuredCustomer:string|undefined,
 row:{customer_id?:unknown,customer_note?:unknown,idempotency_key?:unknown}
):boolean{
 return row.customer_note==='Synthetic request only' &&
   testDepositReviewAllowed(stagingGate,configuredCustomer,{
     customer_id:row.customer_id,fixture_only:true,receipt_fixture_key:row.idempotency_key
   });
}
