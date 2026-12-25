import React, { useEffect, useState } from 'react';
import { Check, Copy, Database, Download, RotateCcw, Server } from 'lucide-react';
import {
  apiClient,
  getApiBaseUrl,
  isLiveApiMode,
  resetPreviewData,
  updateApiBaseUrl,
} from '../../services/apiClient';
import { ConfirmModal } from '../ConfirmModal';

interface HostingerSetupProps {
  onModeChanged: () => void;
  onToast: (msg: string) => void;
}

const API_FILES = [
  { label: 'schema.sql (MySQL)', path: '/schema.sql', downloadName: 'codicature_schema.sql' },
  { label: 'api/config.php', path: '/api/config.php', downloadName: 'config.php' },
  { label: 'api/cors.php', path: '/api/cors.php', downloadName: 'cors.php' },
  { label: 'api/db.php', path: '/api/db.php', downloadName: 'db.php' },
  { label: 'api/auth_helper.php', path: '/api/auth_helper.php', downloadName: 'auth_helper.php' },
  { label: 'api/auth.php', path: '/api/auth.php', downloadName: 'auth.php' },
  { label: 'api/dashboard.php', path: '/api/dashboard.php', downloadName: 'dashboard.php' },
  { label: 'api/clients.php', path: '/api/clients.php', downloadName: 'clients.php' },
  { label: 'api/services.php', path: '/api/services.php', downloadName: 'services.php' },
  { label: 'api/renewals.php', path: '/api/renewals.php', downloadName: 'renewals.php' },
  { label: 'api/notifications.php', path: '/api/notifications.php', downloadName: 'notifications.php' },
  { label: 'api/quotations.php', path: '/api/quotations.php', downloadName: 'quotations.php' },
  { label: 'api/invoices.php', path: '/api/invoices.php', downloadName: 'invoices.php' },
  { label: 'api/settings.php', path: '/api/settings.php', downloadName: 'settings.php' },
  { label: 'api/users.php', path: '/api/users.php', downloadName: 'users.php' },
  { label: 'api/cron_renewals.php', path: '/api/cron_renewals.php', downloadName: 'cron_renewals.php' },
  { label: 'api/.htaccess', path: '/api/.htaccess', downloadName: '.htaccess' },
  { label: 'api/README.md', path: '/api/README.md', downloadName: 'README.md' },
];

