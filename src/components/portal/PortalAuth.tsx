import React, { useEffect, useState } from 'react';
import { ArrowLeft, Database, Lock, Server, ShieldAlert } from 'lucide-react';
import {
  apiClient,
  getApiBaseUrl,
  isLiveApiMode,
  updateApiBaseUrl,
} from '../../services/apiClient';
import { AuthUser } from '../../types';

interface PortalAuthProps {
  onAuthenticated: (user: AuthUser) => void;
  onBackToSite: () => void;
}

export function PortalAuth({ onAuthenticated, onBackToSite }: PortalAuthProps) {
  const [liveMode, setLiveMode] = useState(isLiveApiMode());
  const [apiUrlInput, setApiUrlInput] = useState(getApiBaseUrl());
  const [showApiConfig, setShowApiConfig] = useState(false);
  const [needsSetup, setNeedsSetup] = useState(false);
  const [mode, setMode] = useState<'login' | 'setup'>('login');

  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [statusMsg, setStatusMsg] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!liveMode) return;
    apiClient
      .testConnection()
      .then((res) => {
        setNeedsSetup(Boolean(res.needs_setup));
        if (res.needs_setup) setMode('setup');
        setStatusMsg(res.message);
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'Unable to reach Hostinger API.');
      });
  }, [liveMode]);

  const handleSaveApiUrl = async () => {
    setError('');
    setStatusMsg('');
    setLoading(true);
    try {
      const normalized = updateApiBaseUrl(apiUrlInput);
      const isNowLive = Boolean(normalized);
      setLiveMode(isNowLive);
      if (isNowLive) {
        const res = await apiClient.testConnection(normalized);
        setNeedsSetup(Boolean(res.needs_setup));
        setMode(res.needs_setup ? 'setup' : 'login');
        setStatusMsg(res.message);
      } else {
        setNeedsSetup(false);
        setMode('login');
        setStatusMsg('Switched to local Preview Mode.');
      }
      setShowApiConfig(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not verify Hostinger API URL.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      if (mode === 'setup' && liveMode) {
        await apiClient.setupFirstAdmin(username.trim(), fullName.trim(), password);
        setNeedsSetup(false);
        setMode('login');
        setStatusMsg('Super Admin account created securely. Sign in below.');
        setPassword('');
        setLoading(false);
        return;
      }
      const user = await apiClient.login(username.trim(), password);
      onAuthenticated(user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#060B16] text-slate-100 flex flex-col">
      <div className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between border-b border-[#16233B]">
        <button
          type="button"
          onClick={onBackToSite}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-300 hover:text-white transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to codicature.com
        </button>
        <span className="font-display text-lg font-extrabold text-white">
          codi<span className="text-blue-500">Cature</span>
        </span>
      </div>

      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md rounded-2xl bg-[#0D1629] border border-[#1E2D4A] p-6 sm:p-8 shadow-2xl">
          <div className="flex items-center gap-3 mb-5">
            <div className="w-10 h-10 rounded-xl bg-blue-600/15 border border-blue-500/30 flex items-center justify-center">
              <Lock className="w-5 h-5 text-blue-400" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">Admin Sign In</h1>
              <p className="text-xs text-slate-400">
                {liveMode
                  ? 'Hostinger MySQL PHP API Connected'
                  : 'Preview Mode · Role-based access active'}
              </p>
            </div>
          </div>

          {!liveMode && (
            <div className="mb-5 rounded-xl bg-[#080F1E] border border-[#1E2D4A] p-3.5 text-xs text-slate-300 space-y-1.5">
              <p className="font-semibold text-blue-300">Starter Preview Credentials</p>
              <p className="font-mono text-slate-200">
                Super Admin: <span className="text-white">admin</span> /{' '}
                <span className="text-white">admin@123</span>
              </p>
              <p className="flex items-start gap-1.5 text-[11px] text-amber-300/90 pt-1 leading-relaxed">
                <ShieldAlert className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  Preview only. On live Hostinger deployment, initialize a strong unique password
                  via First-Run Admin Setup.
                </span>
              </p>
            </div>
          )}

          {statusMsg && (
            <p className="text-xs text-emerald-300 bg-emerald-950/40 border border-emerald-800/50 rounded-lg px-3.5 py-2.5 mb-4">
              {statusMsg}
            </p>
          )}
          {error && (
            <p className="text-xs text-red-300 bg-red-950/40 border border-red-800/50 rounded-lg px-3.5 py-2.5 mb-4">
              {error}
            </p>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            {liveMode && needsSetup && (
              <div className="flex items-center gap-1 p-1 bg-[#080F1E] rounded-lg border border-[#1C2C4A]">
                <button
                  type="button"
                  onClick={() => setMode('setup')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === 'setup'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  First-Run Setup
                </button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className={`flex-1 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    mode === 'login'
                      ? 'bg-blue-600 text-white'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Sign In
                </button>
              </div>
            )}

            {mode === 'setup' && (
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">
                  Full Name
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="e.g., Arjun Subramanian"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Username
              </label>
              <input
                type="text"
                required
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="admin"
                className="w-full px-3.5 py-2.5 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                Password {mode === 'setup' && '(min 8 characters)'}
              </label>
              <input
                type="password"
                required
                autoComplete={mode === 'setup' ? 'new-password' : 'current-password'}
                minLength={mode === 'setup' ? 8 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 text-sm bg-[#080F1E] border border-[#223455] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-60 rounded-lg transition-colors"
            >
              {loading
                ? 'Verifying...'
                : mode === 'setup'
                  ? 'Create Super Admin Account'
                  : 'Sign In to Admin Portal'}
            </button>
          </form>

          {/* Hostinger API Base URL toggle */}
          <div className="mt-6 pt-5 border-t border-[#1A2845]">
            <button
              type="button"
              onClick={() => setShowApiConfig((v) => !v)}
              className="w-full flex items-center justify-between text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors"
            >
              <span className="inline-flex items-center gap-2">
                <Database className="w-3.5 h-3.5 text-blue-400" />
                Configure Hostinger API Endpoint
              </span>
              <span>{showApiConfig ? 'Hide' : 'Edit'}</span>
            </button>

            {showApiConfig && (
              <div className="mt-3 space-y-3">
                <div>
                  <label className="block text-xs text-slate-400 mb-1">
                    API Base URL (leave blank for Preview Mode)
                  </label>
                  <div className="flex items-center gap-2">
                    <Server className="w-4 h-4 text-slate-500 shrink-0" />
                    <input
                      type="url"
                      value={apiUrlInput}
                      onChange={(e) => setApiUrlInput(e.target.value)}
                      placeholder="https://codicature.com/api"
                      className="w-full px-3 py-2 text-xs font-mono bg-[#080F1E] border border-[#223455] rounded-lg text-white placeholder-slate-500 focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={handleSaveApiUrl}
                  disabled={loading}
                  className="w-full py-2 text-xs font-semibold text-white bg-[#172847] hover:bg-[#1F355E] border border-[#2B4677] rounded-lg transition-colors"
                >
                  Save &amp; Test Connection
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
