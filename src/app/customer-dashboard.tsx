"use client";

import { useEffect, useState } from "react";
import CustomerRecharge from "./customer-recharge";
import { Wallet, Plus } from "lucide-react";
import CustomerStore from "./customer-store";
import { ShoppingBag } from "lucide-react";
import CustomerUsage from "./customer-usage";
import { Gauge } from "lucide-react";

import {
  RadioTower,
  LayoutDashboard,
  Layers,
  Receipt,
  Activity,
  Wifi,
  Phone,
  MessageSquare,
  Smartphone,
  RefreshCw,
  ArrowUpRight,
  ArrowDownLeft,
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  LogOut,
  Loader,
  AlertCircle,
  Package,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
  type Account,
} from "@/lib/client-api";

type View =
  | "overview"
  | "recharge"
  | "store"
  | "plans"
  | "simulate"
  | "billing"
  | "usage";

type Pagination = {
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
};

type Subscription = {
  id: string;
  packageName: string;
  pricePaisa: number;
  status: string;
  startsAt: string;
  expiresAt: string;
  allocatedVoiceSeconds: number;
  allocatedDataMb: number;
  allocatedSms: number;
  remainingVoiceSeconds: number;
  remainingDataMb: number;
  remainingSms: number;
};

type SubscriptionResponse = {
  summary: {
    activePackages: number;
    remainingVoiceSeconds: number;
    remainingDataMb: number;
    remainingSms: number;
  };
  subscriptions: Subscription[];
  pagination: Pagination;
};

type LedgerEntry = {
  id: string;
  type: string;
  direction: string;
  amountPaisa: number;
  balanceAfterPaisa: number;
  createdAt: string;
  subscription: {
    packageName: string;
  } | null;
};

type LedgerResponse = {
  entries: LedgerEntry[];
  pagination: Pagination;
};

type UsageRecord = {
  id: string;
  type: "VOICE" | "DATA" | "SMS";
  quantity: number;
  status: string;
  reason: string | null;
  createdAt: string;
  allocations: {
    id: string;
    quantity: number;
    subscription: {
      packageName: string;
    };
  }[];
};

type UsageResponse = {
  usageRecords: UsageRecord[];
  pagination: Pagination;
};

type Snapshot = {
  account: Account;
  subscriptions: SubscriptionResponse | null;
  ledger: LedgerResponse | null;
  usage: UsageResponse | null;
  view: View;
  page: number;
  filter: string;
  updatedAt: number;
};

const navigation = [
  {
    
    id: "overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "recharge",
    label: "Recharge",
    icon: Wallet,
  },
    {
    id: "store",
    label: "Package store",
    icon: ShoppingBag,
  },
  {
    id: "plans",
    label: "My packages",
    icon: Layers,
  },
    {
    id: "simulate",
    label: "Usage simulator",
    icon: Gauge,
  },
  {
    id: "billing",
    label: "Billing history",
    icon: Receipt,
  },
  {
    id: "usage",
    label: "Usage history",
    icon: Activity,
  },
] as const;

function dateLabel(date: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(date));
}

function voiceLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return remainder
    ? `${minutes}m ${remainder}s`
    : `${minutes} min`;
}

function dataLabel(mb: number) {
  return mb >= 1000
    ? `${Number((mb / 1000).toFixed(2))} GB`
    : `${mb} MB`;
}

function usageLabel(record: UsageRecord) {
  if (record.type === "VOICE") {
    return voiceLabel(record.quantity);
  }

  if (record.type === "DATA") {
    return dataLabel(record.quantity);
  }

  return `${record.quantity} SMS`;
}

function EmptyState({
  message,
}: {
  message: string;
}) {
  return (
    <div className="cd-empty">
      <Package size={30} strokeWidth={1.6} />
      <p>{message}</p>
    </div>
  );
}