export function HostingerSetup({ onModeChanged, onToast }: HostingerSetupProps) {
  const [urlInput, setUrlInput] = useState(getApiBaseUrl());
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [selectedFile, setSelectedFile] = useState(API_FILES[0]);
  const [fileContent, setFileContent] = useState('');
  const [copied, setCopied] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  useEffect(() => {
    fetch(selectedFile.path)
      .then((res) => (res.ok ? res.text() : '// Unable to load file preview.'))
      .then((text) => setFileContent(text))
      .catch(() => setFileContent('// Unable to load file preview.'));
  }, [selectedFile]);

  const handleSaveAndTest = async (e: React.FormEvent) => {
    e.preventDefault();
    setTesting(true);
    setTestResult(null);
    try {
      const normalized = updateApiBaseUrl(urlInput);
      const res = await apiClient.testConnection(normalized);
      setTestResult({ ok: true, text: res.message });
      onToast(res.message);
      onModeChanged();
    } catch (err) {
      setTestResult({
        ok: false,
        text: err instanceof Error ? err.message : 'Connection failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(fileContent);
      setCopied(true);
      onToast(`Copied ${selectedFile.label} to clipboard.`);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onToast('Clipboard access unavailable — use Download instead.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Live API Connection Card */}
      <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
          <div className="flex items-start gap-3">
            <Server className="w-5 h-5 text-blue-400 shrink-0 mt-0.5" />
            <div>
              <h2 className="text-base font-semibold text-white">
                Hostinger PHP REST API Connection
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Current mode:{' '}
                <span className="text-slate-200 font-medium">
                  {isLiveApiMode()
                    ? `Live API (${getApiBaseUrl()})`
                    : 'Preview Mode (local browser storage)'}
                </span>
              </p>
            </div>
          </div>

          {!isLiveApiMode() && (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 bg-[#14223D] hover:bg-[#1B2D52] rounded-lg whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Reset Sample Data
            </button>
          )}
        </div>

        <form onSubmit={handleSaveAndTest} className="flex flex-col sm:flex-row gap-3">
          <input
            type="url"
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder="https://codicature.com/api (leave blank for Preview Mode)"
            className="flex-1 px-3.5 py-2.5 text-sm font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={testing}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg whitespace-nowrap shrink-0"
          >
            {testing ? 'Testing...' : 'Save & Test'}
          </button>
        </form>

        {testResult && (
          <p
            className={`mt-3 text-xs rounded-lg px-3.5 py-2.5 border ${
              testResult.ok
                ? 'text-emerald-300 bg-emerald-950/40 border-emerald-800/50'
                : 'text-red-300 bg-red-950/40 border-red-900/60'
            }`}
          >
            {testResult.text}
          </p>
        )}

        <p className="text-xs text-slate-400 mt-3 leading-relaxed">
          You can also set the default API URL permanently in{' '}
          <span className="font-mono text-slate-200">src/config/api.js</span> or via{' '}
          <span className="font-mono text-slate-200">VITE_API_BASE_URL</span> before running{' '}
          <span className="font-mono text-slate-200">npm run build</span> for Hostinger.
        </p>
      </div>

      {/* Downloadable schema.sql & /api/ File Explorer */}
      <div className="rounded-xl bg-[#0D1629] border border-[#1E2D4A] overflow-hidden">
        <div className="p-5 border-b border-[#1A2845] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <Database className="w-5 h-5 text-blue-400" />
            <div>
              <h3 className="text-base font-semibold text-white">
                Hostinger MySQL Schema &amp; PHP REST API Pack
              </h3>
              <p className="text-xs text-slate-400">
                Download directly for phpMyAdmin import and upload to <span className="font-mono">public_html/api/</span>
              </p>
            </div>
          </div>

          <a
            href="/schema.sql"
            download="codicature_schema.sql"
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 rounded-lg whitespace-nowrap shrink-0"
          >
            <Download className="w-3.5 h-3.5" />
            Download schema.sql
          </a>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 min-h-[420px]">
          <div className="lg:col-span-4 border-b lg:border-b-0 lg:border-r border-[#1A2845] bg-[#0A1224] p-2 max-h-[460px] overflow-y-auto">
            {API_FILES.map((file) => {
              const active = file.path === selectedFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedFile(file)}
                  className={`w-full text-left px-3 py-2 rounded-lg text-xs font-mono transition-colors mb-0.5 ${
                    active
                      ? 'bg-blue-600/20 text-blue-300 font-semibold'
                      : 'text-slate-400 hover:text-white hover:bg-[#111D36]'
                  }`}
                >
                  {file.label}
                </button>
              );
            })}
          </div>

          <div className="lg:col-span-8 flex flex-col bg-[#060B16]">
            <div className="px-4 py-2.5 border-b border-[#1A2845] flex items-center justify-between gap-3 bg-[#080F1E]">
              <span className="text-xs font-mono text-slate-300 truncate">{selectedFile.label}</span>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleCopy}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-200 bg-[#14223D] hover:bg-[#1B2D52] rounded-md"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  {copied ? 'Copied' : 'Copy'}
                </button>
                <a
                  href={selectedFile.path}
                  download={selectedFile.downloadName}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-blue-300 bg-[#142340] hover:bg-[#1B3058] rounded-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </div>
            </div>
            <pre className="flex-1 p-4 text-xs font-mono text-slate-300 overflow-auto max-h-[420px] leading-relaxed">
              <code>{fileContent}</code>
            </pre>
          </div>
        </div>
      </div>

      <ConfirmModal
        open={confirmReset}
        title="Reset Preview Sample Data?"
        message="This restores the 4 seeded Tamil Nadu enterprise clients, recurring services, quotations, GST invoices, and notification logs."
        confirmLabel="Reset Data"
        onConfirm={() => {
          resetPreviewData();
          setConfirmReset(false);
          onToast('Sample preview data restored.');
          onModeChanged();
        }}
        onCancel={() => setConfirmReset(false)}
      />
    </div>
  );
}
