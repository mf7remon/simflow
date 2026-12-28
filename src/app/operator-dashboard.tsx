"use client";

import { useEffect, useState } from "react";
import OperatorSubscribers from "./operator-subscribers";
import OperatorPackages from "./operator-packages";
import OperatorLedger from "./operator-ledger";
import OperatorUsage from "./operator-usage";
import {
  RadioTower,
  LayoutDashboard,
  Users,
  Wallet,
  Banknote,
  ShoppingBag,
  Layers,
  Activity,
  Wifi,
  Phone,
  MessageSquare,
  ShieldCheck,
  RefreshCw,
  ChevronRight,
  LogOut,
  AlertCircle,
  Loader,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
  type Account,
} from "@/lib/client-api";

type DailyActivity = {
  date: string;
  rechargePaisa: number;
  purchasePaisa: number;
  completed: number;
  rejected: number;
};

type RecentSubscriber = {
  id: string;
  simNumber: string;
  balancePaisa: number;
  status: "ACTIVE" | "SUSPENDED";
  createdAt: string;
  account: {
    name: string;
    email: string;
  };
};

type RecentUsage = {
  id: string;
  type: "VOICE" | "DATA" | "SMS";
  quantity: number;
  status: "COMPLETED" | "REJECTED";
  createdAt: string;
  subscriber: {
    id: string;
    simNumber: string;
    account: {
      name: string;
    };
  };
};

type Analytics = {
  success: boolean;
  generatedAt: string;

  metrics: {
    totalSubscribers: number;
    activeSubscribers: number;
    suspendedSubscribers: number;
    totalWalletBalancePaisa: number;

    totalPlans: number;
    activePlans: number;
    activeSubscriptions: number;

    totalRecharges: number;
    totalRechargePaisa: number;

    totalPurchases: number;
    packageSalesPaisa: number;

    totalUsage: number;
    completedUsage: number;
    rejectedUsage: number;
    completionRate: number;
  };

  usageTotals: {
    voiceSeconds: number;
    dataMb: number;
    smsCount: number;
  };

  dailyActivity: DailyActivity[];
  recentSubscribers: RecentSubscriber[];
  recentUsage: RecentUsage[];
};

type ChartPoint = {
  date: string;
  first: number;
  second: number;
};

const navigation = [
  {
    id: "op-overview",
    label: "Overview",
    icon: LayoutDashboard,
  },
  {
    id: "op-directory",
    label: "Subscribers",
    icon: Users,
  },
  {
    id: "op-packages",
    label: "Package management",
    icon: ShoppingBag,
  },
  {
    id: "op-ledger",
    label: "Billing records",
    icon: Wallet,
  },
  {
    id: "op-monitor",
    label: "Usage monitoring",
    icon: Activity,
  },
] as const;

function numberLabel(value: number) {
  return value.toLocaleString("en-BD");
}

function money(value: number) {
  return `৳${formatMoney(value)}`;
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

function dayLabel(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(`${value}T00:00:00Z`));
}

function voiceLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;

  return remainder
    ? `${numberLabel(minutes)}m ${remainder}s`
    : `${numberLabel(minutes)} min`;
}

function usageLabel(
  type: RecentUsage["type"],
  quantity: number
) {
  if (type === "VOICE") {
    return voiceLabel(quantity);
  }

  if (type === "DATA") {
    return `${numberLabel(quantity)} MB`;
  }

  return `${numberLabel(quantity)} SMS`;
}