function Pager({
  pagination,
  onChange,
}: {
  pagination: Pagination;
  onChange: (page: number) => void;
}) {
  return (
    <div className="cd-pagination">
      <span>
        {pagination.total} records · Page {pagination.page} of{" "}
        {Math.max(1, pagination.totalPages)}
      </span>

      <div>
        <button
          className="cd-icon-button"
          aria-label="Previous page"
          disabled={pagination.page <= 1}
          onClick={() => onChange(pagination.page - 1)}
        >
          <ChevronLeft size={19} />
        </button>

        <button
          className="cd-icon-button"
          aria-label="Next page"
          disabled={
            pagination.page >= pagination.totalPages
          }
          onClick={() => onChange(pagination.page + 1)}
        >
          <ChevronRight size={19} />
        </button>
      </div>
    </div>
  );
}

function PackageCard({
  plan,
}: {
  plan: Subscription;
}) {
  const quotas = [
    {
      name: "Internet",
      allocated: plan.allocatedDataMb,
      remaining: plan.remainingDataMb,
      format: dataLabel,
      color: "#3478f6",
    },
    {
      name: "Voice",
      allocated: plan.allocatedVoiceSeconds,
      remaining: plan.remainingVoiceSeconds,
      format: voiceLabel,
      color: "#0d9488",
    },
    {
      name: "SMS",
      allocated: plan.allocatedSms,
      remaining: plan.remainingSms,
      format: (n: number) => `${n} SMS`,
      color: "#8056db",
    },
  ].filter((item) => item.allocated > 0);

  return (
    <article className="cd-package-card">

      <div className="cd-package-heading">
        <div className="cd-service-icon blue">
          <Layers size={21} />
        </div>

        <div className="cd-package-name">
          <h3>{plan.packageName}</h3>
          <span>৳{formatMoney(plan.pricePaisa)}</span>
        </div>

        <span
          className={
            plan.status === "ACTIVE"
              ? "cd-status active"
              : "cd-status inactive"
          }
        >
          {plan.status}
        </span>
      </div>

      {quotas.map((item) => (
        <div
          className="cd-package-quota"
          key={item.name}
        >
          <div className="cd-quota-line">
            <span>{item.name}</span>

            <strong>
              {item.format(item.remaining)} /{" "}
              {item.format(item.allocated)}
            </strong>
          </div>

          <div
            className="cd-progress-track"
            role="progressbar"
            aria-label={item.name}
            aria-valuemin={0}
            aria-valuemax={item.allocated}
            aria-valuenow={item.remaining}
          >
            <div
              style={{
                backgroundColor: item.color,
                width: `${Math.min(
                  100,
                  (item.remaining / item.allocated) * 100
                )}%`,
              }}
            />
          </div>
        </div>
      ))}

      <div className="cd-package-footer">
        {plan.status === "EXPIRED"
          ? "Expired"
          : "Valid until"}
        <strong>{dateLabel(plan.expiresAt)}</strong>
      </div>

    </article>
  );
}

