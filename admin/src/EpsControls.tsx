import React, {useState} from 'react';

const fields = [
  ['master_enabled', 'EPS Master Switch'],
  ['card_enabled', 'Debit / Credit Card'],
  ['visa_enabled', 'Visa'],
  ['mastercard_enabled', 'Mastercard'],
  ['amex_enabled', 'American Express']
] as const;

type Key = typeof fields[number][0];
type Settings = Record<Key, boolean>;

type Props = {
  api: (
    path: string,
    method?: string,
    body?: unknown
  ) => Promise<any>;
};

function validate(v: any): Settings {
  if (
    v?.provider !== 'EPS' ||
    v.realPaymentsEnabled !== false ||
    v.walletPostingEnabled !== false ||
    v.payoutsEnabled !== false ||
    v.showExchangeRate !== false ||
    !fields.every(([k]) =>
      typeof v.settings?.[k] === 'boolean'
    )
  ) {
    throw new Error('Invalid EPS server response');
  }

  const s = Object.fromEntries(
    fields.map(([k]) => [k, v.settings[k]])
  ) as Settings;

  const card = s.master_enabled && s.card_enabled;

  if (
    v.masterEnabled !== s.master_enabled ||
    v.cardEnabled !== card ||
    v.brands?.visa !== (card && s.visa_enabled) ||
    v.brands?.mastercard !== (card && s.mastercard_enabled) ||
    v.brands?.amex !== (card && s.amex_enabled)
  ) {
    throw new Error('EPS configuration mismatch');
  }

  return s;
}

export default function EpsControls({api}: Props) {
  const [settings, setSettings] =
    useState<Settings | null>(null);

  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState(false);

  async function refresh() {
    setBusy(true);
    setSettings(null);
    setNotice('');
    setError(false);

    try {
      const result = await api('admin/eps-controls');
      setSettings(validate(result));
      setNotice('Server configuration loaded.');
    } catch {
      setError(true);
      setNotice('EPS configuration unavailable. Check paired backend.');
    } finally {
      setBusy(false);
    }
  }

  async function save() {
    if (!settings || busy) return;

    const requested = {...settings};

    setBusy(true);
    setNotice('');
    setError(false);

    try {
      const result = await api(
        'admin/eps-controls',
        'PUT',
        requested
      );

      const saved = validate(result);

      if (!fields.every(([k]) =>
        saved[k] === requested[k]
      )) {
        throw new Error('Saved settings mismatch');
      }

      const confirmed = validate(
        await api('admin/eps-controls')
      );

      if (!fields.every(([k]) =>
        confirmed[k] === requested[k]
      )) {
        throw new Error('Readback mismatch');
      }

      setSettings(confirmed);
      setNotice('EPS configuration saved and verified.');
    } catch {
      setSettings(null);
      setError(true);
      setNotice('Save could not be verified. Refresh before retrying.');
    } finally {
      setBusy(false);
    }
  }

  const cardConfigured = Boolean(
    settings?.master_enabled &&
    settings?.card_enabled
  );

  return (
    <section className="request-card">
      <div className="section-head">
        <h3>EPS Card Configuration</h3>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => void refresh()}
        >
          {busy ? 'Processing…' : 'Connect / Refresh'}
        </button>
      </div>

      <p>Server-controlled staging configuration.</p>

      {!settings && (
        <p>Load server settings before editing.</p>
      )}

      {settings && (
        <div className="editor">
          {fields.map(([key, label]) => (
            <label key={key} style={{
              display:'flex',
              alignItems:'center',
              justifyContent:'space-between',
              gap:12,
              padding:'10px 0'
            }}>
              <span>{label}</span>
              <input
                type="checkbox"
                disabled={busy}
                checked={settings[key]}
                onChange={e => {
                  setSettings({
                    ...settings,
                    [key]:e.target.checked
                  });
                  setNotice('Unsaved changes');
                }}
              />
            </label>
          ))}

          <p>Card configuration: {
            cardConfigured ? 'ON' : 'OFF'
          }</p>

          <button
            type="button"
            disabled={busy}
            onClick={() => void save()}
          >
            Save EPS Configuration
          </button>
        </div>
      )}

      {notice && (
        <p role={error ? 'alert' : 'status'}>
          {notice}
        </p>
      )}

      <dl className="request-meta">
        <dt>Configured currencies</dt>
        <dd>AED / BDT</dd>

        <dt>Add Money exchange rate</dt>
        <dd>Hidden</dd>

        <dt>Real card processing</dt>
        <dd>Disabled</dd>

        <dt>Wallet posting</dt>
        <dd>Disabled</dd>

        <dt>Live payouts</dt>
        <dd>Disabled</dd>
      </dl>
    </section>
  );
}