function ActivityChart({
  points,
  firstLabel,
  secondLabel,
  firstColor,
  secondColor,
  currency = false,
}: {
  points: ChartPoint[];
  firstLabel: string;
  secondLabel: string;
  firstColor: string;
  secondColor: string;
  currency?: boolean;
}) {
  const maximum = Math.max(
    1,
    ...points.flatMap((point) => [
      point.first,
      point.second,
    ])
  );

  const step = Math.max(
    1,
    Math.ceil(maximum / 4)
  );

  const ceiling = step * 4;

  function label(value: number) {
    return currency
      ? `৳${value.toLocaleString("en-BD", {
          maximumFractionDigits: 2,
        })}`
      : numberLabel(value);
  }

  return (
    <div className="op-chart">

      <div className="op-chart-legend">

        <span>
          <i
            style={{
              background: firstColor,
            }}
          />
          {firstLabel}
        </span>

        <span>
          <i
            style={{
              background: secondColor,
            }}
          />
          {secondLabel}
        </span>

      </div>

      <div className="op-chart-area">

        <div className="op-chart-axis">
          {[4, 3, 2, 1, 0].map((tick) => (
            <span key={tick}>
              {label(tick * step)}
            </span>
          ))}
        </div>

        <div
          className="op-chart-plot"
          role="img"
          aria-label={points
            .map(
              (point) =>
                `${dayLabel(point.date)}: ` +
                `${firstLabel} ${label(point.first)}, ` +
                `${secondLabel} ${label(point.second)}`
            )
            .join("; ")}
        >

          <div className="op-chart-gridlines">
            {[0, 1, 2, 3, 4].map((line) => (
              <div key={line} />
            ))}
          </div>

          <div className="op-chart-columns">

            {points.map((point) => (
              <div
                className="op-chart-column"
                key={point.date}
              >

                <div className="op-bar-pair">

                  <div
                    className="op-chart-bar"
                    title={
                      `${firstLabel}: ` +
                      label(point.first)
                    }
                    style={{
                      height:
                        `${point.first / ceiling * 100}%`,
                      background: firstColor,
                    }}
                  />

                  <div
                    className="op-chart-bar"
                    title={
                      `${secondLabel}: ` +
                      label(point.second)
                    }
                    style={{
                      height:
                        `${point.second / ceiling * 100}%`,
                      background: secondColor,
                    }}
                  />

                </div>

                <span>{dayLabel(point.date)}</span>

              </div>
            ))}

          </div>

        </div>

      </div>

    </div>
  );
}

function SubscriberDistribution({
  active,
  suspended,
}: {
  active: number;
  suspended: number;
}) {
  const total = active + suspended;

  const activePercentage =
    total > 0
      ? active / total * 100
      : 0;

  const background =
    total > 0
      ? `conic-gradient(
          #3478f6 0% ${activePercentage}%,
          #e66c85 ${activePercentage}% 100%
        )`
      : "#e8eef7";

  return (
    <div className="op-distribution">

      <div
        className="op-donut"
        style={{ background }}
        role="img"
        aria-label={
          `${active} active SIMs, ` +
          `${suspended} suspended SIMs`
        }
      >

        <div className="op-donut-center">
          <span>Total SIMs</span>
          <strong>{numberLabel(total)}</strong>
        </div>

      </div>

      <div className="op-distribution-list">

        <div>
          <span>
            <i style={{ background: "#3478f6" }} />
            Active
          </span>

          <strong>{numberLabel(active)}</strong>
        </div>

        <div>
          <span>
            <i style={{ background: "#e66c85" }} />
            Suspended
          </span>

          <strong>{numberLabel(suspended)}</strong>
        </div>

      </div>

    </div>
  );
}

function RecentSubscribers({
  subscribers,
}: {
  subscribers: RecentSubscriber[];
}) {
  if (!subscribers.length) {
    return (
      <div className="cd-empty">
        <Users size={28} />
        <p>No subscribers registered yet.</p>
      </div>
    );
  }

  return (
    <div className="cd-table-scroll">

      <table className="cd-table">

        <thead>
          <tr>
            <th>Customer</th>
            <th>Virtual SIM</th>
            <th>Balance</th>
            <th>Status</th>
            <th>Registered</th>
          </tr>
        </thead>

        <tbody>

          {subscribers.map((subscriber) => (
            <tr key={subscriber.id}>

              <td>

                <div className="cd-transaction">

                  <div className="cd-avatar">
                    {subscriber.account.name
                      .split(" ")
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) =>
                        part[0].toUpperCase()
                      )
                      .join("")}
                  </div>

                  <strong>
                    {subscriber.account.name}
                  </strong>

                </div>

              </td>

              <td>{subscriber.simNumber}</td>

              <td className="cd-amount">
                {money(subscriber.balancePaisa)}
              </td>

              <td>
                <span
                  className={
                    subscriber.status === "ACTIVE"
                      ? "cd-status active"
                      : "cd-status rejected"
                  }
                >
                  {subscriber.status}
                </span>
              </td>

              <td>
                {dateLabel(subscriber.createdAt)}
              </td>

            </tr>
          ))}

        </tbody>

      </table>

    </div>
  );
}

