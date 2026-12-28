"use client";

import { useEffect, useRef, useState } from "react";

import {
  Wifi,
  Phone,
  MessageSquare,
  Layers,
  Clock,
  Search,
  ShoppingBag,
  ArrowRight,
  Wallet,
  CheckCircle,
  AlertCircle,
  Loader,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
  type Subscriber,
} from "@/lib/client-api";

type PackageType = "VOICE" | "DATA" | "SMS" | "COMBO";

type Plan = {
  id: string;
  code: string;
  name: string;
  description: string;
  type: PackageType;
  pricePaisa: number;
  validityDays: number;
  voiceSeconds: number;
  dataMb: number;
  smsCount: number;
};

type Catalog = {
  packages: Plan[];
  pagination: {
    page: number;
    total: number;
    totalPages: number;
  };
};

type PendingPurchase = {
  key: string;
  plan: Plan;
};

type PurchaseReceipt = {
  success: boolean;
  subscriptionId: string;
  packageName: string;
  pricePaisa: number;
  balancePaisa: number;
  expiresAt: string;
};

const categories = [
  { id: "ALL", label: "All packages" },
  { id: "DATA", label: "Internet" },
  { id: "VOICE", label: "Minutes" },
  { id: "SMS", label: "SMS" },
  { id: "COMBO", label: "Combo" },
] as const;

const styles = {
  DATA: {
    icon: Wifi,
    color: "blue",
    label: "Internet",
  },
  VOICE: {
    icon: Phone,
    color: "green",
    label: "Voice",
  },
  SMS: {
    icon: MessageSquare,
    color: "purple",
    label: "SMS",
  },
  COMBO: {
    icon: Layers,
    color: "orange",
    label: "Combo",
  },
};

function readPending(key: string): PendingPurchase | null {
  try {
    const raw = sessionStorage.getItem(key);

    if (!raw) return null;

    const saved = JSON.parse(raw);
    const plan = saved.plan;

    if (
      typeof saved.key === "string" &&
      /^[A-Za-z0-9._:-]{8,128}$/.test(saved.key) &&
      typeof plan?.id === "string" &&
      typeof plan?.name === "string" &&
      Number.isSafeInteger(plan.pricePaisa) &&
      plan.pricePaisa > 0 &&
      Number.isSafeInteger(plan.validityDays) &&
      Number.isSafeInteger(plan.voiceSeconds) &&
      Number.isSafeInteger(plan.dataMb) &&
      Number.isSafeInteger(plan.smsCount)
    ) {
      return saved;
    }
  } catch {
    return null;
  }

  return null;
}

