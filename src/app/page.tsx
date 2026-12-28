"use client";

import {
  useEffect,
  useState,
  type FormEvent,
} from "react";

import CustomerDashboard from "./customer-dashboard";

import {
  RadioTower,
  Wifi,
  Phone,
  MessageSquare,
  ArrowRight,
  ShieldCheck,
  UserRound,
  Mail,
  LockKeyhole,
  Eye,
  EyeOff,
  Smartphone,
  LogOut,
  Loader,
  AlertCircle,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
  type Account,
} from "@/lib/client-api";

type SessionResponse = {
  success: boolean;
  account: Account;
};

function Brand() {
  return (
    <div className="brand">
      <div className="brand-mark">
        <RadioTower size={27} strokeWidth={2.2} />
      </div>

      <div>
        <div className="brand-name">
          SIMFlow<span>.</span>
        </div>
        <div className="brand-subtitle">
          TELECOM SANDBOX
        </div>
      </div>
    </div>
  );
}

function AuthScreen({
  onSignedIn,
  initialError,
}: {
  onSignedIn: (account: Account) => void;
  initialError: string;
}) {
  const [mode, setMode] =
    useState<"login" | "register">("login");

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(initialError);

  const registering = mode === "register";

  function changeMode(next: "login" | "register") {
    setMode(next);
    setPassword("");
    setError("");
    setVisible(false);
  }

  async function handleSubmit(
    event: FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (busy) return;

    setBusy(true);
    setError("");

    try {
      const result = await api<SessionResponse>(
        registering ? "/auth/register" : "/auth/login",
        {
          method: "POST",

          body: registering
            ? {
                name: name.trim(),
                email: email.trim(),
                password,
              }
            : {
                email: email.trim(),
                password,
              },
        }
      );

      setPassword("");
      onSignedIn(result.account);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign in."
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-layout">

      <section className="auth-showcase">
        <div className="showcase-orbit orbit-one" />
        <div className="showcase-orbit orbit-two" />

        <Brand />

        <div className="showcase-content">
          <div className="network-label">
            <span />
            VIRTUAL MOBILE NETWORK
          </div>

          <h1>
            Stay connected.
            <br />
            <strong>Stay in control.</strong>
          </h1>

          <p className="showcase-description">
            Manage your virtual SIM, recharge balance,
            activate mobile packages and track your
            telecom usage in one connected workspace.
          </p>

          <div className="visual-sim">

            <div className="visual-sim-top">
              <RadioTower size={26} />
              <span>SIMFlow</span>
              <Wifi size={23} />
            </div>

            <div className="sim-chip">
              <span />
              <span />
              <span />
            </div>

            <div className="visual-sim-title">
              Virtual SIM
            </div>

            <div className="visual-sim-bottom">
              <span>SUBSCRIBER NETWORK</span>
              <ShieldCheck size={21} />
            </div>

          </div>

          <div className="service-strip">

            <div>
              <Wifi size={20} />
              <span>Mobile data</span>
            </div>

            <div>
              <Phone size={20} />
              <span>Voice</span>
            </div>

            <div>
              <MessageSquare size={20} />
              <span>SMS</span>
            </div>

          </div>
        </div>

        <footer className="showcase-footer">
          <ShieldCheck size={17} />
          Simulated telecom services · No real charges
        </footer>
      </section>

      <section className="auth-main">

        <div className="mobile-brand">
          <Brand />
        </div>

        <div className="auth-panel">

          <div className="auth-heading">
            <h2>
              {registering
                ? "Create your account"
                : "Welcome back"}
            </h2>

            <p>
              {registering
                ? "Get your own virtual SIM and start exploring."
                : "Sign in to manage your SIMFlow workspace."}
            </p>
          </div>

          <div className="auth-tabs">

            <button
              type="button"
              disabled={busy}
              aria-pressed={!registering}
              className={!registering ? "selected" : ""}
              onClick={() => changeMode("login")}
            >
              Sign in
            </button>

            <button
              type="button"
              disabled={busy}
              aria-pressed={registering}
              className={registering ? "selected" : ""}
              onClick={() => changeMode("register")}
            >
              Create account
            </button>

          </div>

          <form onSubmit={handleSubmit}>

            {registering && (
              <label className="field">
                <span>Full name</span>

                <div className="input-shell">
                  <UserRound size={20} />

                  <input
                    autoComplete="name"
                    placeholder="Your full name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                    maxLength={100}
                    disabled={busy}
                  />
                </div>
              </label>
            )}

            <label className="field">
              <span>Email address</span>

              <div className="input-shell">
                <Mail size={20} />

                <input
                  type="email"
                  autoComplete="email"
                  placeholder="name@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  disabled={busy}
                />
              </div>
            </label>

            <label className="field">
              <span>Password</span>

              <div className="input-shell">
                <LockKeyhole size={20} />

                <input
                  type={visible ? "text" : "password"}
                  autoComplete={
                    registering
                      ? "new-password"
                      : "current-password"
                  }
                  placeholder="Enter your password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  minLength={registering ? 12 : undefined}
                  maxLength={64}
                  required
                  disabled={busy}
                />

                <button
                  type="button"
                  className="password-toggle"
                  aria-label={
                    visible
                      ? "Hide password"
                      : "Show password"
                  }
                  onClick={() => setVisible(!visible)}
                >
                  {visible
                    ? <EyeOff size={19} />
                    : <Eye size={19} />}
                </button>
              </div>

              {registering && (
                <small>Use at least 12 characters.</small>
              )}
            </label>

            {error && (
              <div className="error-message" role="alert">
                <AlertCircle size={19} />
                <span>{error}</span>
              </div>
            )}

            <button
              className="primary-button"
              type="submit"
              disabled={busy}
            >
              <span>
                {busy
                  ? "Please wait..."
                  : registering
                    ? "Create my account"
                    : "Sign in"}
              </span>

              {busy
                ? <Loader size={20} className="spin" />
                : <ArrowRight size={20} />}
            </button>

          </form>

          <div className="sandbox-notice">
            <ShieldCheck size={22} />
            <p>
              SIMFlow is a demonstration environment.
              Use fictional account details and a unique
              password. No real mobile services or
              payments are processed.
            </p>
          </div>

        </div>

        <footer className="auth-footer">
          SIMFlow · Telecom Subscriber & Billing System
        </footer>

      </section>

    </main>
  );
}

export default function Home() {
  const [account, setAccount] =
    useState<Account | null>(null);

  const [checking, setChecking] = useState(true);
  const [error, setError] = useState("");
  const [signingOut, setSigningOut] = useState(false);

  useEffect(() => {
    const controller = new AbortController();

    api<SessionResponse>("/auth/me", {
      signal: controller.signal,
    })
      .then((result) => {
        if (!controller.signal.aborted) {
          setAccount(result.account);
        }
      })
      .catch((err) => {
        if (controller.signal.aborted) return;

        if (!(err instanceof ApiError && err.status === 401)) {
          setError(
            "Unable to check your session. Please try signing in."
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setChecking(false);
        }
      });

    return () => controller.abort();
  }, []);

  async function signOut() {
    setSigningOut(true);
    setError("");

    try {
      await api("/auth/logout", {
        method: "POST",
      });

      setAccount(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to sign out."
      );
    } finally {
      setSigningOut(false);
    }
  }

  if (checking) {
    return (
      <div className="loading-screen">
        <Brand />
        <Loader className="spin" size={27} />
        <p>Connecting to SIMFlow...</p>
      </div>
    );
  }

  if (!account) {
    return (
      <AuthScreen
        initialError={error}
        onSignedIn={(result) => {
          setError("");
          setAccount(result);
        }}
      />
    );
  }
    if (account.role === "CUSTOMER") {
    return (
      <CustomerDashboard
        initialAccount={account}
        onSignOut={signOut}
        signingOut={signingOut}
        signOutError={error}
        onSessionExpired={() => {
          setError("Your session expired. Please sign in again.");
          setAccount(null);
        }}
      />
    );
  }
  return (
    <div className="workspace">

      <header className="workspace-header">
        <Brand />

        <button
          className="secondary-button"
          disabled={signingOut}
          onClick={signOut}
        >
          <LogOut size={19} />
          Sign out
        </button>
      </header>

      <main className="welcome-content">

        <div className="account-role">
          {account.role} WORKSPACE
        </div>

        <h1>Welcome, {account.name}.</h1>
        <p>You are signed in to SIMFlow.</p>

        {error && (
          <div className="error-message" role="alert">
            <AlertCircle size={20} />
            {error}
          </div>
        )}

        {account.subscriber ? (
          <div className="welcome-card">

            <div className="welcome-card-top">
              <Smartphone size={26} />
              <span>{account.subscriber.status}</span>
            </div>

            <p>Your virtual SIM</p>

            <h2>{account.subscriber.simNumber}</h2>

            <div className="welcome-balance">
              <p>Available balance</p>

              <strong>
                ৳{formatMoney(account.subscriber.balancePaisa)}
              </strong>
            </div>

          </div>
        ) : (
          <div className="operator-notice">
            <ShieldCheck size={30} />
            <h2>Operator access</h2>
            <p>Your operator session is active.</p>
          </div>
        )}

      </main>
    </div>
  );
}