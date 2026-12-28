"use client";

import { useEffect, useState } from "react";

import {
  Activity,
  Phone,
  Wifi,
  MessageSquare,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Eye,
  X,
  AlertCircle,
  CheckCircle,
  Layers,
} from "lucide-react";

import {
  api,
  ApiError,
} from "@/lib/client-api";

type UsageType = "VOICE" | "DATA" | "SMS";

type UsageStatus = "COMPLETED" | "REJECTED";

type UsageRecord = {
  id: string;
  type: UsageType;
  quantity: number;
  status: UsageStatus;
  reason: string | null;
  createdAt: string;

  subscriber: {
    id: string;
    simNumber: string;
    account: {
      name: string;
    };
  };

  allocations: {
    id: string;
    subscriptionId: string;
    quantity: number;

    subscription: {
      packageName: string;
      expiresAt: string;
    };
  }[];
};

type UsageResponse = {
  success: boolean;
  usageRecords: UsageRecord[];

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

const services = {
  VOICE: {
    label: "Voice call",
    icon: Phone,
    color: "green",
  },
  DATA: {
    label: "Internet",
    icon: Wifi,
    color: "blue",
  },
  SMS: {
    label: "SMS",
    icon: MessageSquare,
    color: "purple",
  },
};

function formatQuantity(
  type: UsageType,
  quantity: number
) {
  if (type === "VOICE") {
    const minutes = Math.floor(quantity / 60);
    const seconds = quantity % 60;

    if (minutes === 0) {
      return `${seconds} sec`;
    }

    return `${minutes.toLocaleString("en-BD")} min${
      seconds ? ` ${seconds} sec` : ""
    }`;
  }

  if (type === "DATA") {
    return `${quantity.toLocaleString("en-BD")} MB`;
  }

  return `${quantity.toLocaleString("en-BD")} SMS`;
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat("en-GB", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

export default function OperatorUsage({
  refreshToken,
  onUpdated,
  onSessionExpired,
}: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  const [type, setType] =
    useState<"ALL" | UsageType>("ALL");

  const [status, setStatus] =
    useState<"ALL" | UsageStatus>("ALL");

  const [page, setPage] = useState(1);

  const [result, setResult] = useState<{
    key: string;
    data: UsageResponse;
  } | null>(null);

  const [selected, setSelected] =
    useState<UsageRecord | null>(null);

  const [loading, setLoading] = useState(true);

  const [error, setError] = useState("");

  const queryKey = new URLSearchParams({
    q: query,
    type,
    status,
    page: String(page),
  }).toString();

  const data =
    result?.key === queryKey
      ? result.data
      : null;

  const records = data?.usageRecords ?? [];
  const pagination = data?.pagination;

  const deductedQuantity =
    selected?.allocations.reduce(
      (total, allocation) =>
        total + allocation.quantity,
      0
    ) ?? 0;

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function loadUsage() {
      if (disposed || controller) return;

      controller = new AbortController();

      setLoading(true);

      try {
        const response = await api<UsageResponse>(
          `/usage?${queryKey}`,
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
            : "Unable to load usage records."
        );
      } finally {
        controller = null;

        if (!disposed) {
          setLoading(false);
        }
      }
    }

    void loadUsage();

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible"
      ) {
        void loadUsage();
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

  function inspect(record: UsageRecord) {
    setSelected(record);

    requestAnimationFrame(() => {
      document
        .getElementById("opu-inspector")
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
          <h1>Usage monitoring</h1>

          <p>
            Monitor simulated voice, internet and SMS
            usage across your subscriber network.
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
          id="opu-inspector"
        >

          <div className="ops-panel-heading">

            <div>
              <h2>Usage event details</h2>

              <p>
                Service usage and quota allocation
              </p>
            </div>

            <button
              type="button"
              className="ops-refresh"
              aria-label="Close usage details"
              onClick={() => setSelected(null)}
            >
              <X size={20} />
            </button>

          </div>

          <div
            className={
              selected.status === "COMPLETED"
                ? "opu-result completed"
                : "opu-result rejected"
            }
          >

            {selected.status === "COMPLETED"
              ? <CheckCircle size={28} />
              : <AlertCircle size={28} />}

            <div>

              <strong>
                {selected.status === "COMPLETED"
                  ? "Usage completed"
                  : "Usage rejected"}
              </strong>

              <p>
                {selected.status === "COMPLETED"
                  ? "Usage was recorded successfully."
                  : selected.reason ??
                    "No rejection reason recorded."}
              </p>

            </div>

          </div>

          <div className="opu-quantity-grid">

            <div>

              <small>Requested usage</small>

              <strong>
                {formatQuantity(
                  selected.type,
                  selected.quantity
                )}
              </strong>

            </div>

            <div>

              <small>Deducted quota</small>

              <strong>
                {formatQuantity(
                  selected.type,
                  deductedQuantity
                )}
              </strong>

            </div>

            <div>

              <small>Packages used</small>

              <strong>
                {
                  new Set(
                    selected.allocations.map(
                      (item) =>
                        item.subscriptionId
                    )
                  ).size
                }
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
              <dt>Service</dt>

              <dd>
                {services[selected.type].label}
              </dd>
            </div>

            <div>
              <dt>Usage date</dt>

              <dd>
                {formatDate(selected.createdAt)}
              </dd>
            </div>

            <div className="opl-reference">

              <dt>Usage event ID</dt>

              <dd>{selected.id}</dd>

            </div>

          </dl>

          <div className="opu-allocation-heading">

            <Layers size={21} />

            <h3>Package allocations</h3>

          </div>

          {selected.allocations.length === 0 ? (
            <div className="opu-no-allocations">
              No package quota was allocated
              to this usage event.
            </div>
          ) : (
            <div className="cd-table-scroll">

              <table className="cd-table">

                <thead>
                  <tr>
                    <th>Package</th>
                    <th>Quota deducted</th>
                    <th>Package expiry</th>
                  </tr>
                </thead>

                <tbody>

                  {selected.allocations.map(
                    (allocation) => (
                      <tr key={allocation.id}>

                        <td>

                          <strong>
                            {
                              allocation.subscription
                                .packageName
                            }
                          </strong>

                        </td>

                        <td>
                          {formatQuantity(
                            selected.type,
                            allocation.quantity
                          )}
                        </td>

                        <td>
                          {formatDate(
                            allocation.subscription
                              .expiresAt
                          )}
                        </td>

                      </tr>
                    )
                  )}

                </tbody>

              </table>

            </div>
          )}

        </section>
      )}

      <section className="cd-panel">

        <div className="ops-panel-heading">

          <div>
            <h2>Usage records</h2>

            <p>
              {pagination
                ? `${pagination.total} matching usage ${
                    pagination.total === 1
                      ? "event"
                      : "events"
                  }`
                : "Subscriber usage history"}
            </p>
          </div>

          <div className="cd-service-icon blue">
            <Activity size={22} />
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
                aria-label="Search usage records"
                placeholder="Search subscriber or SIM number"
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
            aria-label="Filter usage service"
            value={type}
            onChange={(event) => {
              setType(
                event.target.value as
                  | "ALL"
                  | UsageType
              );

              setPage(1);
              setSelected(null);
            }}
          >

            <option value="ALL">
              All services
            </option>

            <option value="VOICE">
              Voice
            </option>

            <option value="DATA">
              Internet
            </option>

            <option value="SMS">
              SMS
            </option>

          </select>

          <select
            className="ops-filter"
            aria-label="Filter usage status"
            value={status}
            onChange={(event) => {
              setStatus(
                event.target.value as
                  | "ALL"
                  | UsageStatus
              );

              setPage(1);
              setSelected(null);
            }}
          >

            <option value="ALL">
              All statuses
            </option>

            <option value="COMPLETED">
              Completed
            </option>

            <option value="REJECTED">
              Rejected
            </option>

          </select>

          {(query ||
            type !== "ALL" ||
            status !== "ALL") && (
            <button
              type="button"
              className="ops-refresh"
              onClick={() => {
                setSearch("");
                setQuery("");
                setType("ALL");
                setStatus("ALL");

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
              ? "Loading usage records..."
              : "Usage information is unavailable."}

          </div>
        ) : records.length === 0 ? (
          <div className="ops-empty">

            <Activity size={34} />

            <h3>No usage events found</h3>

            <p>
              Try another search or filter.
            </p>

          </div>
        ) : (
          <div
            className="cd-table-scroll"
            aria-busy={loading}
          >

            <table className="cd-table opu-table">

              <thead>
                <tr>
                  <th>Subscriber</th>
                  <th>Service</th>
                  <th>Requested usage</th>
                  <th>Status</th>
                  <th>Packages</th>
                  <th>Date</th>
                  <th>Details</th>
                </tr>
              </thead>

              <tbody>

                {records.map((record) => {
                  const service =
                    services[record.type];

                  const Icon = service.icon;

                  const packageNames = [
                    ...new Set(
                      record.allocations.map(
                        (allocation) =>
                          allocation.subscription
                            .packageName
                      )
                    ),
                  ];

                  return (
                    <tr key={record.id}>

                      <td>
                        <div className="opl-cell">

                          <strong>
                            {
                              record.subscriber
                                .account.name
                            }
                          </strong>

                          <small>
                            {
                              record.subscriber
                                .simNumber
                            }
                          </small>

                        </div>
                      </td>

                      <td>

                        <div className="ops-person">

                          <div
                            className={
                              `cd-service-icon ${service.color}`
                            }
                          >
                            <Icon size={20} />
                          </div>

                          <strong>
                            {service.label}
                          </strong>

                        </div>

                      </td>

                      <td>
                        <strong>
                          {formatQuantity(
                            record.type,
                            record.quantity
                          )}
                        </strong>
                      </td>

                      <td>
                        <span
                          className={
                            record.status ===
                            "COMPLETED"
                              ? "ops-status active"
                              : "ops-status suspended"
                          }
                        >
                          {record.status}
                        </span>
                      </td>

                      <td>

                        <span className="opu-packages">
                          {packageNames.length
                            ? packageNames.join(", ")
                            : "—"}
                        </span>

                      </td>

                      <td>
                        {formatDate(record.createdAt)}
                      </td>

                      <td>

                        <button
                          type="button"
                          className="ops-refresh"
                          aria-label={`Inspect usage ${record.id}`}
                          onClick={() =>
                            inspect(record)
                          }
                        >
                          <Eye size={17} />
                          View
                        </button>

                      </td>

                    </tr>
                  );
                })}

              </tbody>

            </table>

          </div>
        )}

        {pagination && (
          <div className="ops-pagination">

            <span>
              {pagination.total} usage events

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

                  setPage(
                    (value) => value - 1
                  );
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

                  setPage(
                    (value) => value + 1
                  );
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