function RecentUsageTable({
  usage,
}: {
  usage: RecentUsage[];
}) {
  if (!usage.length) {
    return (
      <div className="cd-empty">
        <Activity size={28} />
        <p>No usage activity recorded yet.</p>
      </div>
    );
  }

  return (
    <div className="cd-table-scroll">

      <table className="cd-table">

        <thead>
          <tr>
            <th>Subscriber</th>
            <th>Service</th>
            <th>Usage</th>
            <th>Status</th>
            <th>Date</th>
          </tr>
        </thead>

        <tbody>

          {usage.map((record) => {
            const service =
              record.type === "VOICE"
                ? {
                    Icon: Phone,
                    label: "Voice",
                    color: "green",
                  }
                : record.type === "DATA"
                  ? {
                      Icon: Wifi,
                      label: "Internet",
                      color: "blue",
                    }
                  : {
                      Icon: MessageSquare,
                      label: "SMS",
                      color: "purple",
                    };

            const Icon = service.Icon;

            return (
              <tr key={record.id}>

                <td>
                  <div className="cd-transaction">
                    <div>
                      <strong>
                        {record.subscriber.account.name}
                      </strong>
                      <small>
                        {record.subscriber.simNumber}
                      </small>
                    </div>
                  </div>
                </td>

                <td>

                  <div className="cd-transaction">

                    <div
                      className={
                        `cd-service-icon ${service.color}`
                      }
                    >
                      <Icon size={18} />
                    </div>

                    <strong>{service.label}</strong>

                  </div>

                </td>

                <td className="cd-amount">
                  {usageLabel(
                    record.type,
                    record.quantity
                  )}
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

                </td>

                <td>
                  {dateLabel(record.createdAt)}
                </td>

              </tr>
            );
          })}

        </tbody>

      </table>

    </div>
  );
}