function removePending(
  storageKey: string,
  requestKey: string
) {
  try {
    if (readPending(storageKey)?.key === requestKey) {
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // The original request can still be retried.
  }
}

function dataLabel(mb: number) {
  return mb >= 1000
    ? `${Number((mb / 1000).toFixed(2))} GB`
    : `${mb} MB`;
}

function PlanAllowances({ plan }: { plan: Plan }) {
  return (
    <div className="cd-store-allowances">

      {plan.dataMb > 0 && (
        <div>
          <Wifi size={17} />
          <strong>{dataLabel(plan.dataMb)}</strong>
          <span>Internet</span>
        </div>
      )}

      {plan.voiceSeconds > 0 && (
        <div>
          <Phone size={17} />
          <strong>
            {Math.floor(plan.voiceSeconds / 60)} min
            {plan.voiceSeconds % 60
              ? ` ${plan.voiceSeconds % 60}s`
              : ""}
          </strong>
          <span>Voice calls</span>
        </div>
      )}

      {plan.smsCount > 0 && (
        <div>
          <MessageSquare size={17} />
          <strong>{plan.smsCount}</strong>
          <span>SMS</span>
        </div>
      )}

    </div>
  );
}

export default function CustomerStore({
  accountId,
  subscriber,
  refreshToken,
  onUpdated,
  onSessionExpired,
  onRecharge,
  onPlans,
}: {
  accountId: string;
  subscriber: Subscriber;
  refreshToken: number;
  onUpdated: () => void;
  onSessionExpired: () => void;
  onRecharge: () => void;
  onPlans: () => void;
}) {
  const storageKey = `simflow:purchase:${accountId}`;

  const [pending, setPending] =
    useState<PendingPurchase | null>(() =>
      readPending(storageKey)
    );

  const [selected, setSelected] =
    useState<Plan | null>(pending?.plan ?? null);

  const [type, setType] = useState("ALL");
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loading, setLoading] = useState(true);
  const [listError, setListError] = useState("");

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [receipt, setReceipt] =
    useState<PurchaseReceipt | null>(null);

  const mounted = useRef(true);
  const inFlight = useRef(false);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function load() {
      if (disposed || controller) return;

      controller = new AbortController();

      const params = new URLSearchParams({
        type,
        q: query,
        page: String(page),
      });

      setLoading(true);

      try {
        const result = await api<Catalog>(
          `/packages?${params.toString()}`,
          { signal: controller.signal }
        );

        if (!disposed) {
          setCatalog(result);
          setListError("");
        }
      } catch (err) {
        if (disposed) return;

        if (err instanceof ApiError && err.status === 401) {
          onSessionExpired();
          return;
        }

        setListError(
          err instanceof Error
            ? err.message
            : "Unable to load packages."
        );
      } finally {
        controller = null;

        if (!disposed) setLoading(false);
      }
    }

    void load();

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void load();
      }
    }, 20000);

    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(timer);
    };
  }, [
    type,
    query,
    page,
    refreshToken,
    onSessionExpired,
  ]);

  const plan = pending?.plan ?? selected;

  const insufficient =
    !pending &&
    !!plan &&
    subscriber.balancePaisa < plan.pricePaisa;

  function choosePackage(item: Plan) {
    if (pending || busy) return;

    setSelected(item);
    setReceipt(null);
    setError("");
  }

  async function purchase() {
    if (!plan || busy || inFlight.current || receipt) {
      return;
    }

    if (
      !pending &&
      (
        insufficient ||
        subscriber.status !== "ACTIVE"
      )
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setError("");

    const request: PendingPurchase = pending ?? {
      key: crypto.randomUUID(),
      plan,
    };

    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify(request)
      );

      setPending(request);

      const result = await api<PurchaseReceipt>(
        "/subscriptions",
        {
          method: "POST",
          key: request.key,
          body: {
            packagePlanId: request.plan.id,
          },
        }
      );

      if (!result.success || !result.subscriptionId) {
        throw new Error("Purchase outcome is unconfirmed.");
      }

      removePending(storageKey, request.key);

      if (mounted.current) {
        setPending(null);
        setReceipt(result);
        onUpdated();
      }
    } catch (err) {
      if (!mounted.current) return;

      if (err instanceof ApiError && err.status === 401) {
        onSessionExpired();
        return;
      }

      const definitiveFailure =
        err instanceof ApiError &&
        (
          [400, 404, 413, 415, 422].includes(err.status) ||
          (
            err.status === 403 &&
            err.message === "SIM is suspended."
          ) ||
          (
            err.status === 409 &&
            [
              "Package is unavailable.",
              "Invalid package configuration.",
              "Insufficient balance or SIM unavailable.",
            ].includes(err.message)
          )
        );

      if (definitiveFailure) {
        removePending(storageKey, request.key);
        setPending(null);
        setError(err.message);
        onUpdated();
      } else {
        setError(
          "Purchase outcome is unconfirmed. Retry the saved request to avoid duplicate charges."
        );
      }
    } finally {
      inFlight.current = false;

      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  return (
    <div className="cd-store-layout">

      <div>

        <section className="cd-panel">

          <div className="cd-section-heading">
            <div>
              <h2>Explore mobile packages</h2>
              <p>
                Find the right data, voice or SMS plan.
              </p>
            </div>

            <div className="cd-service-icon blue">
              <ShoppingBag size={23} />
            </div>
          </div>

          <form
            className="cd-store-search"
            onSubmit={(event) => {
              event.preventDefault();

              if (query !== search.trim() || page !== 1) {
                setCatalog(null);
                setQuery(search.trim());
                setPage(1);
              }
            }}
          >
            <Search size={20} />

            <input
              aria-label="Search packages"
              placeholder="Search package name or code"
              value={search}
              maxLength={100}
              onChange={(event) =>
                setSearch(event.target.value)
              }
            />

            <button type="submit">Search</button>
          </form>

          <div className="cd-store-filters">

            {categories.map((category) => (
              <button
                key={category.id}
                className={
                  type === category.id
                    ? "selected"
                    : ""
                }
                onClick={() => {
                  if (type !== category.id) {
                    setCatalog(null);
                    setType(category.id);
                    setPage(1);
                  }
                }}
              >
                {category.label}
              </button>
            ))}

          </div>

        </section>

        {listError && (
          <div className="error-message" role="alert">
            <AlertCircle size={20} />
            {listError}
          </div>
        )}

        {!catalog && loading ? (
          <div className="cd-panel cd-empty">
            <Loader size={27} className="spin" />
            <p>Loading available packages...</p>
          </div>
        ) : catalog?.packages.length ? (
          <>

            <div className="cd-store-grid">

              {catalog.packages.map((item) => {
                const style = styles[item.type];
                const Icon = style.icon;

                return (
                  <article
                    key={item.id}
                    className={
                      selected?.id === item.id
                        ? "cd-store-card selected"
                        : "cd-store-card"
                    }
                  >

                    <div className="cd-store-card-top">

                      <div
                        className={
                          `cd-service-icon ${style.color}`
                        }
                      >
                        <Icon size={23} />
                      </div>

                      <span
                        className={
                          `cd-store-type ${style.color}`
                        }
                      >
                        {style.label}
                      </span>

                    </div>

                    <h3>{item.name}</h3>

                    <p className="cd-store-description">
                      {item.description}
                    </p>

                    <PlanAllowances plan={item} />

                    <div className="cd-store-validity">
                      <Clock size={16} />
                      {item.validityDays} days validity
                    </div>

                    <div className="cd-store-card-bottom">

                      <strong>
                        ৳{formatMoney(item.pricePaisa)}
                      </strong>

                      <button
                        disabled={busy || !!pending}
                        onClick={() => choosePackage(item)}
                      >
                        Choose
                        <ArrowRight size={16} />
                      </button>

                    </div>

                  </article>
                );
              })}

            </div>

            <div className="cd-panel cd-pagination">

              <span>
                {catalog.pagination.total} packages
                · Page {page} of{" "}
                {Math.max(
                  1,
                  catalog.pagination.totalPages
                )}
              </span>

              <div>

                <button
                  className="cd-icon-button"
                  aria-label="Previous page"
                  disabled={loading || page <= 1}
                  onClick={() => {
                    setCatalog(null);
                    setPage(page - 1);
                  }}
                >
                  <ChevronLeft size={19} />
                </button>

                <button
                  className="cd-icon-button"
                  aria-label="Next page"
                  disabled={
                    loading ||
                    page >= catalog.pagination.totalPages
                  }
                  onClick={() => {
                    setCatalog(null);
                    setPage(page + 1);
                  }}
                >
                  <ChevronRight size={19} />
                </button>

              </div>

            </div>

          </>
        ) : (
          <div className="cd-panel cd-empty">
            <ShoppingBag size={28} />
            <p>
              {listError
                ? "Package catalog is unavailable."
                : "No packages found."}
            </p>
          </div>
        )}

      </div>

      <div className="cd-store-sidebar">

        <section className="cd-panel">

          <div className="cd-section-heading">
            <div>
              <h2>Your wallet</h2>
              <p>Available demo balance</p>
            </div>

            <div className="cd-service-icon blue">
              <Wallet size={22} />
            </div>
          </div>

          <div className="cd-store-wallet">
            ৳{formatMoney(subscriber.balancePaisa)}
          </div>

          <button
            className="cd-text-button"
            onClick={onRecharge}
          >
            Recharge balance
            <ArrowRight size={16} />
          </button>

        </section>

        <section className="cd-panel">

          <div className="cd-section-heading">
            <h2>Purchase summary</h2>
          </div>

          {pending && (
            <div className="cd-warning">
              <AlertCircle size={20} />

              <div>
                <strong>Pending purchase</strong>
                <p>Retry the original request.</p>
              </div>
            </div>
          )}

          {receipt ? (
            <div
              className="cd-store-success"
              aria-live="polite"
            >

              <div className="cd-receipt-icon">
                <CheckCircle size={28} />
              </div>

              <h2>Package activated!</h2>

              <p>{receipt.packageName}</p>

              <div className="cd-recharge-summary">
                <div>
                  <span>Amount deducted</span>
                  <strong>
                    ৳{formatMoney(receipt.pricePaisa)}
                  </strong>
                </div>

                <div>
                  <span>Balance after purchase</span>
                  <strong>
                    ৳{formatMoney(receipt.balancePaisa)}
                  </strong>
                </div>

                <div>
                  <span>Valid until</span>
                  <strong>
                    {new Date(
                      receipt.expiresAt
                    ).toLocaleString("en-GB", {
                      timeZone: "Asia/Dhaka",
                    })}
                  </strong>
                </div>
              </div>

              <button
                className="primary-button"
                onClick={onPlans}
              >
                View my packages
                <ArrowRight size={19} />
              </button>

            </div>
          ) : plan ? (
            <>

              <h3 className="cd-selected-plan">
                {plan.name}
              </h3>

              <PlanAllowances plan={plan} />

              <div className="cd-recharge-summary">

                <div>
                  <span>Package price</span>
                  <strong>
                    ৳{formatMoney(plan.pricePaisa)}
                  </strong>
                </div>

                <div>
                  <span>Validity</span>
                  <strong>{plan.validityDays} days</strong>
                </div>

                {!pending && (
                  <div>
                    <span>Balance after purchase</span>
                    <strong>
                      {insufficient
                        ? "Insufficient balance"
                        : `৳${formatMoney(
                            subscriber.balancePaisa -
                            plan.pricePaisa
                          )}`}
                    </strong>
                  </div>
                )}

              </div>

              {insufficient && (
                <div className="cd-warning">
                  <AlertCircle size={20} />

                  <div>
                    <strong>Insufficient balance</strong>

                    <p>
                      Recharge ৳
                      {formatMoney(
                        plan.pricePaisa -
                        subscriber.balancePaisa
                      )}{" "}
                      more to buy this package.
                    </p>
                  </div>
                </div>
              )}

              {error && (
                <div
                  className="error-message"
                  role="alert"
                >
                  <AlertCircle size={19} />
                  {error}
                </div>
              )}

              <button
                className="primary-button"
                disabled={
                  busy ||
                  (
                    !pending &&
                    (
                      insufficient ||
                      subscriber.status !== "ACTIVE"
                    )
                  )
                }
                onClick={purchase}
              >

                {busy
                  ? "Processing..."
                  : pending
                    ? "Retry same request"
                    : "Confirm purchase"}

                {busy
                  ? <Loader size={20} className="spin" />
                  : <ArrowRight size={20} />}

              </button>

            </>
          ) : (
            <div className="cd-empty">
              <Layers size={27} />
              <p>
                Choose a package to review its
                allowances and price before purchasing.
              </p>
            </div>
          )}

        </section>

      </div>

    </div>
  );
}