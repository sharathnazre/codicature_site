import React, { useEffect, useState } from 'react';
import { Save } from 'lucide-react';
import { BusinessSettings } from '../../types';
import { INDIAN_STATES, getStateNameByCode, isValidGSTIN } from '../../utils/formatters';
import { apiClient, getDefaultSettings } from '../../services/apiClient';

interface SettingsModuleProps {
  onToast: (msg: string) => void;
}

export function SettingsModule({ onToast }: SettingsModuleProps) {
  const [form, setForm] = useState<BusinessSettings>(getDefaultSettings());
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    apiClient
      .getSettings()
      .then((data) => setForm(data))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Unable to load business settings.')
      )
      .finally(() => setLoading(false));
  }, []);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!form.legal_name.trim()) {
      setError('Legal business name is required.');
      return;
    }
    if (!isValidGSTIN(form.gstin)) {
      setError('Enter a valid 15-character Indian GSTIN (e.g., 33AAFCC0000A1Z5).');
      return;
    }
    setSaving(true);
    try {
      await apiClient.saveSettings({
        ...form,
        gstin: form.gstin.trim().toUpperCase(),
        state_name: getStateNameByCode(form.state_code),
      });
      onToast('Business settings saved to business_settings.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="h-64 rounded-xl bg-[#0D1629] border border-[#1E2D4A] animate-pulse" />
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      {/* Legal & GST Identity */}
      <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Seller Identity &amp; GST Profile</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Stored in the <span className="font-mono text-slate-200">business_settings</span>{' '}
            table and used automatically for CGST/SGST vs IGST billing calculations.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Legal Business Name *
            </label>
            <input
              required
              value={form.legal_name}
              onChange={(e) => setForm({ ...form, legal_name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Brand Name</label>
            <input
              value={form.brand_name}
              onChange={(e) => setForm({ ...form, brand_name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">GSTIN</label>
            <input
              maxLength={15}
              value={form.gstin}
              onChange={(e) => setForm({ ...form, gstin: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Registered State Code
            </label>
            <select
              value={form.state_code}
              onChange={(e) =>
                setForm({
                  ...form,
                  state_code: e.target.value,
                  state_name: getStateNameByCode(e.target.value),
                })
              }
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            >
              {INDIAN_STATES.map((st) => (
                <option key={st.code} value={st.code}>
                  {st.code} - {st.name}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Business Email</label>
            <input
              type="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Phone / Desk</label>
            <input
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Head Office Address
            </label>
            <textarea
              rows={2}
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Branch Address</label>
            <textarea
              rows={2}
              value={form.branch}
              onChange={(e) => setForm({ ...form, branch: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>
      </div>

      {/* Bank & Billing Defaults */}
      <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6 space-y-4">
        <div>
          <h2 className="text-base font-semibold text-white">Bank, Invoice &amp; Renewal Defaults</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Printed on GST Tax Invoices and referenced by <span className="font-mono">cron_renewals.php</span>.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Bank Name</label>
            <input
              value={form.bank_name}
              onChange={(e) => setForm({ ...form, bank_name: e.target.value })}
              className="w-full px-3 py-2 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Account Number</label>
            <input
              value={form.account_no}
              onChange={(e) => setForm({ ...form, account_no: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">IFSC Code</label>
            <input
              value={form.ifsc}
              onChange={(e) => setForm({ ...form, ifsc: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">UPI ID</label>
            <input
              value={form.upi_id}
              onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
              className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">Invoice Prefix</label>
            <input
              maxLength={10}
              value={form.invoice_prefix}
              onChange={(e) => setForm({ ...form, invoice_prefix: e.target.value.toUpperCase() })}
              className="w-full px-3 py-2 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1">
              Default GST Rate (%)
            </label>
            <input
              type="number"
              min="0"
              max="28"
              step="1"
              value={form.default_gst_rate}
              onChange={(e) => setForm({ ...form, default_gst_rate: Number(e.target.value) })}
              className="w-full px-3 py-2 text-sm font-mono tabular-nums bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-slate-300 mb-1">
            Renewal Alert Windows (days before expiry, comma-separated)
          </label>
          <input
            value={form.alert_windows}
            onChange={(e) => setForm({ ...form, alert_windows: e.target.value })}
            placeholder="30,15,7,1"
            className="w-full sm:w-64 px-3 py-2 text-sm font-mono tabular-nums bg-[#080F1E] border border-[#223455] rounded-lg text-white focus:border-blue-500 focus:outline-none"
          />
        </div>
      </div>

      {error && (
        <p className="text-xs text-red-300 bg-red-950/40 border border-red-900/60 rounded-lg px-4 py-3">
          {error}
        </p>
      )}

      <div className="flex justify-end">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 px-6 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors"
        >
          <Save className="w-4 h-4" />
          {saving ? 'Saving...' : 'Save Business Settings'}
        </button>
      </div>
    </form>
  );
}
