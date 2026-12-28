"use client";

import { useEffect, useState } from "react";

import {
  Wallet,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ArrowDownLeft,
  ArrowUpRight,
  Eye,
  X,
  AlertCircle,
  Receipt,
  ShieldCheck,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
} from "@/lib/client-api";

type LedgerType =
  | "RECHARGE"
  | "PACKAGE_PURCHASE";

type LedgerFilter = "ALL" | LedgerType;

type LedgerEntry = {
  id: string;
  subscriberId: string;
  type: LedgerType;
  direction: "CREDIT" | "DEBIT";
  amountPaisa: number;
  balanceBeforePaisa: number;
  balanceAfterPaisa: number;
  rechargeId: string | null;
  subscriptionId: string | null;
  createdAt: string;

  subscriber: {
    id: string;
    simNumber: string;
    account: {
      name: string;
    };
  };

  subscription: {
    packageName: string;
  } | null;
};

type LedgerResponse = {
  success: boolean;

  entries: LedgerEntry[];

  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type Props = {
  refreshToken: number;
  onUpdated: () => void;
  onSessionExpired: () => void;
};

function money(value: number) {
  return `৳${formatMoney(value)}`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

function transactionLabel(entry: LedgerEntry) {
  return entry.type === "RECHARGE"
    ? "Balance recharge"
    : "Package purchase";
}

function signedAmount(entry: LedgerEntry) {
  return (
    (entry.direction === "CREDIT" ? "+" : "−") +
    money(Math.abs(entry.amountPaisa))
  );
}

export default function OperatorLedger({
  refreshToken,
  onUpdated,
  onSessionExpired,
}: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  const [filter, setFilter] =
    useState<LedgerFilter>("ALL");

  const [page, setPage] = useState(1);

  const [result, setResult] = useState<{
    key: string;
    data: LedgerResponse;
  } | null>(null);

  const [selected, setSelected] =
    useState<LedgerEntry | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const queryKey = new URLSearchParams({
    q: query,
    type: filter,
    page: String(page),
  }).toString();

  const data =
    result?.key === queryKey
      ? result.data
      : null;

  const entries = data?.entries ?? [];
  const pagination = data?.pagination;

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function loadEntries() {
      if (disposed || controller) return;

      controller = new AbortController();

      setLoading(true);

      try {
        const response =
          await api<LedgerResponse>(
            `/ledger?${queryKey}`,
            {
              signal: controller.signal,
            }
          );

        if (disposed) return;

        const lastPage = Math.max(
          1,
          response.pagination.totalPages
        );

        if (page > lastPage) {
          setPage(lastPage);
          return;
        }

        setResult({
          key: queryKey,
          data: response,
        });

        setError("");
      } catch (error) {
        if (disposed) return;

        if (
          error instanceof ApiError &&
          error.status === 401
        ) {
          onSessionExpired();
          return;
        }

        setError(
          error instanceof Error
            ? error.message
            : "Unable to load billing records."
        );
      } finally {
        controller = null;

        if (!disposed) {
          setLoading(false);
        }
      }
    }

    void loadEntries();

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible"
      ) {
        void loadEntries();
      }
    }, 20000);

    return () => {
      disposed = true;
      controller?.abort();
      window.clearInterval(timer);
    };
  }, [
    queryKey,
    page,
    refreshToken,
    onSessionExpired,
  ]);

  function inspect(entry: LedgerEntry) {
    setSelected(entry);

    requestAnimationFrame(() => {
      document
        .getElementById("opl-inspector")
        ?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
    });
  }

  return (
    <div className="ops-directory">

      <div className="op-page-heading">

        <div>
          <h1>Billing records</h1>
          <p>
            Review recharge, package purchases and
            subscriber balance movements.
          </p>
        </div>

        <button
          type="button"
          className="ops-refresh"
          disabled={loading}
          onClick={onUpdated}
        >
          <RefreshCw
            size={17}
            className={loading ? "spin" : ""}
          />
          Refresh
        </button>

      </div>

      {error && (
        <div
          className="ops-feedback failure"
          role="alert"
        >
          <AlertCircle size={20} />
          {error}
        </div>
      )}

      {selected && (
        <section
          className="cd-panel"
          id="opl-inspector"
        >

          <div className="ops-panel-heading">

            <div>
              <h2>Transaction details</h2>
              <p>
                {transactionLabel(selected)}
              </p>
            </div>

            <button
              type="button"
              className="ops-refresh"
              aria-label="Close transaction details"
              onClick={() => setSelected(null)}
            >
              <X size={20} />
            </button>

          </div>

          <div className="opl-amount-card">

            <div
              className={
                selected.direction === "CREDIT"
                  ? "cd-service-icon green"
                  : "cd-service-icon blue"
              }
            >
              {selected.direction === "CREDIT"
                ? <ArrowDownLeft size={24} />
                : <ArrowUpRight size={24} />}
            </div>

            <div>
              <p>{selected.direction}</p>

              <strong
                className={
                  selected.direction === "CREDIT"
                    ? "opl-credit"
                    : "opl-debit"
                }
              >
                {signedAmount(selected)}
              </strong>
            </div>

          </div>

          <div className="opl-balance-grid">

            <div>
              <small>Previous balance</small>

              <strong>
                {money(
                  selected.balanceBeforePaisa
                )}
              </strong>
            </div>

            <ArrowUpRight
              size={21}
              className="opl-balance-arrow"
            />

            <div>
              <small>Updated balance</small>

              <strong>
                {money(
                  selected.balanceAfterPaisa
                )}
              </strong>
            </div>

          </div>

          <dl className="opl-details">

            <div>
              <dt>Subscriber</dt>
              <dd>
                {selected.subscriber.account.name}
              </dd>
            </div>

            <div>
              <dt>Virtual SIM</dt>
              <dd>
                {selected.subscriber.simNumber}
              </dd>
            </div>

            <div>
              <dt>Transaction date</dt>
              <dd>
                {formatDate(selected.createdAt)}
              </dd>
            </div>

            <div>
              <dt>Transaction type</dt>
              <dd>
                {transactionLabel(selected)}
              </dd>
            </div>

            {selected.subscription && (
              <div>
                <dt>Purchased package</dt>

                <dd>
                  {
                    selected.subscription
                      .packageName
                  }
                </dd>
              </div>
            )}

            <div className="opl-reference">
              <dt>Ledger ID</dt>
              <dd>{selected.id}</dd>
            </div>

            <div className="opl-reference">
              <dt>
                {selected.type === "RECHARGE"
                  ? "Recharge reference"
                  : "Subscription reference"}
              </dt>

              <dd>
                {selected.type === "RECHARGE"
                  ? selected.rechargeId ?? "—"
                  : selected.subscriptionId ?? "—"}
              </dd>
            </div>

          </dl>

          <div className="opl-notice">
            <ShieldCheck size={18} />

            Read-only billing record.
            This transaction cannot be edited
            from the operator dashboard.
          </div>

        </section>
      )}

      <section className="cd-panel">

        <div className="ops-panel-heading">

          <div>
            <h2>Transaction ledger</h2>

            <p>
              {pagination
                ? `${pagination.total} matching ${
                    pagination.total === 1
                      ? "transaction"
                      : "transactions"
                  }`
                : "Subscriber billing activity"}
            </p>
          </div>

          <div className="cd-service-icon blue">
            <Wallet size={22} />
          </div>

        </div>

        <div className="ops-toolbar">

          <form
            className="ops-search-form"
            onSubmit={(event) => {
              event.preventDefault();

              setQuery(search.trim());
              setSelected(null);
              setPage(1);
            }}
          >

            <div className="ops-search-field">

              <Search size={19} />

              <input
                type="search"
                aria-label="Search billing records"
                placeholder="Search subscriber or SIM number"
                maxLength={100}
                value={search}
                onChange={(event) =>
                  setSearch(event.target.value)
                }
              />

            </div>

            <button
              type="submit"
              className="ops-action positive"
            >
              Search
            </button>

          </form>

          <select
            className="ops-filter"
            aria-label="Filter transaction type"
            value={filter}
            onChange={(event) => {
              setFilter(
                event.target.value as LedgerFilter
              );

              setSelected(null);
              setPage(1);
            }}
          >
            <option value="ALL">
              All transactions
            </option>

            <option value="RECHARGE">
              Recharge
            </option>

            <option value="PACKAGE_PURCHASE">
              Package purchase
            </option>

          </select>

          {(query || filter !== "ALL") && (
            <button
              type="button"
              className="ops-refresh"
              onClick={() => {
                setSearch("");
                setQuery("");
                setFilter("ALL");

                setSelected(null);
                setPage(1);
              }}
            >
              Clear filters
            </button>
          )}

        </div>

        {!data ? (
          <div className="ops-empty">

            {loading
              ? "Loading transactions..."
              : "Billing information is unavailable."}

          </div>
        ) : entries.length === 0 ? (
          <div className="ops-empty">

            <Receipt size={34} />

            <h3>No transactions found</h3>

            <p>
              Try a different subscriber
              or transaction type.
            </p>

          </div>
        ) : (
          <div
            className="cd-table-scroll"
            aria-busy={loading}
          >

            <table className="cd-table opl-table">

              <thead>
                <tr>
                  <th>Subscriber</th>
                  <th>Transaction</th>
                  <th>Amount</th>
                  <th>Before</th>
                  <th>After</th>
                  <th>Date</th>
                  <th>Details</th>
                </tr>
              </thead>

              <tbody>

                {entries.map((entry) => (
                  <tr key={entry.id}>

                    <td>

                      <div className="opl-cell">

                        <strong>
                          {entry.subscriber.account.name}
                        </strong>

                        <small>
                          {entry.subscriber.simNumber}
                        </small>

                      </div>

                    </td>

                    <td>

                      <div className="ops-person">

                        <div
                          className={
                            entry.direction === "CREDIT"
                              ? "cd-service-icon green"
                              : "cd-service-icon blue"
                          }
                        >
                          {entry.direction === "CREDIT"
                            ? <ArrowDownLeft size={20} />
                            : <ArrowUpRight size={20} />}
                        </div>

                        <div>

                          <strong>
                            {transactionLabel(entry)}
                          </strong>

                          <small>
                            {entry.subscription
                              ?.packageName ??
                              entry.direction}
                          </small>

                        </div>

                      </div>

                    </td>

                    <td>
                      <strong
                        className={
                          entry.direction === "CREDIT"
                            ? "opl-credit"
                            : "opl-debit"
                        }
                      >
                        {signedAmount(entry)}
                      </strong>
                    </td>

                    <td>
                      {money(
                        entry.balanceBeforePaisa
                      )}
                    </td>

                    <td>
                      <strong>
                        {money(
                          entry.balanceAfterPaisa
                        )}
                      </strong>
                    </td>

                    <td>
                      {formatDate(entry.createdAt)}
                    </td>

                    <td>
                      <button
                        type="button"
                        className="ops-refresh"
                        aria-label={`Inspect transaction ${entry.id}`}
                        onClick={() =>
                          inspect(entry)
                        }
                      >
                        <Eye size={17} />
                        View
                      </button>
                    </td>

                  </tr>
                ))}

              </tbody>

            </table>

          </div>
        )}

        {pagination && (
          <div className="ops-pagination">

            <span>

              {pagination.total}{" "}
              {pagination.total === 1
                ? "transaction"
                : "transactions"}

              {" · "}

              Page {pagination.page} of{" "}
              {Math.max(
                1,
                pagination.totalPages
              )}

            </span>

            <div>

              <button
                type="button"
                className="ops-refresh"
                aria-label="Previous page"
                disabled={page <= 1 || loading}
                onClick={() => {
                  setSelected(null);
                  setPage((value) => value - 1);
                }}
              >
                <ChevronLeft size={19} />
              </button>

              <button
                type="button"
                className="ops-refresh"
                aria-label="Next page"
                disabled={
                  page >= pagination.totalPages ||
                  loading
                }
                onClick={() => {
                  setSelected(null);
                  setPage((value) => value + 1);
                }}
              >
                <ChevronRight size={19} />
              </button>

            </div>

          </div>
        )}

      </section>

    </div>
  );
}