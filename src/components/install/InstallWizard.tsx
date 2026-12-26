import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  Building2,
  CheckCircle2,
  Database,
  Eye,
  EyeOff,
  KeyRound,
  Layers,
  Loader2,
  Lock,
  Mail,
  RefreshCw,
  Server,
  ShieldCheck,
  Sparkles,
  UserCog,
} from 'lucide-react';
import {
  checkInstallRequirements,
  fetchInstallPreflight,
  getInstallWizardStatus,
  runAuthorizedEnvInstall,
  runFullWebInstall,
  testDatabaseConnection,
  testWizardDatabase,
  testWizardSmtp,
  verifyInstallToken,
  type AuthorizedInstallResult,
  type DbTestResult as LiveDbTestResult,
  type InstallPreflightReport,
  type InstallRequirementCheck,
  type InstallWizardStatus,
} from '../../services/platformStore';
import {
  btnAccentCls,
  btnPrimaryCls,
  btnSecondaryCls,
  inputCls,
  labelCls,
  selectCls,
} from '../admin/AdminUi';

interface InstallWizardProps {
  onNavigate: (path: string) => void;
}

const STEPS = [
  { num: 1, title: 'Requirements', icon: Server },
  { num: 2, title: 'Database', icon: Database },
  { num: 3, title: 'Install Plan', icon: Layers },
  { num: 4, title: 'Admin Account', icon: UserCog },
  { num: 5, title: 'Business', icon: Building2 },
  { num: 6, title: 'SMTP Email', icon: Mail },
  { num: 7, title: 'Security', icon: ShieldCheck },
  { num: 8, title: 'Complete', icon: Sparkles },
] as const;

type DbTestResult = {
  ok: boolean;
  server_version?: string;
  charset?: string;
  session_tz?: string;
  privileges_ok?: boolean | null;
  missing_grants?: string[];
  db_state?: 'empty' | 'codicature' | 'other_non_empty';
  tables_count?: number;
  is_installed?: boolean;
  message?: string;
  error?: string;
};

type InstallResult = {
  ok: boolean;
  message: string;
  schema_version: string;
  migrations_applied: string[];
  admin_username: string;
  redirect_to: string;
};

