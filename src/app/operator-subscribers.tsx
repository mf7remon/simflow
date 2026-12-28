"use client";

import { useEffect, useRef, useState } from "react";

import {
  Users,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  ShieldCheck,
  Ban,
  AlertCircle,
  CheckCircle,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
} from "@/lib/client-api";

type SimStatus = "ACTIVE" | "SUSPENDED";

type StatusFilter = "ALL" | SimStatus;

type Subscriber = {
  id: string;
  simNumber: string;
  status: SimStatus;
  balancePaisa: number;
  createdAt: string;
  account: {
    id: string;
    name: string;
    email: string;
  };
};

type SubscriberResponse = {
  success: boolean;
  subscribers: Subscriber[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
};

type Selection = {
  subscriber: Subscriber;
  nextStatus: SimStatus;
};

type Props = {
  refreshToken: number;
  onUpdated: () => void;
  onSessionExpired: () => void;
};

function initials(name: string) {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join("");
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

export default function OperatorSubscribers({
  refreshToken,
  onUpdated,
  onSessionExpired,
}: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [status, setStatus] =
    useState<StatusFilter>("ALL");

  const [page, setPage] = useState(1);

  const [result, setResult] = useState<{
    queryKey: string;
    data: SubscriberResponse;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const [selection, setSelection] =
    useState<Selection | null>(null);

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const params = new URLSearchParams({
    q: query,
    status,
    page: String(page),
  });

  const queryKey = params.toString();

  const data =
    result?.queryKey === queryKey
      ? result.data
      : null;

  const subscribers = data?.subscribers ?? [];
  const pagination = data?.pagination;

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function loadSubscribers() {
      if (disposed || controller) return;

      controller = new AbortController();

      setLoading(true);

      try {
        const response =
          await api<SubscriberResponse>(
            `/subscribers?${queryKey}`,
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
          queryKey,
          data: response,
        });

        setLoadError("");
      } catch (error) {
        if (disposed) return;

        if (
          error instanceof ApiError &&
          error.status === 401
        ) {
          onSessionExpired();
          return;
        }

        setLoadError(
          error instanceof Error
            ? error.message
            : "Unable to load subscribers."
        );
      } finally {
        controller = null;

        if (!disposed) {
          setLoading(false);
        }
      }
    }

    void loadSubscribers();

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !savingRef.current
      ) {
        void loadSubscribers();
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

  function requestStatusChange(
    subscriber: Subscriber
  ) {
    setMessage("");
    setActionError("");

    setSelection({
      subscriber,
      nextStatus:
        subscriber.status === "ACTIVE"
          ? "SUSPENDED"
          : "ACTIVE",
    });
  }

  async function confirmStatusChange() {
    if (!selection || savingRef.current) return;

    savingRef.current = true;

    setSaving(true);
    setActionError("");
    setMessage("");

    try {
      await api(
        `/subscribers/${selection.subscriber.id}`,
        {
          method: "PATCH",
          body: {
            status: selection.nextStatus,
          },
        }
      );

      setMessage(
        selection.nextStatus === "SUSPENDED"
          ? `${selection.subscriber.simNumber} has been suspended.`
          : `${selection.subscriber.simNumber} has been activated.`
      );

      setSelection(null);
    } catch (error) {
      if (
        error instanceof ApiError &&
        error.status === 401
      ) {
        onSessionExpired();
        return;
      }

      setActionError(
        error instanceof Error
          ? error.message
          : "Unable to confirm SIM status change."
      );

      setSelection(null);
    } finally {
      savingRef.current = false;
      setSaving(false);
      onUpdated();
    }
  }

  return (
    <div className="ops-directory">

      <div className="op-page-heading">
        <div>
          <h1>Subscriber management</h1>

          <p>
            Search, monitor and manage registered virtual SIMs.
          </p>
        </div>

        <button
          type="button"
          className="ops-refresh"
          disabled={loading || saving}
          onClick={onUpdated}
        >
          <RefreshCw
            size={17}
            className={loading ? "spin" : ""}
          />
          Refresh
        </button>
      </div>

      {message && (
        <div
          className="ops-feedback success"
          role="status"
        >
          <CheckCircle size={20} />
          {message}
        </div>
      )}

      {actionError && (
        <div
          className="ops-feedback failure"
          role="alert"
        >
          <AlertCircle size={20} />
          {actionError}
        </div>
      )}

      {loadError && (
        <div
          className="ops-feedback failure"
          role="alert"
        >
          <AlertCircle size={20} />
          {loadError}
        </div>
      )}

      {selection && (
        <section className="ops-confirmation">

          <div>
            <h3>
              {selection.nextStatus === "SUSPENDED"
                ? "Suspend this SIM?"
                : "Activate this SIM?"}
            </h3>

            <strong>
              {selection.subscriber.account.name}
              {" · "}
              {selection.subscriber.simNumber}
            </strong>

            <p>
              {selection.nextStatus === "SUSPENDED"
                ? "The subscriber will not be able to recharge, purchase packages or simulate mobile usage while suspended."
                : "The subscriber will be able to use eligible mobile services again."}
            </p>
          </div>

          <div className="ops-confirm-actions">

            <button
              type="button"
              className="ops-refresh"
              disabled={saving}
              onClick={() => setSelection(null)}
            >
              Cancel
            </button>

            <button
              type="button"
              className={
                selection.nextStatus === "SUSPENDED"
                  ? "ops-action danger"
                  : "ops-action positive"
              }
              disabled={saving}
              onClick={confirmStatusChange}
            >
              {saving
                ? "Updating..."
                : selection.nextStatus === "SUSPENDED"
                  ? "Confirm suspension"
                  : "Confirm activation"}
            </button>

          </div>

        </section>
      )}

      <section className="cd-panel">

        <div className="ops-panel-heading">

          <div>
            <h2>Subscribers</h2>
            <p>
              {pagination
                ? `${pagination.total} matching subscribers`
                : "Subscriber directory"}
            </p>
          </div>

          <div className="cd-service-icon blue">
            <Users size={22} />
          </div>

        </div>

        <div className="ops-toolbar">

          <form
            className="ops-search-form"
            onSubmit={(event) => {
              event.preventDefault();
              setQuery(search.trim());
              setPage(1);
            }}
          >
            <div className="ops-search-field">
              <Search size={19} />

              <input
                type="search"
                aria-label="Search subscribers"
                placeholder="Search name, email or SIM number"
                value={search}
                maxLength={100}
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
            aria-label="Filter SIM status"
            value={status}
            onChange={(event) => {
              setStatus(
                event.target.value as StatusFilter
              );
              setPage(1);
            }}
          >
            <option value="ALL">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="SUSPENDED">
              Suspended
            </option>
          </select>

          {(query || status !== "ALL") && (
            <button
              type="button"
              className="ops-refresh"
              onClick={() => {
                setSearch("");
                setQuery("");
                setStatus("ALL");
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
              ? "Loading subscribers..."
              : "Subscriber information is unavailable."}
          </div>
        ) : subscribers.length === 0 ? (
          <div className="ops-empty">
            <Users size={34} />

            <h3>No subscribers found</h3>

            <p>
              Try a different search or status filter.
            </p>
          </div>
        ) : (
          <div
            className="cd-table-scroll"
            aria-busy={loading}
          >
            <table className="cd-table ops-table">

              <thead>
                <tr>
                  <th>Subscriber</th>
                  <th>Virtual SIM</th>
                  <th>Balance</th>
                  <th>Status</th>
                  <th>Registered</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {subscribers.map((subscriber) => (
                  <tr key={subscriber.id}>

                    <td>
                      <div className="ops-person">

                        <div className="cd-avatar">
                          {initials(
                            subscriber.account.name
                          )}
                        </div>

                        <div>
                          <strong>
                            {subscriber.account.name}
                          </strong>

                          <small>
                            {subscriber.account.email}
                          </small>
                        </div>

                      </div>
                    </td>

                    <td>
                      {subscriber.simNumber}
                    </td>

                    <td>
                      <strong>
                        ৳
                        {formatMoney(
                          subscriber.balancePaisa
                        )}
                      </strong>
                    </td>

                    <td>
                      <span
                        className={
                          subscriber.status === "ACTIVE"
                            ? "ops-status active"
                            : "ops-status suspended"
                        }
                      >
                        {subscriber.status}
                      </span>
                    </td>

                    <td>
                      {formatDate(
                        subscriber.createdAt
                      )}
                    </td>

                    <td>
                      <button
                        type="button"
                        className={
                          subscriber.status === "ACTIVE"
                            ? "ops-row-action suspend"
                            : "ops-row-action activate"
                        }
                        disabled={saving}
                        onClick={() =>
                          requestStatusChange(
                            subscriber
                          )
                        }
                      >
                        {subscriber.status === "ACTIVE"
                          ? <Ban size={16} />
                          : <ShieldCheck size={16} />}

                        {subscriber.status === "ACTIVE"
                          ? "Suspend"
                          : "Activate"}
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
              {pagination.total} subscribers
              {" · "}
              Page {pagination.page} of{" "}
              {Math.max(1, pagination.totalPages)}
            </span>

            <div>

              <button
                type="button"
                className="ops-refresh"
                aria-label="Previous page"
                disabled={page <= 1 || loading}
                onClick={() =>
                  setPage((value) => value - 1)
                }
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
                onClick={() =>
                  setPage((value) => value + 1)
                }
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