export default function OperatorDashboard({
  account,
  onSignOut,
  signingOut,
  signOutError,
  onSessionExpired,
}: {
  account: Account;
  onSignOut: () => void;
  signingOut: boolean;
  signOutError: string;
  onSessionExpired: () => void;
}) {
  const [report, setReport] =
    useState<Analytics | null>(null);

  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");

  const [refreshToken, setRefreshToken] =
    useState(0);

  const [section, setSection] =
    useState<string>("op-overview");

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function refresh() {
      if (disposed || controller) return;

      controller = new AbortController();
      setBusy(true);

      try {
        const result = await api<Analytics>(
          "/analytics",
          {
            signal: controller.signal,
          }
        );

        if (!disposed) {
          setReport(result);
          setError("");
        }
      } catch (err) {
        if (disposed) return;

        if (
          err instanceof ApiError &&
          err.status === 401
        ) {
          onSessionExpired();
          return;
        }

        setError(
          err instanceof Error
            ? err.message
            : "Unable to load operator analytics."
        );
      } finally {
        controller = null;

        if (!disposed) setBusy(false);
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
  }, [refreshToken, onSessionExpired]);

  function navigate(id: string) {
  setSection(id);

  if (id === "op-directory" || id === "op-packages" || id === "op-ledger" || id === "op-monitor") {
    window.scrollTo({
      top: 0,
      behavior: "auto",
    });

    return;
  }

  requestAnimationFrame(() => {
    document.getElementById(id)?.scrollIntoView({
      behavior: "smooth",
      block: "start",
    });
  });
}

  const metrics = report?.metrics;

  const cards = metrics
    ? [

        {
          label: "Total subscribers",
          value: numberLabel(
            metrics.totalSubscribers
          ),
          detail:
            `${metrics.activeSubscribers} active · ` +
            `${metrics.suspendedSubscribers} suspended`,
          icon: Users,
          color: "blue",
        },

        {
          label: "Total wallet balance",
          value: money(
            metrics.totalWalletBalancePaisa
          ),
          detail: "Across all virtual SIMs",
          icon: Wallet,
          color: "purple",
        },

        {
          label: "Total demo recharge",
          value: money(
            metrics.totalRechargePaisa
          ),
          detail:
            `${metrics.totalRecharges} recharges`,
          icon: Banknote,
          color: "green",
        },

        {
          label: "Package sales",
          value: money(
            metrics.packageSalesPaisa
          ),
          detail:
            `${metrics.totalPurchases} purchases`,
          icon: ShoppingBag,
          color: "orange",
        },

        {
          label: "Active subscriptions",
          value: numberLabel(
            metrics.activeSubscriptions
          ),
          detail:
            `${metrics.activePlans} available plans`,
          icon: Layers,
          color: "blue",
        },

        {
          label: "Usage completion rate",
          value:
            metrics.totalUsage > 0
              ? `${metrics.completionRate}%`
              : "—",
          detail:
            `${metrics.completedUsage} completed · ` +
            `${metrics.rejectedUsage} rejected`,
          icon: Activity,
          color: "green",
        },

      ]
    : [];

  const initials = account.name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0].toUpperCase())
    .join("");

  return (
    <div className="customer-shell operator-shell">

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
              TELECOM OPERATIONS
            </div>
          </div>

        </div>

        <div className="cd-account-box">

          <ShieldCheck size={24} />

          <div>
            <strong>Operations center</strong>
            <small>Operator access</small>
          </div>

        </div>

        <nav
          className="cd-navigation"
          aria-label="Operator navigation"
        >

          {navigation.map((item) => {
            const Icon = item.icon;

            return (
              <button
                key={item.id}
                className={
                  section === item.id
                    ? "cd-nav-item selected"
                    : "cd-nav-item"
                }
                disabled={
  !report &&
  item.id !== "op-overview" &&
  item.id !== "op-directory" && item.id !== "op-packages" && item.id !== "op-ledger" && item.id !== "op-monitor"
}
                onClick={() => navigate(item.id)}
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
              <small>Simulated telecom network</small>
            </div>
          </div>

          <button
            className="cd-nav-item"
            disabled={signingOut}
            onClick={onSignOut}
          >
            <LogOut size={20} />
            <span>Sign out</span>
          </button>

        </div>

      </aside>

      <div className="cd-main">

        <header className="cd-header">

          <div className="cd-breadcrumb">
            Operations
            <ChevronRight size={15} />
            <strong>
  {navigation.find(
    (item) => item.id === section
  )?.label ?? "Overview"}
</strong>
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
                  : "Live sync"}

            </span>

            <button
              className="cd-icon-button"
              title="Refresh operator dashboard"
              aria-label="Refresh operator dashboard"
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

              <div className="cd-avatar">
                {initials}
              </div>

              <div>
                <strong>{account.name}</strong>
                <small>Network operator</small>
              </div>

            </div>

          </div>

        </header>

        <main
          className="cd-content" id="op-overview">
            {section === "op-directory" ? (
  <>
    {signOutError && (
      <div className="error-message" role="alert">
        {signOutError}
      </div>
    )}

    <OperatorSubscribers
      refreshToken={refreshToken}
      onUpdated={() =>
        setRefreshToken((value) => value + 1)
      }
      onSessionExpired={onSessionExpired}
    />
  </>
) : section === "op-packages" ? (
  <>
    {signOutError && (
      <div className="error-message" role="alert">
        {signOutError}
      </div>
    )}
    <OperatorPackages
      refreshToken={refreshToken}
      onUpdated={() => setRefreshToken((value) => value + 1)}
      onSessionExpired={onSessionExpired}
    />
  </>
) : section === "op-ledger" ? (
  <>
    {signOutError && (
      <div className="error-message" role="alert">
        {signOutError}
      </div>
    )}
    <OperatorLedger
      refreshToken={refreshToken}
      onUpdated={() => setRefreshToken((value) => value + 1)}
      onSessionExpired={onSessionExpired}
    />
  </>
) : section === "op-monitor" ? (
  <>
    {signOutError && (
      <div className="error-message" role="alert">
        {signOutError}
      </div>
    )}
    <OperatorUsage
      refreshToken={refreshToken}
      onUpdated={() => setRefreshToken((value) => value + 1)}
      onSessionExpired={onSessionExpired}
    />
  </>
) : (
  <>

          <div className="op-page-heading">

            <div>
              <h1>Telecom operations</h1>

              <p>
                Monitor subscribers, billing and
                charging activity across your network.
              </p>
            </div>

            {report && (
              <div className="op-update-time">
                Last updated:{" "}
                {new Date(
                  report.generatedAt
                ).toLocaleTimeString("en-GB", {
                  timeZone: "Asia/Dhaka",
                })}
              </div>
            )}

          </div>

          {(error || signOutError) && (
            <div className="error-message" role="alert">
              <AlertCircle size={20} />
              {signOutError || error}
            </div>
          )}

          {!report || !metrics ? (
            <div className="cd-panel cd-empty">

              {busy ? (
                <>
                  <Loader
                    size={29}
                    className="spin"
                  />
                  <p>Loading telecom analytics...</p>
                </>
              ) : (
                <p>
                  Analytics unavailable.
                  Use the refresh button to try again.
                </p>
              )}

            </div>
          ) : (
            <>

              <div className="op-metrics-grid">

                {cards.map((card) => {
                  const Icon = card.icon;

                  return (
                    <article
                      className="op-metric-card"
                      key={card.label}
                    >

                      <div className="op-metric-top">

                        <span>{card.label}</span>

                        <div
                          className={
                            `cd-service-icon ${card.color}`
                          }
                        >
                          <Icon size={22} />
                        </div>

                      </div>

                      <strong>{card.value}</strong>
                      <small>{card.detail}</small>

                    </article>
                  );
                })}

              </div>

              <div
                className="op-financial-grid"
                id="op-billing"
              >

                <section className="cd-panel">

                  <div className="cd-section-heading">
                    <div>
                      <h2>Billing activity</h2>
                      <p>
                        Last 7 days · Simulated BDT
                      </p>
                    </div>
                  </div>

                  <ActivityChart
                    points={report.dailyActivity.map(
                      (item) => ({
                        date: item.date,
                        first: item.rechargePaisa / 100,
                        second: item.purchasePaisa / 100,
                      })
                    )}
                    firstLabel="Recharge"
                    secondLabel="Package sales"
                    firstColor="#3478f6"
                    secondColor="#9bbcfb"
                    currency
                  />

                </section>

                <section className="cd-panel">

                  <div className="cd-section-heading">
                    <div>
                      <h2>Subscriber status</h2>
                      <p>Registered virtual SIMs</p>
                    </div>
                  </div>

                  <SubscriberDistribution
                    active={metrics.activeSubscribers}
                    suspended={
                      metrics.suspendedSubscribers
                    }
                  />

                </section>

              </div>

              <div
                className="op-financial-grid"
                id="op-usage"
              >

                <section className="cd-panel">

                  <div className="cd-section-heading">

                    <div>
                      <h2>Usage activity</h2>
                      <p>
                        Completed and rejected events
                        · Last 7 days
                      </p>
                    </div>

                  </div>

                  <ActivityChart
                    points={report.dailyActivity.map(
                      (item) => ({
                        date: item.date,
                        first: item.completed,
                        second: item.rejected,
                      })
                    )}
                    firstLabel="Completed"
                    secondLabel="Rejected"
                    firstColor="#16a085"
                    secondColor="#e66c85"
                  />

                </section>

                <section className="cd-panel">

                  <div className="cd-section-heading">
                    <div>
                      <h2>Network consumption</h2>
                      <p>All completed usage</p>
                    </div>
                  </div>

                  <div className="op-consumption">

                    <div>

                      <div className="cd-service-icon blue">
                        <Wifi size={23} />
                      </div>

                      <div>
                        <span>Mobile data</span>
                        <strong>
                          {numberLabel(
                            report.usageTotals.dataMb
                          )} MB
                        </strong>
                      </div>

                    </div>

                    <div>

                      <div className="cd-service-icon green">
                        <Phone size={23} />
                      </div>

                      <div>
                        <span>Voice calls</span>

                        <strong>
                          {voiceLabel(
                            report.usageTotals.voiceSeconds
                          )}
                        </strong>
                      </div>

                    </div>

                    <div>

                      <div className="cd-service-icon purple">
                        <MessageSquare size={23} />
                      </div>

                      <div>
                        <span>SMS delivered</span>

                        <strong>
                          {numberLabel(
                            report.usageTotals.smsCount
                          )}
                        </strong>
                      </div>

                    </div>

                  </div>

                </section>

              </div>

              <section
                className="cd-panel"
                id="op-subscribers"
              >

                <div className="cd-section-heading">

                  <div>
                    <h2>Recent subscribers</h2>
                    <p>Latest SIM registrations</p>
                  </div>

                  <div className="cd-service-icon blue">
                    <Users size={21} />
                  </div>

                </div>

                <RecentSubscribers
                  subscribers={report.recentSubscribers}
                />

              </section>

              <section className="cd-panel">

                <div className="cd-section-heading">

                  <div>
                    <h2>Recent usage events</h2>
                    <p>
                      Latest telecom charging activity
                    </p>
                  </div>

                  <div className="cd-service-icon green">
                    <Activity size={21} />
                  </div>

                </div>

                <RecentUsageTable
                  usage={report.recentUsage}
                />

              </section>

            </>
          )}
  </>
)}
        </main>

      </div>

    </div>
  );
}
