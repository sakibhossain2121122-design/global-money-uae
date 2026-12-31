import { randomUUID, randomInt } from 'node:crypto';
import { createEPSHash } from './security.mjs';

const orders = new Map();

export function initializeMock(amountPaisa) {
  if (!Number.isSafeInteger(amountPaisa) ||
      amountPaisa <= 0 ||
      amountPaisa > 100000) {
    throw new Error('Invalid mock amount');
  }

  const order = {
    customerOrderId: randomUUID(),
    merchantTransactionId:
      String(Date.now()) +
      String(randomInt(100000, 1000000)),
    amountPaisa,
    currency: 'BDT',
    mode: 'OFFLINE_MOCK',
    status: 'Pending'
  };

  orders.set(order.merchantTransactionId, order);
  return {...order};
}

export function verifyMock(id, report) {
  const order = orders.get(id);

  if (!order || !report) {
    return 'UNKNOWN_TRANSACTION';
  }

  if (report.merchantTransactionId !== id ||
      report.amountPaisa !== order.amountPaisa ||
      report.currency !== order.currency) {
    return 'VERIFICATION_MISMATCH';
  }

  if (report.status !== 'Success') {
    return 'PAYMENT_UNCONFIRMED';
  }

  if (order.status === 'VerifiedMock') {
    return 'DUPLICATE_VERIFICATION';
  }

  order.status = 'VerifiedMock';
  return 'MOCK_REPORT_MATCH_ONLY';
}
