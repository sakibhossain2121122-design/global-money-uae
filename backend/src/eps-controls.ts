export type CardBrand =
  'visa' | 'mastercard' | 'amex';

export function epsControls(
  env: NodeJS.ProcessEnv = process.env
) {
  const master = env.EPS_ENABLED === 'true';
  const cards = env.EPS_CARD_ENABLED === 'true';

  const configured = master && cards;

  return {
    provider: 'EPS',
    masterEnabled: master,
    cardEnabled: configured,

    brands: {
      visa: configured &&
        env.EPS_VISA_ENABLED === 'true',

      mastercard: configured &&
        env.EPS_MASTERCARD_ENABLED === 'true',

      amex: configured &&
        env.EPS_AMEX_ENABLED === 'true'
    },

    currencies: ['AED', 'BDT'],
    showExchangeRate: false,

    realPaymentsEnabled: false,
    walletPostingEnabled: false,
    payoutsEnabled: false
  };
}
