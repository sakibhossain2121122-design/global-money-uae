export type MerchantConfig = {
  userName: string;
  password: string;
  hashKey: string;
  merchantId: string;
  storeId: string;
};

export type CheckoutCustomer = Record<'customerName' | 'customerEmail' | 'customerAddress' |
  'customerCity' | 'customerState' | 'customerPostcode' | 'customerCountry' | 'customerPhone', string>;

export type PaymentOrder = { merchantTransactionId: string; amountPaisa: number; currency: 'BDT' };
export type CheckoutOrder = PaymentOrder & {
  customerOrderId: string;
  customer: CheckoutCustomer;
  productName: string;
  returnUrls: Record<'success' | 'fail' | 'cancel', string>;
};

export function initializeSandboxCheckout(config: MerchantConfig, order: CheckoutOrder, fetchImpl?: typeof fetch):
  Promise<{ merchantTransactionId: string; checkoutId: string; checkoutUrl: string }>;

export function verifySandboxCheckout(config: MerchantConfig, order: PaymentOrder, fetchImpl?: typeof fetch):
  Promise<{ status: string; verified: false } | {
    status: 'Success'; verified: true; merchantTransactionId: string; epsTransactionId: string;
    amountPaisa: number; currencyConfirmed: boolean; storeConfirmed: boolean;
  }>;