function LedgerTable({
  entries,
}: {
  entries: LedgerEntry[];
}) {
  if (!entries.length) {
    return (
      <EmptyState message="No billing transactions yet." />
    );
  }

  return (
    <div className="cd-table-scroll">
      <table className="cd-table">
        <thead>
          <tr>
            <th>Transaction</th>
            <th>Date</th>
            <th>Amount</th>
            <th>Balance after</th>
          </tr>
        </thead>

        <tbody>
          {entries.map((entry) => {
            const credit = entry.direction === "CREDIT";

            return (
              <tr key={entry.id}>

                <td>
                  <div className="cd-transaction">
                    <div
                      className={
                        credit
                          ? "cd-service-icon green"
                          : "cd-service-icon blue"
                      }
                    >
                      {credit
                        ? <ArrowDownLeft size={19} />
                        : <ArrowUpRight size={19} />}
                    </div>

                    <div>
                      <strong>
                        {credit
                          ? "Demo recharge"
                          : entry.subscription
                              ?.packageName ??
                            "Package purchase"}
                      </strong>
                      <small>
                        {credit
                          ? "Balance credit"
                          : "Package purchase"}
                      </small>
                    </div>
                  </div>
                </td>

                <td>{dateLabel(entry.createdAt)}</td>

                <td
                  className={
                    credit
                      ? "cd-amount credit"
                      : "cd-amount"
                  }
                >
                  {credit ? "+" : "−"}৳
                  {formatMoney(entry.amountPaisa)}
                </td>

                <td>
                  ৳{formatMoney(entry.balanceAfterPaisa)}
                </td>

              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function UsageTable({
  records,
}: {
  records: UsageRecord[];
}) {
  if (!records.length) {
    return (
      <EmptyState message="No usage records yet." />
    );
  }

  return (
    <div className="cd-table-scroll">
      <table className="cd-table">
        <thead>
          <tr>
            <th>Service</th>
            <th>Date</th>
            <th>Usage</th>
            <th>Packages</th>
            <th>Status</th>
          </tr>
        </thead>

        <tbody>
          {records.map((record) => {
            const Icon =
              record.type === "VOICE"
                ? Phone
                : record.type === "DATA"
                  ? Wifi
                  : MessageSquare;

            return (
              <tr key={record.id}>

                <td>
                  <div className="cd-transaction">
                    <div className="cd-service-icon blue">
                      <Icon size={19} />
                    </div>

                    <strong>
                      {record.type === "DATA"
                        ? "Internet"
                        : record.type === "VOICE"
                          ? "Voice call"
                          : "SMS"}
                    </strong>
                  </div>
                </td>

                <td>{dateLabel(record.createdAt)}</td>

                <td className="cd-amount">
                  {usageLabel(record)}
                </td>

                <td>
                  {record.allocations.length
                    ? record.allocations
                        .map(
                          (item) =>
                            item.subscription.packageName
                        )
                        .join(", ")
                    : "—"}
                </td>

                <td>
                  <span
                    className={
                      record.status === "COMPLETED"
                        ? "cd-status active"
                        : "cd-status rejected"
                    }
                  >
                    {record.status}
                  </span>

                  {record.reason && (
                    <small className="cd-reason">
                      {record.reason.replaceAll("_", " ")}
                    </small>
                  )}
                </td>

              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function CustomerDashboard({
  initialAccount,
  onSignOut,
  signingOut,
  signOutError,
  onSessionExpired,
}: {
  initialAccount: Account;
  onSignOut: () => void;
  signingOut: boolean;
  signOutError: string;
  onSessionExpired: () => void;
}) {
  const [view, setView] = useState<View>("overview");
  const [page, setPage] = useState(1);
  const [planStatus, setPlanStatus] = useState("ALL");

  const [snapshot, setSnapshot] =
    useState<Snapshot | null>(null);

  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function refresh() {
      if (disposed || controller) return;

      controller = new AbortController();
      const signal = controller.signal;

      setBusy(true);

      try {
        const [
          session,
          subscriptions,
          ledger,
          usage,
        ] = await Promise.all([

          api<{ account: Account }>("/auth/me", {
            signal,
          }),

          view === "overview" ||
          view === "plans" ||
          view === "simulate"
            ? api<SubscriptionResponse>(
                `/subscriptions?status=${
                  view === "plans"
                    ? planStatus
                    : "ACTIVE"
                }&page=${view === "plans" ? page : 1}`,
                { signal }
              )
            : Promise.resolve(null),

          view === "overview" || view === "billing"
            ? api<LedgerResponse>(
                `/ledger?page=${
                  view === "overview" ? 1 : page
                }`,
                { signal }
              )
            : Promise.resolve(null),

          view === "usage"
            ? api<UsageResponse>(
                `/usage?page=${page}`,
                { signal }
              )
            : Promise.resolve(null),
        ]);

        if (disposed || signal.aborted) return;

        setSnapshot({
          account: session.account,
          subscriptions,
          ledger,
          usage,
          view,
          page,
          filter: planStatus,
          updatedAt: Date.now(),
        });

        setError("");
      } catch (err) {
        if (disposed || signal.aborted) return;

        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired();
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Unable to refresh dashboard."
        );
      } finally {
        controller = null;

        if (!disposed) {
          setBusy(false);
        }
      }
    }

    void refresh();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refresh();
      }
    }, 20000);

    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(timer);
    };
  }, [
    view,
    page,
    planStatus,
    refreshToken,
    onSessionExpired,
  ]);

  function navigate(next: View) {
    setView(next);
    setPage(1);
  }

  const account = snapshot?.account ?? initialAccount;
  const subscriber = account.subscriber;

  const current =
    snapshot?.view === view &&
    snapshot.page === page &&
    snapshot.filter === planStatus
      ? snapshot
      : null;

  const summary = current?.subscriptions?.summary;

  const currentTitle =
    navigation.find((item) => item.id === view)?.label ??
    "Overview";

  const initials = account.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  return (
    <div className="customer-shell">

      <aside className="cd-sidebar">

        <div className="brand">
          <div className="brand-mark">
            <RadioTower size={26} />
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

        <div className="cd-account-box">
          <Smartphone size={22} />

          <div>
            <strong>Personal workspace</strong>
            <small>{subscriber?.simNumber}</small>
          </div>
        </div>

        <nav
          className="cd-navigation"
          aria-label="Customer navigation"
        >
          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                onClick={() => navigate(item.id)}
                aria-current={
                  view === item.id ? "page" : undefined
                }
                className={
                  view === item.id
                    ? "cd-nav-item selected"
                    : "cd-nav-item"
                }
              >
                <Icon size={21} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="cd-sidebar-footer">
          <div className="cd-sandbox">
            <ShieldCheck size={21} />

            <div>
              <strong>Sandbox mode</strong>
              <small>Simulated mobile services</small>
            </div>
          </div>

          <button
            className="cd-nav-item"
            onClick={onSignOut}
            disabled={signingOut}
          >
            <LogOut size={20} />
            <span>Sign out</span>
          </button>
        </div>

      </aside>

      <div className="cd-main">

        <header className="cd-header">
          <div className="cd-breadcrumb">
            My workspace
            <ChevronRight size={15} />
            <strong>{currentTitle}</strong>
          </div>

          <div className="cd-header-right">

            <span className="cd-sync">
              <i
                className={
                  error ? "sync-error" : ""
                }
              />
              {error
                ? "Sync unavailable"
                : busy
                  ? "Syncing"
                  : snapshot
                    ? "Live sync"
                    : "Connecting"}
            </span>

            <button
              className="cd-icon-button"
              aria-label="Refresh dashboard"
              title="Refresh dashboard"
              disabled={busy}
              onClick={() =>
                setRefreshToken((value) => value + 1)
              }
            >
              <RefreshCw
                size={19}
                className={busy ? "spin" : ""}
              />
            </button>

            <div className="cd-user">
              <div className="cd-avatar">{initials}</div>

              <div>
                <strong>{account.name}</strong>
                <small>Customer account</small>
              </div>
            </div>

          </div>
        </header>

        <main className="cd-content">

          <div className="cd-page-heading">
            <div>
              <h1>
                {view === "overview"
                  ? `Welcome, ${account.name.split(" ")[0]}`
                  : currentTitle}
              </h1>

              <p>
                {view === "overview"
                  ? "Manage your SIM, balance and mobile plan allowances."
                                    : view === "recharge"
                    ? "Add simulated funds to your virtual SIM."
                    : view === "store"
                    ? "Browse and activate mobile packages."
                  : view === "plans"
                    ? "View your active and expired mobile packages."
                    : view === "simulate"
                        ? "Simulate calls, internet and SMS usage."
                    : view === "billing"
                      ? "Keep track of your balance and package purchases."
                      : "Review your simulated mobile usage."}
              </p>
            </div>
          </div>

          {(error || signOutError) && (
            <div className="error-message" role="alert">
              <AlertCircle size={20} />
              {signOutError || error}
            </div>
          )}

          {subscriber?.status === "SUSPENDED" && (
            <div className="cd-warning">
              <AlertCircle size={21} />

              <div>
                <strong>Your SIM is suspended.</strong>
                <p>
                  New recharges, purchases and usage
                  are currently unavailable.
                </p>
              </div>
            </div>
          )}

          {!current ? (
            <div className="cd-panel cd-empty">
              {busy ? (
                <>
                  <Loader
                    size={28}
                    className="spin"
                  />
                  <p>Loading your workspace...</p>
                </>
              ) : (
                <p>
                  Data unavailable. Use the refresh
                  button to try again.
                </p>
              )}
            </div>
          ) : (
            <>
              
              {view === "simulate" && subscriber && summary && (
                <CustomerUsage
                    key={subscriber.id}
                    accountId={account.id}
                    subscriber={subscriber}
                    summary={summary}
                    onUpdated={() =>
                    setRefreshToken((value) => value + 1)
                    }
                    onSessionExpired={onSessionExpired}
                    onStore={() => navigate("store")}
                    onHistory={() => navigate("usage")}
                />
                )}
              {view === "store" && subscriber && (
                <CustomerStore
                    key={subscriber.id}
                    accountId={account.id}
                    subscriber={subscriber}
                    refreshToken={refreshToken}
                    onUpdated={() =>
                    setRefreshToken((value) => value + 1)
                    }
                    onSessionExpired={onSessionExpired}
                    onRecharge={() => navigate("recharge")}
                    onPlans={() => navigate("plans")}
                />
                )}
              {view === "recharge" && subscriber && (
                <CustomerRecharge
                    key={subscriber.id}
                    accountId={account.id}
                    subscriber={subscriber}
                    onUpdated={() =>
                    setRefreshToken((value) => value + 1)
                    }
                    onSessionExpired={onSessionExpired}
                />
                )}
              {view === "overview" && subscriber && (
                <>
                  <div className="cd-overview-grid">

                    <section className="cd-balance-card">
                      <div className="cd-balance-top">
                        <div className="cd-wallet-icon">
                          <Smartphone size={26} />
                        </div>

                        <span className="cd-sim-status">
                          <i />
                          {subscriber.status}
                        </span>
                      </div>

                      <p>Available balance</p>

                      <h2>
                        ৳{formatMoney(
                          subscriber.balancePaisa
                        )}
                      </h2>

                      <div className="cd-balance-bottom">
                        <div>
                          <small>Virtual SIM</small>
                          <strong>
                            {subscriber.simNumber}
                          </strong>
                        </div>

                        <button
                            className="cd-wallet-recharge"
                            disabled={subscriber.status !== "ACTIVE"}
                            onClick={() => navigate("recharge")}
                            >
                            <Plus size={16} />
                            Recharge
                        </button>
                      </div>
                    </section>

                    <div className="cd-quota-grid">
                      {[
                        {
                          name: "Remaining data",
                          value: dataLabel(
                            summary?.remainingDataMb ?? 0
                          ),
                          detail: `${
                            summary?.remainingDataMb ?? 0
                          } MB available`,
                          icon: Wifi,
                          color: "blue",
                        },
                        {
                          name: "Remaining voice",
                          value: voiceLabel(
                            summary?.remainingVoiceSeconds ?? 0
                          ),
                          detail: "Call allowance",
                          icon: Phone,
                          color: "green",
                        },
                        {
                          name: "Remaining SMS",
                          value: `${
                            summary?.remainingSms ?? 0
                          }`,
                          detail: "Messages available",
                          icon: MessageSquare,
                          color: "purple",
                        },
                        {
                          name: "Active packages",
                          value: `${
                            summary?.activePackages ?? 0
                          }`,
                          detail: "Current subscriptions",
                          icon: Layers,
                          color: "orange",
                        },
                      ].map((item) => {
                        const Icon = item.icon;

                        return (
                          <div
                            className="cd-quota-card"
                            key={item.name}
                          >
                            <div
                              className={
                                `cd-service-icon ${item.color}`
                              }
                            >
                              <Icon size={22} />
                            </div>

                            <span>{item.name}</span>
                            <strong>{item.value}</strong>
                            <small>{item.detail}</small>
                          </div>
                        );
                      })}
                    </div>

                  </div>

                  <section className="cd-panel">

                    <div className="cd-section-heading">
                      <div>
                        <h2>Active packages</h2>
                        <p>
                          Allowances and remaining validity
                        </p>
                      </div>

                      <button
                        className="cd-text-button"
                        onClick={() => navigate("plans")}
                      >
                        View all
                        <ArrowRight size={17} />
                      </button>
                    </div>

                    {current.subscriptions
                      ?.subscriptions.length ? (
                      <div className="cd-package-grid">
                        {current.subscriptions.subscriptions
                          .slice(0, 3)
                          .map((plan) => (
                            <PackageCard
                              key={plan.id}
                              plan={plan}
                            />
                          ))}
                      </div>
                    ) : (
                      <EmptyState message="You have no active packages." />
                    )}

                  </section>

                  <section className="cd-panel">
                    <div className="cd-section-heading">
                      <div>
                        <h2>Recent billing activity</h2>
                        <p>
                          Recharges and package purchases
                        </p>
                      </div>

                      <button
                        className="cd-text-button"
                        onClick={() => navigate("billing")}
                      >
                        View history
                        <ArrowRight size={17} />
                      </button>
                    </div>

                    <LedgerTable
                      entries={
                        current.ledger?.entries.slice(0, 5) ??
                        []
                      }
                    />
                  </section>
                </>
              )}

              {view === "plans" &&
                current.subscriptions && (
                <section className="cd-panel">

                  <div className="cd-section-heading">
                    <h2>Your packages</h2>

                    <select
                      className="cd-select"
                      aria-label="Filter packages by status"
                      value={planStatus}
                      onChange={(event) => {
                        setPlanStatus(event.target.value);
                        setPage(1);
                      }}
                    >
                      <option value="ALL">
                        All packages
                      </option>

                      <option value="ACTIVE">
                        Active
                      </option>

                      <option value="EXPIRED">
                        Expired
                      </option>
                    </select>
                  </div>

                  {current.subscriptions.subscriptions
                    .length ? (
                    <div className="cd-package-grid">
                      {current.subscriptions.subscriptions
                        .map((plan) => (
                          <PackageCard
                            key={plan.id}
                            plan={plan}
                          />
                        ))}
                    </div>
                  ) : (
                    <EmptyState message="No packages found." />
                  )}

                  <Pager
                    pagination={
                      current.subscriptions.pagination
                    }
                    onChange={setPage}
                  />

                </section>
              )}

              {view === "billing" && current.ledger && (
                <section className="cd-panel">
                  <div className="cd-section-heading">
                    <h2>Balance transactions</h2>
                  </div>

                  <LedgerTable
                    entries={current.ledger.entries}
                  />

                  <Pager
                    pagination={current.ledger.pagination}
                    onChange={setPage}
                  />
                </section>
              )}

              {view === "usage" && current.usage && (
                <section className="cd-panel">
                  <div className="cd-section-heading">
                    <h2>Usage records</h2>
                  </div>

                  <UsageTable
                    records={current.usage.usageRecords}
                  />

                  <Pager
                    pagination={current.usage.pagination}
                    onChange={setPage}
                  />
                </section>
              )}
            </>
          )}

        </main>
      </div>
    </div>
  );
}