export function InstallWizard({ onNavigate }: InstallWizardProps) {
  const [statusLoading, setStatusLoading] = useState(true);
  const [status, setStatus] = useState<InstallWizardStatus | null>(null);

  const [installToken, setInstallToken] = useState('');
  const [tokenVerified, setTokenVerified] = useState(false);
  const [tokenBusy, setTokenBusy] = useState(false);
  const [tokenError, setTokenError] = useState('');
  const [showToken, setShowToken] = useState(false);

  const [step, setStep] = useState(1);
  const [stepError, setStepError] = useState('');
  const [wizardMode, setWizardMode] = useState<'quick' | 'full'>('quick');
  const [preflightLoading, setPreflightLoading] = useState(false);
  const [preflight, setPreflight] = useState<InstallPreflightReport | null>(null);
  const [preflightError, setPreflightError] = useState('');
  const [confirmEmptyDb, setConfirmEmptyDb] = useState(false);
  const [postDiag, setPostDiag] = useState<AuthorizedInstallResult['diagnostics'] | null>(null);
  const [livePostCheck, setLivePostCheck] = useState<LiveDbTestResult | null>(null);

  // Step 1: Server requirements
  const [reqLoading, setReqLoading] = useState(false);
  const [reqChecks, setReqChecks] = useState<InstallRequirementCheck[]>([]);
  const [reqOk, setReqOk] = useState(false);
  const [reqError, setReqError] = useState('');

  // Step 2: Database config
  const [dbHost, setDbHost] = useState('localhost');
  const [dbPort, setDbPort] = useState('3306');
  const [dbName, setDbName] = useState('u732498060_codisite');
  const [dbUser, setDbUser] = useState('u732498060_codisite');
  const [dbPass, setDbPass] = useState('');
  const [dbCharset, setDbCharset] = useState('utf8mb4');
  const [showDbPass, setShowDbPass] = useState(false);
  const [dbTesting, setDbTesting] = useState(false);
  const [dbTest, setDbTest] = useState<DbTestResult | null>(null);

  // Step 4: Super Admin
  const [adminUsername, setAdminUsername] = useState('admin');
  const [adminFullName, setAdminFullName] = useState('Administrator');
  const [adminEmail, setAdminEmail] = useState('info@codicature.com');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminConfirm, setAdminConfirm] = useState('');
  const [showAdminPass, setShowAdminPass] = useState(false);

  // Step 5: Business config
  const [companyName, setCompanyName] = useState('codiCature');
  const [websiteUrl, setWebsiteUrl] = useState('https://codicature.com');
  const [currency, setCurrency] = useState('INR');
  const [timezone, setTimezone] = useState('Asia/Kolkata');
  const [bizEmail, setBizEmail] = useState('info@codicature.com');
  const [logoUrl, setLogoUrl] = useState('');
  const [bizPhone, setBizPhone] = useState('');
  const [bizAddress, setBizAddress] = useState('Tamil Nadu, India');
  const [bizGstin, setBizGstin] = useState('');

  // Step 6: SMTP config
  const [smtpSkip, setSmtpSkip] = useState(false);
  const [smtpEnabled, setSmtpEnabled] = useState(true);
  const [smtpHost, setSmtpHost] = useState('smtp.hostinger.com');
  const [smtpPort, setSmtpPort] = useState('465');
  const [smtpEncryption, setSmtpEncryption] = useState('ssl');
  const [smtpUser, setSmtpUser] = useState('info@codicature.com');
  const [smtpPass, setSmtpPass] = useState('');
  const [smtpFromName, setSmtpFromName] = useState('codiCature');
  const [smtpFromEmail, setSmtpFromEmail] = useState('info@codicature.com');
  const [showSmtpPass, setShowSmtpPass] = useState(false);
  const [smtpTestTo, setSmtpTestTo] = useState('');
  const [smtpTesting, setSmtpTesting] = useState(false);
  const [smtpTestResult, setSmtpTestResult] = useState<{ ok: boolean; stage: string; error?: string } | null>(null);

  // Step 8: Install execution
  const [installing, setInstalling] = useState(false);
  const [installError, setInstallError] = useState('');
  const [installResult, setInstallResult] = useState<InstallResult | null>(null);

  const loadStatus = useCallback(async () => {
    setStatusLoading(true);
    try {
      const s = await getInstallWizardStatus();
      setStatus(s);
    } finally {
      setStatusLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  // If the application is already installed and permanently locked, route straight to the Admin login page
  useEffect(() => {
    if (status?.isLive && status.is_installed && status.locked) {
      onNavigate('/admin');
    }
  }, [status, onNavigate]);

  const runRequirementsCheck = useCallback(async (token: string) => {
    setReqLoading(true);
    setReqError('');
    try {
      const res = await checkInstallRequirements(token);
      setReqChecks(res.checks);
      setReqOk(res.ok);
    } catch (err) {
      setReqOk(false);
      setReqChecks([]);
      setReqError(err instanceof Error ? err.message : 'Unable to check server requirements.');
    } finally {
      setReqLoading(false);
    }
  }, []);

  const loadPreflight = useCallback(async (token: string) => {
    setPreflightLoading(true);
    setPreflightError('');
    try {
      const report = await fetchInstallPreflight(token);
      setPreflight(report);
      if (report.error && !report.ready_to_install) {
        setPreflightError(report.error);
      }
    } catch (err) {
      setPreflight(null);
      setPreflightError(err instanceof Error ? err.message : 'Unable to inspect existing .env database.');
    } finally {
      setPreflightLoading(false);
    }
  }, []);

  const handleVerifyToken = async (e: React.FormEvent) => {
    e.preventDefault();
    setTokenError('');
    const trimmed = installToken.trim();
    if (trimmed.length < 12) {
      setTokenError('Enter the full installation token (at least 12 characters).');
      return;
    }
    setTokenBusy(true);
    try {
      await verifyInstallToken(trimmed);
      setTokenVerified(true);
      setStep(1);
      if (status?.env_db_ready) {
        setWizardMode('quick');
        loadPreflight(trimmed);
      } else {
        setWizardMode('full');
      }
      runRequirementsCheck(trimmed);
    } catch (err) {
      setTokenError(err instanceof Error ? err.message : 'Invalid installation token.');
    } finally {
      setTokenBusy(false);
    }
  };

  const resetDbTest = () => setDbTest(null);

  const handleTestDb = async () => {
    setDbTesting(true);
    setDbTest(null);
    setStepError('');
    try {
      const res = await testWizardDatabase(installToken, {
        host: dbHost.trim(),
        port: Number(dbPort) || 3306,
        name: dbName.trim(),
        user: dbUser.trim(),
        pass: dbPass,
        charset: dbCharset.trim() || 'utf8mb4',
      });
      setDbTest(res);
    } catch (err) {
      setDbTest({ ok: false, error: err instanceof Error ? err.message : 'Connection failed.' });
    } finally {
      setDbTesting(false);
    }
  };

  const handleTestSmtp = async () => {
    setSmtpTesting(true);
    setSmtpTestResult(null);
    setStepError('');
    try {
      if (!smtpTestTo.trim() || !smtpTestTo.includes('@')) {
        setSmtpTestResult({ ok: false, stage: 'validation', error: 'Enter a valid recipient email address.' });
        return;
      }
      const res = await testWizardSmtp(
        installToken,
        {
          host: smtpHost.trim(),
          port: Number(smtpPort) || 465,
          encryption: smtpEncryption,
          user: smtpUser.trim(),
          pass: smtpPass,
          from_name: smtpFromName.trim() || 'codiCature',
          from_email: smtpFromEmail.trim() || smtpUser.trim(),
        },
        smtpTestTo.trim()
      );
      setSmtpTestResult(res);
    } catch (err) {
      setSmtpTestResult({
        ok: false,
        stage: 'network',
        error: err instanceof Error ? err.message : 'SMTP test failed.',
      });
    } finally {
      setSmtpTesting(false);
    }
  };

  const passwordRules = useMemo(
    () => [
      { label: 'At least 10 characters', ok: adminPassword.length >= 10 },
      { label: 'Uppercase letter (A–Z)', ok: /[A-Z]/.test(adminPassword) },
      { label: 'Lowercase letter (a–z)', ok: /[a-z]/.test(adminPassword) },
      { label: 'Number (0–9)', ok: /\d/.test(adminPassword) },
      { label: 'Matches confirmation', ok: adminPassword.length > 0 && adminPassword === adminConfirm },
    ],
    [adminPassword, adminConfirm]
  );

  const canLeaveStep = (current: number): string | null => {
    if (current === 1) {
      if (reqLoading) return 'Wait for server requirement checks to finish.';
      if (!reqOk) return 'Resolve all failed server requirements before continuing.';
    }
    if (current === 2) {
      if (!dbHost.trim() || !dbName.trim() || !dbUser.trim() || !dbPass) {
        return 'Complete all database connection fields, including the database password.';
      }
      if (!dbTest || !dbTest.ok) {
        return 'Run and pass the database connection test before continuing.';
      }
      if (dbTest.db_state === 'other_non_empty') {
        return 'The selected database already contains unrelated tables. Use an empty database or an existing codiCature database.';
      }
      if (dbTest.privileges_ok === false) {
        return `Missing required database privileges: ${(dbTest.missing_grants || []).join(', ')}.`;
      }
    }
    if (current === 4) {
      if (!/^[a-zA-Z0-9._-]{3,40}$/.test(adminUsername.trim())) {
        return 'Username must be 3–40 characters (letters, numbers, dot, underscore, hyphen).';
      }
      if (adminFullName.trim().length < 2) {
        return 'Enter the administrator full name.';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(adminEmail.trim())) {
        return 'Enter a valid administrator email address.';
      }
      if (!passwordRules.every((r) => r.ok)) {
        return 'Choose a stronger password that satisfies all listed rules.';
      }
    }
    if (current === 5) {
      if (!companyName.trim()) return 'Enter your business name.';
      if (!websiteUrl.trim().startsWith('http')) return 'Enter a valid website URL (e.g., https://codicature.com).';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bizEmail.trim())) return 'Enter a valid business email address.';
    }
    if (current === 6 && !smtpSkip && smtpEnabled) {
      if (!smtpHost.trim() || !smtpUser.trim() || !smtpPass) {
        return 'Enter SMTP host, username, and password — or choose "Skip SMTP for now".';
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(smtpFromEmail.trim())) {
        return 'Enter a valid sender email address.';
      }
    }
    return null;
  };

  const handleNext = () => {
    const err = canLeaveStep(step);
    if (err) {
      setStepError(err);
      return;
    }
    setStepError('');
    setStep((s) => Math.min(8, s + 1));
  };

  const handleBack = () => {
    setStepError('');
    setStep((s) => Math.max(1, s - 1));
  };

  const handleRunAuthorizedEnvInstall = async (e: React.FormEvent) => {
    e.preventDefault();
    setInstallError('');
    if (!preflight?.ready_to_install) {
      setInstallError('Resolve preflight checks before installing.');
      return;
    }
    if (!confirmEmptyDb) {
      setInstallError(`Confirm initializing the empty ${preflight.expected_database_name || 'u732498060_codisite'} database.`);
      return;
    }
    const adminErr = canLeaveStep(4);
    if (adminErr) {
      setInstallError(adminErr);
      return;
    }
    const bizErr = canLeaveStep(5);
    if (bizErr) {
      setInstallError(bizErr);
      return;
    }
    setInstalling(true);
    try {
      const res = await runAuthorizedEnvInstall(installToken, {
        admin: {
          username: adminUsername.trim(),
          full_name: adminFullName.trim(),
          email: adminEmail.trim(),
          password: adminPassword,
        },
        business: {
          company_name: companyName.trim(),
          website_url: websiteUrl.trim().replace(/\/+$/, ''),
          currency: currency.trim() || 'INR',
          timezone: timezone.trim() || 'Asia/Kolkata',
          email: bizEmail.trim(),
          logo_url: logoUrl.trim(),
          phone: bizPhone.trim(),
          address: bizAddress.trim(),
          gstin: bizGstin.trim().toUpperCase(),
        },
      });
      setInstallResult(res);
      setPostDiag(res.diagnostics || null);
      // Clear sensitive inputs immediately
      setDbPass('');
      setAdminPassword('');
      setAdminConfirm('');
      setSmtpPass('');
      setInstallToken('');
      // Re-run read-only live database diagnostics after installation
      try {
        setLivePostCheck(await testDatabaseConnection());
      } catch {
        // Post-install snapshot from server response remains visible
      }
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : 'Authorized database installation failed.');
    } finally {
      setInstalling(false);
    }
  };

  const handleRunInstall = async () => {
    setInstallError('');
    setInstalling(true);
    try {
      const res = await runFullWebInstall(installToken, {
        db: {
          host: dbHost.trim(),
          port: Number(dbPort) || 3306,
          name: dbName.trim(),
          user: dbUser.trim(),
          pass: dbPass,
          charset: dbCharset.trim() || 'utf8mb4',
        },
        admin: {
          username: adminUsername.trim(),
          full_name: adminFullName.trim(),
          email: adminEmail.trim(),
          password: adminPassword,
        },
        business: {
          company_name: companyName.trim(),
          website_url: websiteUrl.trim().replace(/\/+$/, ''),
          currency: currency.trim() || 'INR',
          timezone: timezone.trim() || 'Asia/Kolkata',
          email: bizEmail.trim(),
          logo_url: logoUrl.trim(),
          phone: bizPhone.trim(),
          address: bizAddress.trim(),
          gstin: bizGstin.trim().toUpperCase(),
        },
        smtp: {
          skip: smtpSkip,
          enabled: !smtpSkip && smtpEnabled,
          host: smtpHost.trim(),
          port: Number(smtpPort) || 465,
          encryption: smtpEncryption,
          user: smtpUser.trim(),
          pass: smtpPass,
          from_name: smtpFromName.trim() || companyName.trim() || 'codiCature',
          from_email: smtpFromEmail.trim() || smtpUser.trim(),
        },
      });
      setInstallResult(res);
      setDbPass('');
      setAdminPassword('');
      setAdminConfirm('');
      setSmtpPass('');
      setInstallToken('');
      try {
        setLivePostCheck(await testDatabaseConnection());
      } catch {
        // Ignore secondary diagnostic read error
      }
    } catch (err) {
      setInstallError(err instanceof Error ? err.message : 'Installation failed. Check database credentials and try again.');
    } finally {
      setInstalling(false);
    }
  };

  // Shell wrapper matching codiCature light Apple aesthetic
  const renderShell = (children: React.ReactNode, subtitle = 'One-Click Hostinger Production Setup') => (
    <div className="min-h-screen bg-[#F5F5F7] text-[#1D1D1F] flex flex-col">
      <header className="sticky top-0 z-20 border-b border-[#1D1D1F]/8 bg-white/80 backdrop-blur-xl">
        <div className="max-w-5xl mx-auto px-5 h-16 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#123B5D] text-white flex items-center justify-center font-bold text-sm">
              cC
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-[#1D1D1F]">codiCature Setup</div>
              <div className="text-xs text-[#6E6E73]">{subtitle}</div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className={btnSecondaryCls}
          >
            Back to Website
          </button>
        </div>
      </header>
      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">{children}</main>
      <footer className="py-6 text-center text-xs text-[#6E6E73]">
        codiCature · Secure Server-Side MySQL &amp; PHP Installer
      </footer>
    </div>
  );

  if (statusLoading) {
    return renderShell(
      <div className="max-w-lg mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-10 text-center shadow-sm">
        <Loader2 className="w-8 h-8 text-[#007AFF] animate-spin mx-auto mb-4" />
        <h1 className="text-xl font-bold text-[#1D1D1F]">Checking installation status</h1>
        <p className="text-sm text-[#6E6E73] mt-2">Connecting securely to the server installer endpoint...</p>
      </div>
    );
  }

  if (status && !status.isLive) {
    return renderShell(
      <div className="max-w-xl mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-8 sm:p-10 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#007AFF] flex items-center justify-center mb-5">
          <Server className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Preview Mode Detected</h1>
        <p className="text-sm text-[#6E6E73] mt-2 leading-relaxed">
          {status.error ||
            'The guided installer executes against the live PHP and MySQL server on Hostinger. No database or server checks are simulated in this preview.'}
        </p>
        <div className="mt-6 rounded-2xl bg-[#F5F5F7] p-4 text-xs text-[#1D1D1F]/80 space-y-1.5">
          <p className="font-semibold text-[#1D1D1F]">When deployed to Hostinger:</p>
          <p>1. GitHub Actions builds and publishes the production branch.</p>
          <p>2. Hostinger pulls the production branch automatically.</p>
          <p>3. Visit <span className="font-mono font-semibold">https://codicature.com/install</span> to run all 8 setup steps.</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={() => onNavigate('/admin')} className={btnPrimaryCls}>
            Open Admin Preview
          </button>
          <button type="button" onClick={() => onNavigate('/')} className={btnSecondaryCls}>
            View Public Website
          </button>
        </div>
      </div>
    );
  }

  if (status && (status.state === 'installed_locked' || status.is_installed || status.locked)) {
    return renderShell(
      <div className="max-w-xl mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-8 sm:p-10 text-center shadow-sm">
        <div className="w-14 h-14 rounded-2xl bg-[#F0FDF4] text-[#15803D] flex items-center justify-center mx-auto mb-5">
          <Lock className="w-7 h-7" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Installation Completed &amp; Locked</h1>
        <p className="text-sm text-[#6E6E73] mt-2 leading-relaxed">
          codiCature is already installed and locked. Redirecting you to the administrator login page…
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button type="button" onClick={() => onNavigate('/admin')} className={btnAccentCls}>
            Go to Admin Login
          </button>
          <button type="button" onClick={() => onNavigate('/')} className={btnSecondaryCls}>
            View Public Website
          </button>
        </div>
      </div>,
      'Installer Permanently Locked'
    );
  }

  // API connectivity / HTTP 404 / HTTP 500 error — NEVER treat as uninstalled or missing INSTALL_TOKEN
  if (status && (status.state === 'api_error' || !status.ok)) {
    return renderShell(
      <div className="max-w-2xl mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-8 sm:p-10 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#FEF2F2] text-[#DC2626] flex items-center justify-center mb-5">
          <AlertCircle className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Unable to Verify Installation Status</h1>
        <p className="text-sm text-[#6E6E73] mt-2 leading-relaxed">
          The installer status endpoint could not be reached. This does <strong>not</strong> mean your application is
          uninstalled or missing <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 rounded">INSTALL_TOKEN</code>.
          Your database and administrator account have not been modified.
        </p>
        <div className="mt-5 rounded-2xl bg-[#FEF2F2] border border-[#DC2626]/20 p-4 text-xs text-[#991B1B] space-y-1.5">
          <div className="font-mono font-bold">
            {status.http_status ? `HTTP ${status.http_status}` : 'Network Error'} · {status.endpoint || '/api/install.php'}
          </div>
          <p>{status.error || 'The server returned an unexpected response while checking installation status.'}</p>
        </div>
        <div className="mt-5 rounded-2xl bg-[#F5F5F7] p-4 text-xs text-[#515154] space-y-1">
          <p className="font-semibold text-[#1D1D1F]">What to check:</p>
          <p>• Confirm the compiled <code className="font-mono">production</code> branch is deployed with <code className="font-mono">/api/install.php</code> and <code className="font-mono">/api/auth.php</code> at the web root.</p>
          <p>• If codiCature is already installed, sign in directly via the Admin Console below.</p>
        </div>
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={loadStatus} className={btnPrimaryCls}>
            <RefreshCw className="w-4 h-4" />
            Retry Status Check
          </button>
          <button type="button" onClick={() => onNavigate('/admin')} className={btnAccentCls}>
            Go to Admin Login
          </button>
          <button type="button" onClick={() => onNavigate('/')} className={btnSecondaryCls}>
            View Public Website
          </button>
        </div>
      </div>,
      'API Connectivity Error'
    );
  }

  // Strictly reached ONLY when /api/install.php?action=status confirmed ok:true, is_installed:false, locked:false
  if (status && status.state === 'uninstalled' && !status.token_configured) {
    return renderShell(
      <div className="max-w-2xl mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-8 sm:p-10 shadow-sm">
        <div className="w-12 h-12 rounded-2xl bg-[#FEF3C7] text-[#B45309] flex items-center justify-center mb-5">
          <KeyRound className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">One-Time Setup Token Required</h1>
        <p className="text-sm text-[#6E6E73] mt-2 leading-relaxed">
          To prevent unauthorized visitors from claiming your site before you do, set a temporary{' '}
          <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 rounded">INSTALL_TOKEN</code> (at least 12
          characters) in your private server <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 rounded">.env</code>{' '}
          file located one level <strong>above</strong> <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 rounded">public_html</code>.
        </p>
        <div className="mt-5 rounded-2xl bg-[#123B5D] text-white/95 p-4 font-mono text-xs overflow-x-auto leading-relaxed">
          <div># Example: /home/u732498060/domains/codicature.com/.env (chmod 600)</div>
          <div className="mt-1 text-[#93C5FD]">INSTALL_TOKEN=replace-with-a-random-24-char-token</div>
        </div>
        <p className="text-xs text-[#6E6E73] mt-4">
          You do not need to enter your database password in that file — the wizard will collect it securely and
          automatically invalidate <code className="font-mono">INSTALL_TOKEN</code> as soon as installation finishes.
        </p>
        {status.error && (
          <div className="mt-4 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{status.error}</span>
          </div>
        )}
        <div className="mt-6 flex flex-wrap gap-3">
          <button type="button" onClick={loadStatus} className={btnPrimaryCls}>
            <RefreshCw className="w-4 h-4" />
            Re-check Setup Status
          </button>
          <button type="button" onClick={() => onNavigate('/')} className={btnSecondaryCls}>
            Return Home
          </button>
        </div>
      </div>
    );
  }

  // Token verification gate
  if (!tokenVerified) {
    return renderShell(
      <form
        onSubmit={handleVerifyToken}
        className="max-w-lg mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-8 sm:p-10 shadow-sm"
      >
        <div className="w-12 h-12 rounded-2xl bg-[#EFF6FF] text-[#007AFF] flex items-center justify-center mb-5">
          <KeyRound className="w-6 h-6" />
        </div>
        <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Unlock Installation Wizard</h1>
        <p className="text-sm text-[#6E6E73] mt-2 leading-relaxed">
          Enter the one-time <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 rounded">INSTALL_TOKEN</code>{' '}
          configured in your private Hostinger <code className="font-mono text-xs bg-[#F5F5F7] px-1.5 py-0.5 rounded">.env</code>{' '}
          file to start the 8-step setup.
        </p>

        <div className="mt-6">
          <label htmlFor="install-token" className={labelCls}>
            Installation Token
          </label>
          <div className="relative">
            <input
              id="install-token"
              type={showToken ? 'text' : 'password'}
              value={installToken}
              onChange={(e) => setInstallToken(e.target.value)}
              placeholder="Paste your temporary INSTALL_TOKEN"
              autoComplete="off"
              className={`${inputCls} pr-10`}
              required
            />
            <button
              type="button"
              onClick={() => setShowToken((v) => !v)}
              className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
              aria-label={showToken ? 'Hide token' : 'Show token'}
            >
              {showToken ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {tokenError && (
          <div className="mt-4 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{tokenError}</span>
          </div>
        )}

        <button type="submit" disabled={tokenBusy} className={`${btnAccentCls} w-full mt-6 py-2.5`}>
          {tokenBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <ArrowRight className="w-4 h-4" />}
          {tokenBusy ? 'Verifying...' : 'Start 8-Step Setup'}
        </button>
      </form>
    );
  }

  // Final success view after Step 8 finishes
  if (installResult) {
    return renderShell(
      <div className="max-w-2xl mx-auto rounded-3xl bg-white border border-[#1D1D1F]/8 p-8 sm:p-10 shadow-sm text-center">
        <div className="w-16 h-16 rounded-2xl bg-[#F0FDF4] text-[#15803D] flex items-center justify-center mx-auto mb-5">
          <CheckCircle2 className="w-8 h-8" />
        </div>
        <h1 className="text-3xl font-bold tracking-tight text-[#1D1D1F]">codiCature Is Ready</h1>
        <p className="text-sm text-[#6E6E73] mt-2 leading-relaxed max-w-lg mx-auto">
          {installResult.message ||
            'Your database, default website content, administrator account, and private server configuration are installed and locked.'}
        </p>

        <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-3 text-left">
          <div className="rounded-2xl bg-[#F5F5F7] p-4">
            <div className="text-xs text-[#6E6E73]">Schema Version</div>
            <div className="text-base font-bold text-[#1D1D1F] mt-1">{installResult.schema_version}</div>
          </div>
          <div className="rounded-2xl bg-[#F5F5F7] p-4">
            <div className="text-xs text-[#6E6E73]">Tables Ready</div>
            <div className="text-base font-bold text-[#1D1D1F] mt-1">
              {postDiag ? `${postDiag.total_tables} / ${postDiag.required_tables_count}` : livePostCheck?.total_tables ?? '—'}
            </div>
          </div>
          <div className="rounded-2xl bg-[#F5F5F7] p-4">
            <div className="text-xs text-[#6E6E73]">Migrations Applied</div>
            <div className="text-base font-bold text-[#1D1D1F] mt-1">
              {installResult.migrations_applied.length}
              {postDiag ? ` (${postDiag.pending_migrations_count} pending)` : ''}
            </div>
          </div>
          <div className="rounded-2xl bg-[#F5F5F7] p-4">
            <div className="text-xs text-[#6E6E73]">Super Admin</div>
            <div className="text-base font-bold text-[#1D1D1F] mt-1 font-mono">{installResult.admin_username}</div>
          </div>
        </div>

        {(postDiag || livePostCheck) && (
          <div className="mt-4 rounded-2xl border border-[#1D1D1F]/8 bg-[#F5F5F7]/70 p-4 text-left text-xs grid grid-cols-2 sm:grid-cols-4 gap-3 font-mono">
            <div>
              <span className="text-[#6E6E73] block">Database</span>
              {postDiag?.database_name || livePostCheck?.database_name || 'Verified'}
            </div>
            <div>
              <span className="text-[#6E6E73] block">SELECT 1</span>
              {(postDiag?.select_1_ok ?? livePostCheck?.database?.select_1_ok) ? 'Passed' : 'Checked'}
            </div>
            <div>
              <span className="text-[#6E6E73] block">Privileges</span>
              {(postDiag?.privileges_verified ?? livePostCheck?.privileges_verified) ? 'Verified' : 'Checked'}
            </div>
            <div>
              <span className="text-[#6E6E73] block">Readiness</span>
              {postDiag?.readiness_state || livePostCheck?.readiness_state || 'initialized'}
            </div>
            {postDiag && (
              <>
                <div>
                  <span className="text-[#6E6E73] block">Roles / Perms</span>
                  {postDiag.roles_count} / {postDiag.permissions_count}
                </div>
                <div>
                  <span className="text-[#6E6E73] block">Settings / Seq.</span>
                  {postDiag.system_settings_count} / {postDiag.invoice_sequences_count}
                </div>
                <div>
                  <span className="text-[#6E6E73] block">Nav / Pages</span>
                  {postDiag.navigation_items_count} / {postDiag.pages_count}
                </div>
                <div>
                  <span className="text-[#6E6E73] block">Templates</span>
                  {postDiag.notification_templates_count} notif · {postDiag.invoice_templates_count} inv
                </div>
              </>
            )}
          </div>
        )}

        <div className="mt-6 rounded-2xl border border-[#16A34A]/20 bg-[#F0FDF4] px-4 py-3 text-xs text-[#166534] text-left">
          <strong>Security locked:</strong> Your existing server <code className="font-mono">.env</code> credentials were preserved untouched,{' '}
          <code className="font-mono">system_install_state</code> is marked installed, a private lock marker was saved outside{' '}
          <code className="font-mono">public_html</code>, and <code className="font-mono">/install</code> is now permanently disabled. No emails were sent to customers.
        </div>

        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={() => onNavigate(installResult.redirect_to || '/admin')}
            className={btnAccentCls}
          >
            Go to Admin Console (/admin)
            <ArrowRight className="w-4 h-4" />
          </button>
          <button type="button" onClick={() => onNavigate('/')} className={btnSecondaryCls}>
            View Public Website
          </button>
        </div>
      </div>,
      'Installation Complete'
    );
  }

  // Authorized One-Click Install using the EXISTING working .env database (never overwrites .env)
  if (wizardMode === 'quick') {
    return renderShell(
      <div className="space-y-6">
        <div className="rounded-3xl bg-white border border-[#1D1D1F]/8 p-6 sm:p-8 shadow-sm space-y-5">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Authorized Database Installation</h1>
              <p className="text-sm text-[#6E6E73] mt-1">
                Uses your existing working <code className="font-mono text-xs">.env</code> MySQL connection without modifying credentials or sending customer emails.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => loadPreflight(installToken)}
                disabled={preflightLoading}
                className={btnSecondaryCls}
              >
                <RefreshCw className={`w-4 h-4 ${preflightLoading ? 'animate-spin' : ''}`} />
                Re-check DB
              </button>
              <button
                type="button"
                onClick={() => setWizardMode('full')}
                className={btnSecondaryCls}
              >
                Custom 8-Step Setup
              </button>
            </div>
          </div>

          {preflightLoading && !preflight && (
            <div className="rounded-2xl bg-[#F5F5F7] p-6 text-center text-sm text-[#6E6E73]">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#007AFF]" />
              Verifying target database, emptiness, migrations, and MySQL privileges...
            </div>
          )}

          {preflight && (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs font-mono">
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">Selected Database</span>
                  <strong className="text-[#1D1D1F]">{preflight.database_name || '—'}</strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">Target Match</span>
                  <strong className={preflight.database_match ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    {preflight.database_match ? 'Confirmed' : 'Mismatch'}
                  </strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">Database Empty</span>
                  <strong className={preflight.is_empty ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    {preflight.is_empty ? 'Yes (0 tables)' : `No (${preflight.total_tables} tables)`}
                  </strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">Privileges</span>
                  <strong className={preflight.privileges_verified ? 'text-[#15803D]' : 'text-[#B91C1C]'}>
                    {preflight.privileges_verified ? 'Verified' : 'Missing'}
                  </strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">Tables To Create</span>
                  <strong className="text-[#1D1D1F]">{preflight.required_tables_count}</strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">Pending Migrations</span>
                  <strong className="text-[#1D1D1F]">{preflight.pending_migrations_count}</strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">MySQL / Latency</span>
                  <strong className="text-[#1D1D1F]">
                    {preflight.mysql_version || '—'} · {preflight.connection_time_ms ?? 0} ms
                  </strong>
                </div>
                <div className="rounded-2xl bg-[#F5F5F7] p-3.5">
                  <span className="text-[#6E6E73] block">.env File</span>
                  <strong className="text-[#15803D]">Preserved</strong>
                </div>
              </div>

              {preflight.ready_to_install ? (
                <div className="rounded-2xl border border-[#16A34A]/20 bg-[#F0FDF4] px-4 py-3 text-xs text-[#166534] flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>
                    Verified ready: <strong>{preflight.database_name}</strong> is empty and authorized. Clicking{' '}
                    <strong>Install Database</strong> runs <code className="font-mono">codicature_schema.sql</code>, creates all{' '}
                    {preflight.required_tables_count} tables, applies {preflight.pending_migrations_count} migration(s), seeds roles, permissions, GST &amp; invoice sequences, CMS navigation/pages, and notification templates, creates your Super Admin, and locks the installer permanently.
                  </span>
                </div>
              ) : (
                <div className="rounded-2xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2.5">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{preflightError || preflight.error || 'Preflight verification failed.'}</span>
                </div>
              )}
            </>
          )}

          {!preflight && preflightError && (
            <div className="rounded-2xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{preflightError}</span>
            </div>
          )}
        </div>

        <form
          onSubmit={handleRunAuthorizedEnvInstall}
          className="rounded-3xl bg-white border border-[#1D1D1F]/8 p-6 sm:p-8 shadow-sm space-y-6"
        >
          <div>
            <h2 className="text-lg font-bold text-[#1D1D1F]">1. Initial Super Administrator Account</h2>
            <p className="text-xs text-[#6E6E73] mt-0.5">
              Stored strictly as a strong one-way PHP password hash. No default password is ever created.
            </p>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="q-admin-user" className={labelCls}>Username</label>
                <input id="q-admin-user" type="text" value={adminUsername} onChange={(e) => setAdminUsername(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="q-admin-name" className={labelCls}>Full Name</label>
                <input id="q-admin-name" type="text" value={adminFullName} onChange={(e) => setAdminFullName(e.target.value)} className={inputCls} required />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="q-admin-email" className={labelCls}>Email Address</label>
                <input id="q-admin-email" type="email" value={adminEmail} onChange={(e) => setAdminEmail(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="q-admin-pass" className={labelCls}>Strong Password</label>
                <div className="relative">
                  <input
                    id="q-admin-pass"
                    type={showAdminPass ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    autoComplete="new-password"
                    className={`${inputCls} pr-10`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                    aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                  >
                    {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="q-admin-confirm" className={labelCls}>Confirm Password</label>
                <input
                  id="q-admin-confirm"
                  type={showAdminPass ? 'text' : 'password'}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  autoComplete="new-password"
                  className={inputCls}
                  required
                />
              </div>
            </div>
            <div className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
              {passwordRules.map((rule) => (
                <div key={rule.label} className={`flex items-center gap-2 ${rule.ok ? 'text-[#15803D]' : 'text-[#6E6E73]'}`}>
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>
          </div>

          <div className="pt-4 border-t border-[#1D1D1F]/8">
            <h2 className="text-lg font-bold text-[#1D1D1F]">2. Default Business &amp; GST Settings</h2>
            <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="q-biz-name" className={labelCls}>Company Name</label>
                <input id="q-biz-name" type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="q-biz-url" className={labelCls}>Website URL</label>
                <input id="q-biz-url" type="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="q-biz-currency" className={labelCls}>Default Currency</label>
                <select id="q-biz-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={selectCls}>
                  <option value="INR">INR (Indian Rupee)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="EUR">EUR (Euro)</option>
                </select>
              </div>
              <div>
                <label htmlFor="q-biz-tz" className={labelCls}>Timezone</label>
                <select id="q-biz-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} className={selectCls}>
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
              <div>
                <label htmlFor="q-biz-email" className={labelCls}>Contact Email</label>
                <input id="q-biz-email" type="email" value={bizEmail} onChange={(e) => setBizEmail(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="q-biz-gstin" className={labelCls}>GSTIN (Optional)</label>
                <input id="q-biz-gstin" type="text" value={bizGstin} onChange={(e) => setBizGstin(e.target.value)} placeholder="33XXXXX0000X1Z5" className={inputCls} />
              </div>
              <div>
                <label htmlFor="q-biz-phone" className={labelCls}>Phone (Optional)</label>
                <input id="q-biz-phone" type="text" value={bizPhone} onChange={(e) => setBizPhone(e.target.value)} placeholder="+91 ..." className={inputCls} />
              </div>
              <div>
                <label htmlFor="q-biz-address" className={labelCls}>Business Address</label>
                <input id="q-biz-address" type="text" value={bizAddress} onChange={(e) => setBizAddress(e.target.value)} className={inputCls} />
              </div>
            </div>
          </div>

          <label className="flex items-start gap-2.5 rounded-2xl bg-[#F5F5F7] p-4 text-xs text-[#1D1D1F] cursor-pointer">
            <input
              type="checkbox"
              checked={confirmEmptyDb}
              onChange={(e) => setConfirmEmptyDb(e.target.checked)}
              className="mt-0.5 rounded border-[#1D1D1F]/25"
            />
            <span>
              I confirm initializing the empty database{' '}
              <strong className="font-mono">{preflight?.expected_database_name || 'u732498060_codisite'}</strong> with all 62 tables, 3 pending migrations, roles &amp; permissions, GST/invoice sequences, CMS navigation &amp; content, and notification templates. Existing <code className="font-mono">.env</code> credentials will remain untouched and no emails will be sent to customers.
            </span>
          </label>

          {installError && (
            <div className="rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{installError}</span>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="submit"
              disabled={installing || !preflight?.ready_to_install || !confirmEmptyDb}
              className={`${btnAccentCls} px-7 py-3 text-sm`}
            >
              {installing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
              {installing ? 'Installing Database...' : 'Install Database'}
            </button>
            <a href="/install.php" className="text-xs font-semibold text-[#6E6E73] hover:text-[#1D1D1F] underline">
              Use Standalone PHP Installer (/install.php)
            </a>
          </div>
        </form>
      </div>,
      'Authorized Database Installation'
    );
  }

  return renderShell(
    <div className="space-y-6">
      {/* 8-step stepper bar */}
      <nav aria-label="Installation steps" className="rounded-2xl bg-white border border-[#1D1D1F]/8 p-3 sm:p-4 shadow-sm overflow-x-auto">
        <ol className="flex items-center justify-between gap-2 min-w-[680px]">
          {STEPS.map((s) => {
            const Icon = s.icon;
            const active = step === s.num;
            const done = step > s.num;
            return (
              <li key={s.num} className="flex-1 flex flex-col items-center gap-1.5">
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center transition ${
                    done
                      ? 'bg-[#15803D] text-white'
                      : active
                        ? 'bg-[#007AFF] text-white shadow-sm'
                        : 'bg-[#F5F5F7] text-[#6E6E73]'
                  }`}
                >
                  {done ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                </div>
                <span
                  className={`text-[11px] font-semibold whitespace-nowrap ${
                    active ? 'text-[#007AFF]' : done ? 'text-[#15803D]' : 'text-[#6E6E73]'
                  }`}
                >
                  {s.num}. {s.title}
                </span>
              </li>
            );
          })}
        </ol>
      </nav>

      {/* Active step card */}
      <div className="rounded-3xl bg-white border border-[#1D1D1F]/8 p-6 sm:p-8 shadow-sm">
        {/* STEP 1: Server Requirements */}
        {step === 1 && (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Server Requirements</h2>
                <p className="text-sm text-[#6E6E73] mt-1">
                  Verifying PHP extensions, application files, writable uploads, and private storage outside{' '}
                  <code className="font-mono text-xs">public_html</code>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => runRequirementsCheck(installToken)}
                disabled={reqLoading}
                className={btnSecondaryCls}
              >
                <RefreshCw className={`w-4 h-4 ${reqLoading ? 'animate-spin' : ''}`} />
                Re-run Checks
              </button>
            </div>

            {reqError && (
              <div className="mt-5 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{reqError}</span>
              </div>
            )}

            <div className="mt-6 divide-y divide-[#1D1D1F]/8 rounded-2xl border border-[#1D1D1F]/8 overflow-hidden">
              {reqLoading && reqChecks.length === 0 ? (
                <div className="p-8 text-center text-sm text-[#6E6E73]">
                  <Loader2 className="w-5 h-5 animate-spin mx-auto mb-2 text-[#007AFF]" />
                  Checking server environment...
                </div>
              ) : (
                reqChecks.map((check) => (
                  <div key={check.key} className="px-4 py-3.5 flex items-start justify-between gap-4 bg-white">
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-[#1D1D1F]">{check.label}</div>
                      <div className="text-xs text-[#6E6E73] mt-0.5 break-words">{check.detail}</div>
                    </div>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold shrink-0 ${
                        check.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {check.ok ? <CheckCircle2 className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                      {check.ok ? 'Pass' : 'Fail'}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* STEP 2: Database Configuration */}
        {step === 2 && (
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Database Configuration</h2>
            <p className="text-sm text-[#6E6E73] mt-1">
              Enter your Hostinger MySQL password below. It is tested live via PDO and saved only in your private server{' '}
              <code className="font-mono text-xs">.env</code> file — never inside source code or browser storage.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="db-engine" className={labelCls}>Database Engine</label>
                <input id="db-engine" type="text" value="MySQL" readOnly className={`${inputCls} bg-[#F5F5F7] text-[#6E6E73]`} />
              </div>
              <div>
                <label htmlFor="db-charset" className={labelCls}>Charset</label>
                <input
                  id="db-charset"
                  type="text"
                  value={dbCharset}
                  onChange={(e) => {
                    setDbCharset(e.target.value);
                    resetDbTest();
                  }}
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                  <label htmlFor="db-host" className="text-xs font-semibold text-[#1D1D1F]/75">Database Host</label>
                  <div className="flex items-center gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        setDbHost('localhost');
                        resetDbTest();
                      }}
                      className={`font-semibold cursor-pointer ${dbHost === 'localhost' ? 'text-[#007AFF] underline' : 'text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                    >
                      localhost
                    </button>
                    <span className="text-[#1D1D1F]/20">|</span>
                    <button
                      type="button"
                      onClick={() => {
                        setDbHost('srv1493.hstgr.io');
                        resetDbTest();
                      }}
                      className={`font-semibold cursor-pointer ${dbHost === 'srv1493.hstgr.io' ? 'text-[#007AFF] underline' : 'text-[#6E6E73] hover:text-[#1D1D1F]'}`}
                    >
                      srv1493.hstgr.io
                    </button>
                  </div>
                </div>
                <input
                  id="db-host"
                  type="text"
                  value={dbHost}
                  onChange={(e) => {
                    setDbHost(e.target.value);
                    resetDbTest();
                  }}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label htmlFor="db-port" className={labelCls}>Database Port</label>
                <input
                  id="db-port"
                  type="number"
                  value={dbPort}
                  onChange={(e) => {
                    setDbPort(e.target.value);
                    resetDbTest();
                  }}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor="db-name" className={labelCls}>Database Name</label>
                <input
                  id="db-name"
                  type="text"
                  value={dbName}
                  onChange={(e) => {
                    setDbName(e.target.value);
                    resetDbTest();
                  }}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label htmlFor="db-user" className={labelCls}>Database Username</label>
                <input
                  id="db-user"
                  type="text"
                  value={dbUser}
                  onChange={(e) => {
                    setDbUser(e.target.value);
                    resetDbTest();
                  }}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label htmlFor="db-pass" className={labelCls}>Database Password</label>
                <div className="relative">
                  <input
                    id="db-pass"
                    type={showDbPass ? 'text' : 'password'}
                    value={dbPass}
                    onChange={(e) => {
                      setDbPass(e.target.value);
                      resetDbTest();
                    }}
                    placeholder="Enter Hostinger MySQL password"
                    autoComplete="new-password"
                    className={`${inputCls} pr-10`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowDbPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                    aria-label={showDbPass ? 'Hide password' : 'Show password'}
                  >
                    {showDbPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-wrap items-center gap-3">
              <button type="button" onClick={handleTestDb} disabled={dbTesting || !dbPass} className={btnPrimaryCls}>
                {dbTesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Database className="w-4 h-4" />}
                {dbTesting ? 'Testing Connection...' : 'Test Database Connection'}
              </button>
            </div>

            {dbTest && (
              <div
                className={`mt-5 rounded-2xl border px-4 py-3.5 text-sm ${
                  dbTest.ok && dbTest.db_state !== 'other_non_empty' && dbTest.privileges_ok !== false
                    ? 'border-[#16A34A]/20 bg-[#F0FDF4] text-[#166534]'
                    : 'border-[#DC2626]/20 bg-[#FEF2F2] text-[#991B1B]'
                }`}
              >
                <div className="flex items-start gap-2.5">
                  {dbTest.ok && dbTest.db_state !== 'other_non_empty' && dbTest.privileges_ok !== false ? (
                    <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-1 text-xs leading-relaxed">
                    <div className="font-semibold text-sm">{dbTest.message || dbTest.error}</div>
                    {dbTest.ok && (
                      <div>
                        MySQL {dbTest.server_version || 'connected'} · Charset: {dbTest.charset || dbCharset} · Tables:{' '}
                        {dbTest.tables_count ?? 0} · State:{' '}
                        <span className="font-semibold">
                          {dbTest.db_state === 'empty'
                            ? 'Empty (fresh install)'
                            : dbTest.db_state === 'codicature'
                              ? 'Existing codiCature database (safe upgrade)'
                              : 'Contains unrelated tables (blocked)'}
                        </span>
                      </div>
                    )}
                    {dbTest.privileges_ok === false && dbTest.missing_grants?.length ? (
                      <div>Missing required grants: {dbTest.missing_grants.join(', ')}</div>
                    ) : null}
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* STEP 3: Automatic Database Installation Plan */}
        {step === 3 && (
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Automatic Database Installation</h2>
            <p className="text-sm text-[#6E6E73] mt-1">
              No manual phpMyAdmin SQL import is required. During Step 8, the server installer will safely run these
              database actions inside an advisory lock:
            </p>

            <div className="mt-6 rounded-2xl bg-[#F5F5F7] p-5 space-y-3 text-sm text-[#1D1D1F]/85">
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                <span>
                  Target state:{' '}
                  <strong className="text-[#1D1D1F]">
                    {dbTest?.db_state === 'codicature'
                      ? 'Existing codiCature database — a validated gzip backup is created automatically before applying updates.'
                      : 'Fresh empty database — creates all codiCature tables safely using IF NOT EXISTS.'}
                  </strong>
                </span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                <span>Applies all pending schema migrations with SHA-256 checksum tracking.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                <span>Seeds 7 roles, module permissions, GST &amp; non-GST defaults, invoice sequences, and email templates.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                <span>Preserves any existing website content, client records, invoices, and backups.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[#15803D] shrink-0 mt-0.5" />
                <span>Sends zero emails to clients during installation or database updates.</span>
              </div>
            </div>
          </div>
        )}

        {/* STEP 4: Administrator Setup */}
        {step === 4 && (
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Administrator Account</h2>
            <p className="text-sm text-[#6E6E73] mt-1">
              Create your primary Super Administrator login. Passwords are stored strictly as strong one-way PHP hashes.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="admin-user" className={labelCls}>Username</label>
                <input
                  id="admin-user"
                  type="text"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label htmlFor="admin-name" className={labelCls}>Full Name</label>
                <input
                  id="admin-name"
                  type="text"
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  className={inputCls}
                  required
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="admin-email" className={labelCls}>Email Address</label>
                <input
                  id="admin-email"
                  type="email"
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className={inputCls}
                  required
                />
              </div>
              <div>
                <label htmlFor="admin-pass" className={labelCls}>Strong Password</label>
                <div className="relative">
                  <input
                    id="admin-pass"
                    type={showAdminPass ? 'text' : 'password'}
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    autoComplete="new-password"
                    className={`${inputCls} pr-10`}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowAdminPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                    aria-label={showAdminPass ? 'Hide password' : 'Show password'}
                  >
                    {showAdminPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
              <div>
                <label htmlFor="admin-confirm" className={labelCls}>Confirm Password</label>
                <input
                  id="admin-confirm"
                  type={showAdminPass ? 'text' : 'password'}
                  value={adminConfirm}
                  onChange={(e) => setAdminConfirm(e.target.value)}
                  autoComplete="new-password"
                  className={inputCls}
                  required
                />
              </div>
            </div>

            <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
              {passwordRules.map((rule) => (
                <div
                  key={rule.label}
                  className={`flex items-center gap-2 ${rule.ok ? 'text-[#15803D]' : 'text-[#6E6E73]'}`}
                >
                  <CheckCircle2 className={`w-3.5 h-3.5 shrink-0 ${rule.ok ? 'opacity-100' : 'opacity-30'}`} />
                  <span>{rule.label}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* STEP 5: Business Configuration */}
        {step === 5 && (
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Business Configuration</h2>
            <p className="text-sm text-[#6E6E73] mt-1">
              These defaults populate your public site header/footer, invoices, and quotations. You can update them any
              time inside Admin Settings.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label htmlFor="biz-name" className={labelCls}>Business Name</label>
                <input id="biz-name" type="text" value={companyName} onChange={(e) => setCompanyName(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="biz-url" className={labelCls}>Website URL</label>
                <input id="biz-url" type="url" value={websiteUrl} onChange={(e) => setWebsiteUrl(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="biz-currency" className={labelCls}>Default Currency</label>
                <select id="biz-currency" value={currency} onChange={(e) => setCurrency(e.target.value)} className={selectCls}>
                  <option value="INR">INR (Indian Rupee)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="EUR">EUR (Euro)</option>
                </select>
              </div>
              <div>
                <label htmlFor="biz-tz" className={labelCls}>Timezone</label>
                <select id="biz-tz" value={timezone} onChange={(e) => setTimezone(e.target.value)} className={selectCls}>
                  <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                  <option value="UTC">UTC</option>
                </select>
              </div>
              <div>
                <label htmlFor="biz-email" className={labelCls}>Contact Email</label>
                <input id="biz-email" type="email" value={bizEmail} onChange={(e) => setBizEmail(e.target.value)} className={inputCls} required />
              </div>
              <div>
                <label htmlFor="biz-phone" className={labelCls}>Phone (Optional)</label>
                <input id="biz-phone" type="text" value={bizPhone} onChange={(e) => setBizPhone(e.target.value)} placeholder="+91 ..." className={inputCls} />
              </div>
              <div>
                <label htmlFor="biz-gstin" className={labelCls}>GSTIN (Optional)</label>
                <input id="biz-gstin" type="text" value={bizGstin} onChange={(e) => setBizGstin(e.target.value)} placeholder="33XXXXX0000X1Z5" className={inputCls} />
              </div>
              <div>
                <label htmlFor="biz-logo" className={labelCls}>Logo URL (Optional)</label>
                <input id="biz-logo" type="url" value={logoUrl} onChange={(e) => setLogoUrl(e.target.value)} placeholder="https://codicature.com/..." className={inputCls} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="biz-address" className={labelCls}>Business Address</label>
                <input id="biz-address" type="text" value={bizAddress} onChange={(e) => setBizAddress(e.target.value)} className={inputCls} />
              </div>
            </div>
          </div>
        )}

        {/* STEP 6: SMTP Configuration */}
        {step === 6 && (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div>
                <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">SMTP Email Configuration</h2>
                <p className="text-sm text-[#6E6E73] mt-1">
                  Pre-configured for Hostinger Email. WhatsApp notifications remain disabled by default until you add
                  API credentials later in Admin.
                </p>
              </div>
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] cursor-pointer">
                <input
                  type="checkbox"
                  checked={smtpSkip}
                  onChange={(e) => {
                    setSmtpSkip(e.target.checked);
                    setStepError('');
                  }}
                  className="rounded border-[#1D1D1F]/25"
                />
                Skip SMTP for now
              </label>
            </div>

            {smtpSkip ? (
              <div className="mt-6 rounded-2xl bg-[#F5F5F7] p-5 text-sm text-[#6E6E73]">
                SMTP setup will be skipped. You can enable authenticated Hostinger SMTP later inside{' '}
                <strong className="text-[#1D1D1F]">Admin → Hostinger Setup</strong>.
              </div>
            ) : (
              <>
                <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#1D1D1F] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={smtpEnabled}
                        onChange={(e) => setSmtpEnabled(e.target.checked)}
                        className="rounded border-[#1D1D1F]/25"
                      />
                      Enable authenticated SMTP delivery
                    </label>
                  </div>
                  <div>
                    <label htmlFor="smtp-host" className={labelCls}>SMTP Host</label>
                    <input id="smtp-host" type="text" value={smtpHost} onChange={(e) => setSmtpHost(e.target.value)} className={inputCls} />
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="smtp-port" className={labelCls}>Port</label>
                      <input
                        id="smtp-port"
                        type="number"
                        value={smtpPort}
                        onChange={(e) => setSmtpPort(e.target.value)}
                        className={inputCls}
                      />
                    </div>
                    <div>
                      <label htmlFor="smtp-enc" className={labelCls}>Encryption</label>
                      <select
                        id="smtp-enc"
                        value={smtpEncryption}
                        onChange={(e) => {
                          const enc = e.target.value;
                          setSmtpEncryption(enc);
                          setSmtpPort(enc === 'ssl' ? '465' : '587');
                        }}
                        className={selectCls}
                      >
                        <option value="ssl">SSL (465)</option>
                        <option value="tls">TLS (587)</option>
                      </select>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="smtp-user" className={labelCls}>SMTP Username</label>
                    <input id="smtp-user" type="text" value={smtpUser} onChange={(e) => setSmtpUser(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="smtp-pass" className={labelCls}>SMTP Password</label>
                    <div className="relative">
                      <input
                        id="smtp-pass"
                        type={showSmtpPass ? 'text' : 'password'}
                        value={smtpPass}
                        onChange={(e) => setSmtpPass(e.target.value)}
                        placeholder="Mailbox password"
                        autoComplete="new-password"
                        className={`${inputCls} pr-10`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowSmtpPass((v) => !v)}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-[#6E6E73] hover:text-[#1D1D1F] cursor-pointer"
                        aria-label={showSmtpPass ? 'Hide password' : 'Show password'}
                      >
                        {showSmtpPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </div>
                  <div>
                    <label htmlFor="smtp-from-name" className={labelCls}>From Name</label>
                    <input id="smtp-from-name" type="text" value={smtpFromName} onChange={(e) => setSmtpFromName(e.target.value)} className={inputCls} />
                  </div>
                  <div>
                    <label htmlFor="smtp-from-email" className={labelCls}>From Email</label>
                    <input id="smtp-from-email" type="email" value={smtpFromEmail} onChange={(e) => setSmtpFromEmail(e.target.value)} className={inputCls} />
                  </div>
                </div>

                <div className="mt-6 rounded-2xl bg-[#F5F5F7] p-4">
                  <div className="text-xs font-semibold text-[#1D1D1F] mb-2">Optional Live SMTP Test</div>
                  <div className="flex flex-col sm:flex-row gap-2.5">
                    <input
                      type="email"
                      value={smtpTestTo}
                      onChange={(e) => setSmtpTestTo(e.target.value)}
                      placeholder="Recipient email (e.g., you@gmail.com)"
                      className={inputCls}
                    />
                    <button
                      type="button"
                      onClick={handleTestSmtp}
                      disabled={smtpTesting || !smtpPass}
                      className={btnPrimaryCls}
                    >
                      {smtpTesting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mail className="w-4 h-4" />}
                      {smtpTesting ? 'Sending...' : 'Send Test Email'}
                    </button>
                  </div>
                  {smtpTestResult && (
                    <div
                      className={`mt-3 text-xs flex items-center gap-2 ${
                        smtpTestResult.ok ? 'text-[#15803D]' : 'text-[#B91C1C]'
                      }`}
                    >
                      {smtpTestResult.ok ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>
                        {smtpTestResult.ok
                          ? 'SMTP test email delivered successfully.'
                          : `SMTP test failed (${smtpTestResult.stage}): ${smtpTestResult.error || 'Check credentials.'}`}
                      </span>
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        )}

        {/* STEP 7: Security Configuration */}
        {step === 7 && (
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Security Configuration</h2>
            <p className="text-sm text-[#6E6E73] mt-1">
              Review the automatic security hardening applied by the server. Generated secrets are never displayed in
              the browser or logged.
            </p>

            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div className="rounded-2xl bg-[#F5F5F7] p-4">
                <div className="text-xs text-[#6E6E73]">Server Secrets</div>
                <div className="font-semibold text-[#1D1D1F] mt-1">Auto-generated via CSPRNG</div>
                <div className="text-xs text-[#6E6E73] mt-1">
                  APP_SECRET, CRON_SECRET, and WA_WEBHOOK_VERIFY_TOKEN written strictly server-side.
                </div>
              </div>
              <div className="rounded-2xl bg-[#F5F5F7] p-4">
                <div className="text-xs text-[#6E6E73]">Private Environment File</div>
                <div className="font-semibold text-[#1D1D1F] mt-1">Outside public_html (0600)</div>
                <div className="text-xs text-[#6E6E73] mt-1">
                  Written atomically via temp file + rename so credentials are never web-accessible.
                </div>
              </div>
              <div className="rounded-2xl bg-[#F5F5F7] p-4">
                <div className="text-xs text-[#6E6E73]">Session &amp; Upload Limits</div>
                <div className="font-semibold text-[#1D1D1F] mt-1">8-hour sessions · 20 MB max upload</div>
                <div className="text-xs text-[#6E6E73] mt-1">
                  TOKEN_TTL_HOURS=8 and UPLOAD_MAX_BYTES=20971520; script execution blocked inside /uploads/.
                </div>
              </div>
              <div className="rounded-2xl bg-[#F5F5F7] p-4">
                <div className="text-xs text-[#6E6E73]">Installer Lock &amp; Token Cleanup</div>
                <div className="font-semibold text-[#1D1D1F] mt-1">Disabled immediately after install</div>
                <div className="text-xs text-[#6E6E73] mt-1">
                  INSTALL_TOKEN is cleared, system_install_state is locked, and a private marker file is created.
                </div>
              </div>
            </div>
          </div>
        )}

        {/* STEP 8: Review & Complete Installation */}
        {step === 8 && (
          <div>
            <h2 className="text-2xl font-bold tracking-tight text-[#1D1D1F]">Ready to Install codiCature</h2>
            <p className="text-sm text-[#6E6E73] mt-1">
              Review your setup below, then click <strong>Install codiCature Now</strong> to create the database,
              administrator account, business defaults, and private server configuration.
            </p>

            <div className="mt-6 rounded-2xl border border-[#1D1D1F]/8 divide-y divide-[#1D1D1F]/8 text-sm">
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-[#6E6E73]">Database</span>
                <span className="font-semibold text-[#1D1D1F] font-mono text-right">
                  {dbName} @ {dbHost}:{dbPort}
                </span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-[#6E6E73]">Super Admin</span>
                <span className="font-semibold text-[#1D1D1F] text-right">
                  {adminUsername} ({adminEmail})
                </span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-[#6E6E73]">Business</span>
                <span className="font-semibold text-[#1D1D1F] text-right">
                  {companyName} · {currency} · {timezone}
                </span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-[#6E6E73]">SMTP Email</span>
                <span className="font-semibold text-[#1D1D1F] text-right">
                  {smtpSkip || !smtpEnabled ? 'Skipped (configure later in Admin)' : `${smtpHost}:${smtpPort} (${smtpEncryption.toUpperCase()})`}
                </span>
              </div>
              <div className="px-4 py-3 flex justify-between gap-4">
                <span className="text-[#6E6E73]">WhatsApp API</span>
                <span className="font-semibold text-[#6E6E73] text-right">Disabled by default</span>
              </div>
            </div>

            {installError && (
              <div className="mt-5 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-sm text-[#991B1B] flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{installError}</span>
              </div>
            )}

            <div className="mt-6">
              <button
                type="button"
                onClick={handleRunInstall}
                disabled={installing}
                className={`${btnAccentCls} px-6 py-3 text-sm`}
              >
                {installing ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                {installing ? 'Installing codiCature...' : 'Install codiCature Now'}
              </button>
            </div>
          </div>
        )}

        {/* Inline step validation error */}
        {stepError && (
          <div className="mt-5 rounded-xl border border-[#DC2626]/20 bg-[#FEF2F2] px-4 py-3 text-xs text-[#991B1B] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{stepError}</span>
          </div>
        )}

        {/* Navigation footer */}
        <div className="mt-8 pt-5 border-t border-[#1D1D1F]/8 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleBack}
            disabled={step === 1 || installing}
            className={btnSecondaryCls}
          >
            <ArrowLeft className="w-4 h-4" />
            Back
          </button>
          {step < 8 && (
            <button type="button" onClick={handleNext} className={btnPrimaryCls}>
              Next Step
              <ArrowRight className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export default InstallWizard;
