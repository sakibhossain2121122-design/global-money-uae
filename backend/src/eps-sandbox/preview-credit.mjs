export function createPreviewCredit(order) {
  const { merchantTransactionId, amountPaisa, walletCreditMinor } = order;
  if (!Number.isSafeInteger(walletCreditMinor) || walletCreditMinor <= 0) {
    throw new Error('Invalid preview balance amount');
  }
  let credited = false;

  return (result) => {
    if (result?.verified !== true || result.status !== 'Success' ||
        result.merchantTransactionId !== merchantTransactionId || result.amountPaisa !== amountPaisa ||
        !result.epsTransactionId || !result.currencyConfirmed || !result.storeConfirmed) {
      return { status: 'Unverified', balanceMinor: credited ? walletCreditMinor : 0 };
    }

    const status = credited ? 'Already credited' : 'Credited';
    credited = true;
    return { status, balanceMinor: walletCreditMinor };
  };
}
