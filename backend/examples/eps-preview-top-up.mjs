import { createInterface } from 'node:readline/promises';
import { initializeSandboxCheckout, verifySandboxCheckout } from '../src/eps-sandbox/checkout.mjs';
import { createPreviewCredit } from '../src/eps-sandbox/preview-credit.mjs';

const config = {
  userName: 'demo-user', password: 'fixture', hashKey: 'fixture',
  merchantId: 'demo-merchant', storeId: 'demo-store'
};
const order = {
  merchantTransactionId: '20270101000000001', customerOrderId: 'demo-top-up',
  currency: 'BDT', amountPaisa: 33_000, walletCreditMinor: 1_000,
  productName: 'Demo Add Money',
  customer: {
    customerName: 'Demo Customer', customerEmail: 'customer@example.test',
    customerAddress: 'Demo Address', customerCity: 'Dhaka', customerState: 'Dhaka',
    customerPostcode: '1000', customerCountry: 'BD', customerPhone: '00000000000'
  },
  returnUrls: {
    success: 'https://example.test/demo/success', fail: 'https://example.test/demo/fail',
    cancel: 'https://example.test/demo/cancel'
  }
};

let simulatedPaymentSucceeded = false;
async function demoProvider(url) {
  switch (new URL(url).pathname) {
    case '/v1/Auth/GetToken':
      return Response.json({ token: 'demo-token', expireDate: new Date(Date.now() + 60_000).toISOString() });
    case '/v1/EPSEngine/InitializeEPS':
      return Response.json({ TransactionId: 'demo-checkout', RedirectURL: 'https://sandboxpg.eps.com.bd/PG?data=demo' });
    case '/v1/EPSEngine/CheckMerchantTransactionStatus':
      return Response.json({
        MerchantTransactionId: order.merchantTransactionId, EpsTransactionId: 'demo-payment',
        TotalAmount: '330.00', Currency: 'BDT', StoreId: config.storeId,
        Status: simulatedPaymentSucceeded ? 'Success' : 'Pending'
      });
    default:
      throw new Error('Unexpected demo request');
  }
}

const credit = createPreviewCredit(order);
const formatWallet = ({ balanceMinor }) => `AED ${(balanceMinor / 100).toFixed(2)}`;
console.log('GLOBAL MONEY UAE | Offline Add Money tutorial');
console.log('Preview balance: AED 0.00');
console.log('Example quote: AED 10.00 for BDT 330.00 (sample rate).');
const checkout = await initializeSandboxCheckout(config, order, demoProvider);
console.log(`Demo checkout prepared: ${checkout.checkoutId}`);
const pending = credit(await verifySandboxCheckout(config, order, demoProvider));
console.log(`Pending payment: ${formatWallet(pending)}`);

const input = createInterface({ input: process.stdin, output: process.stdout });
try {
  const choice = await input.question('Type 1 and press Enter to choose Demo Visa and finish the simulated checkout: ');
  if (choice.trim() === '1') {
    simulatedPaymentSucceeded = true;
    const result = await verifySandboxCheckout(config, order, demoProvider);
    console.log(`Verified payment: ${formatWallet(credit(result))}`);
    console.log(`Same payment replayed: ${formatWallet(credit(result))}`);
  } else {
    console.log('Demo cancelled. Preview balance: AED 0.00');
  }
} finally {
  input.close();
}
