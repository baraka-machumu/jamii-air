// Sign in (App Flow §15.2): email and password, then the authenticator — a 6-digit code, or on a
// first sign-in the QR code to scan first. 2FA is mandatory (TRD §8), so there is no way past it.
//
// One page with three steps rather than three routes: the challenge token lives for five minutes
// and only in memory, so a step that could be reloaded or linked to would simply be dead.
import { useState } from 'react';
import { FileWarning, Megaphone, ScrollText, ShieldCheck, Store } from 'lucide-react';
import { errorMessage } from '@/api/errors';
import { enrollCode, type LoginStep, login, verifyCode } from '@/auth/session';
import { Field } from '@/components/Field';
import { KidiliMark } from '@/components/KidiliMark';
import { LoginIllustration } from '@/components/LoginIllustration';
import { QrCode } from '@/components/QrCode';
import { Button } from '@/components/ui/button';
import { useSession } from '@/stores/session';

export default function Login() {
  const notice = useSession((s) => s.notice);
  const [step, setStep] = useState<LoginStep | null>(null);
  return (
    // Two halves (Design Brief 13.1): the picture of what the portal looks after on the left, the
    // form on the right on white. Below lg there is room for the form only.
    <main className="grid min-h-screen bg-background lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)]">
      <section
        aria-label="About Kidili Admin"
        className="relative hidden flex-col justify-between overflow-hidden bg-linear-to-br from-brand via-sidebar to-sidebar-deep p-10 text-sidebar-foreground lg:flex xl:p-14"
      >
        <div aria-hidden className="absolute -top-24 -right-24 size-80 rounded-full bg-white/5" />
        <div aria-hidden className="absolute -bottom-32 -left-20 size-96 rounded-full bg-sidebar-count/10" />

        <div className="relative flex items-center gap-3">
          <span className="grid size-10 place-items-center rounded-xl bg-white shadow-sm">
            <KidiliMark className="size-8" />
          </span>
          <span className="font-display text-xl font-black tracking-wider">KIDILI</span>
        </div>

        <LoginIllustration className="relative mx-auto my-8 w-full max-w-[34rem]" />

        <div className="relative max-w-md">
          <h2 className="text-3xl leading-tight font-black tracking-tight">Keep the conversation kind.</h2>
          <p className="mt-2 text-sidebar-muted">
            Reports, Udaku rooms, sellers and products for the whole Kidili community, in one place.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {FEATURES.map(({ label, icon: Icon }) => (
              <li key={label} className="flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold ring-1 ring-white/15">
                <Icon aria-hidden className="size-3.5" />
                {label}
              </li>
            ))}
          </ul>
        </div>
      </section>

      <div className="flex items-center justify-center p-6 sm:p-10">
        <div className="flex w-full max-w-sm flex-col gap-7">
          <div className="flex items-center gap-3">
            <span className="grid size-12 shrink-0 place-items-center rounded-2xl bg-brand-soft">
              <KidiliMark className="size-9" />
            </span>
            <div>
              <h1 aria-label="Kidili Admin" className="text-2xl font-black tracking-wide text-brand dark:text-primary">KIDILI</h1>
              <p className="text-muted-foreground">Admin portal</p>
            </div>
          </div>

          {!step && (
            <div>
              <p className="font-display text-xl font-extrabold">Welcome back</p>
              <p className="text-muted-foreground">Sign in with your admin email and password.</p>
            </div>
          )}

          {/* The notice survives into the second step, but it is about the session that ended. */}
          {notice === 'expired' && !step && (
            <p role="alert" className="rounded-md border border-warning/40 bg-warning/10 p-3">
              Your session expired. Please sign in again.
            </p>
          )}

          {step ? <AuthenticatorStep step={step} onRestart={() => setStep(null)} /> : <PasswordStep onNext={setStep} />}

          <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <ShieldCheck aria-hidden className="size-3.5" />
            For Kidili staff only. Moderation actions are kept in the audit log.
          </p>
        </div>
      </div>
    </main>
  );
}

const FEATURES = [
  { label: 'Reports', icon: FileWarning },
  { label: 'Udaku rooms', icon: Megaphone },
  { label: 'Shops', icon: Store },
  { label: 'Audit log', icon: ScrollText },
];

function PasswordStep({ onNext }: { onNext: (step: LoginStep) => void }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      // null: signed in already (2FA switched off on the server); App swaps this page for the portal.
      const step = await login(email.trim(), password);
      if (step) onNext(step);
    } catch (failure) {
      setError(errorMessage(failure));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => { void submit(event); }} className="space-y-4" noValidate>
      <Field
        id="email" label="Email" type="email" autoComplete="username" autoFocus required
        value={email} onChange={(e) => setEmail(e.target.value)}
      />
      <Field
        id="password" label="Password" type="password" autoComplete="current-password" required
        value={password} onChange={(e) => setPassword(e.target.value)}
      />
      {/* One message for both wrong email and wrong password: the portal must not confirm which
          addresses are admins. */}
      {error && <p role="alert" className="text-destructive">{error}</p>}
      <Button type="submit" className="w-full" disabled={busy || !email.trim() || !password}>
        {busy ? 'Signing in…' : 'Sign in'}
      </Button>
    </form>
  );
}

function AuthenticatorStep({ step, onRestart }: { step: LoginStep; onRestart: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const enrolling = step.enrollmentRequired;

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setError(undefined);
    try {
      const send = enrolling ? enrollCode : verifyCode;
      await send(step.challengeToken ?? '', code.trim());
      // On success the session store flips to signedIn and App swaps this page for the portal.
    } catch (failure) {
      setError(errorMessage(failure));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={(event) => { void submit(event); }} className="space-y-4" noValidate>
      {enrolling && step.enrollment && (
        <div className="space-y-3">
          <div>
            <h2 className="font-semibold">Set up your authenticator</h2>
            <p className="text-muted-foreground">
              Scan this with your authenticator app, then enter the code it shows.
            </p>
          </div>
          <QrCode value={step.enrollment.otpauthUrl} />
          <p className="text-muted-foreground">
            Can't scan it? Enter this key by hand:{' '}
            <code className="rounded bg-secondary px-1 py-0.5 font-mono break-all">{step.enrollment.secret}</code>
          </p>
        </div>
      )}
      {!enrolling && (
        <div>
          <h2 className="font-semibold">Enter your code</h2>
          <p className="text-muted-foreground">The 6-digit code from your authenticator app.</p>
        </div>
      )}

      <Field
        id="code" label="6-digit code" autoFocus required
        inputMode="numeric" autoComplete="one-time-code" maxLength={6} pattern="[0-9]*"
        className="font-mono tracking-[0.3em]"
        value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
        error={error}
      />
      <Button type="submit" className="w-full" disabled={busy || code.length !== 6}>
        {busy ? 'Checking…' : enrolling ? 'Confirm and sign in' : 'Sign in'}
      </Button>
      {/* The challenge lasts five minutes; when it runs out the only way on is to start again. */}
      <Button type="button" variant="ghost" className="w-full" onClick={onRestart}>Start again</Button>
    </form>
  );
}
