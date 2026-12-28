"use client";

import { useEffect, useRef, useState } from "react";

import {
  Wifi,
  Phone,
  MessageSquare,
  Activity,
  CheckCircle,
  AlertCircle,
  ArrowRight,
  RefreshCw,
  Loader,
  ShieldCheck,
} from "lucide-react";

import {
  api,
  ApiError,
  type Subscriber,
} from "@/lib/client-api";

type UsageKind = "VOICE" | "DATA" | "SMS";

type QuotaSummary = {
  remainingVoiceSeconds: number;
  remainingDataMb: number;
  remainingSms: number;
};

type PendingUsage = {
  key: string;
  type: UsageKind;
  quantity: number;
};

type UsageReceipt = {
  usageId: string;
  type: UsageKind;
  status: "COMPLETED" | "REJECTED";
  quantity: number;
  remainingQuantity: number;
  message: string;
  allocations: {
    subscriptionId: string;
    packageName: string;
    quantity: number;
  }[];
};

const services = {
  VOICE: {
    label: "Voice call",
    icon: Phone,
    unit: "SECONDS",
    title: "Call duration",
    color: "green",
    limit: 86400,
    presets: [
      { value: 60, label: "1 min" },
      { value: 300, label: "5 min" },
      { value: 600, label: "10 min" },
      { value: 1800, label: "30 min" },
    ],
  },

  DATA: {
    label: "Internet",
    icon: Wifi,
    unit: "MB",
    title: "Data usage",
    color: "blue",
    limit: 50000,
    presets: [
      { value: 50, label: "50 MB" },
      { value: 100, label: "100 MB" },
      { value: 250, label: "250 MB" },
      { value: 500, label: "500 MB" },
    ],
  },

  SMS: {
    label: "SMS",
    icon: MessageSquare,
    unit: "SMS",
    title: "Number of messages",
    color: "purple",
    limit: 1000,
    presets: [
      { value: 1, label: "1 SMS" },
      { value: 3, label: "3 SMS" },
      { value: 5, label: "5 SMS" },
      { value: 10, label: "10 SMS" },
    ],
  },
};

function formatUsage(
  type: UsageKind,
  quantity: number
) {
  if (type === "VOICE") {
    const min = Math.floor(quantity / 60);
    const sec = quantity % 60;

    return sec
      ? `${min}m ${sec}s`
      : `${min} min`;
  }

  return type === "DATA"
    ? `${quantity.toLocaleString("en-BD")} MB`
    : `${quantity} SMS`;
}

function readPending(
  storageKey: string
): PendingUsage | null {
  try {
    const raw = sessionStorage.getItem(storageKey);

    if (!raw) return null;

    const saved = JSON.parse(raw);
    const type = saved.type as UsageKind;

    if (
      (
        type === "VOICE" ||
        type === "DATA" ||
        type === "SMS"
      ) &&
      typeof saved.key === "string" &&
      /^[A-Za-z0-9._:-]{8,128}$/.test(saved.key) &&
      Number.isSafeInteger(saved.quantity) &&
      saved.quantity > 0 &&
      saved.quantity <= services[type].limit
    ) {
      return saved;
    }
  } catch {
    return null;
  }

  return null;
}

function clearPending(
  storageKey: string,
  requestKey: string
) {
  try {
    if (readPending(storageKey)?.key === requestKey) {
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // The same request remains safe to retry.
  }
}

export default function CustomerUsage({
  accountId,
  subscriber,
  summary,
  onUpdated,
  onSessionExpired,
  onStore,
  onHistory,
}: {
  accountId: string;
  subscriber: Subscriber;
  summary: QuotaSummary;
  onUpdated: () => void;
  onSessionExpired: () => void;
  onStore: () => void;
  onHistory: () => void;
}) {
  const storageKey = `simflow:usage:${accountId}`;

  const [pending, setPending] =
    useState<PendingUsage | null>(() =>
      readPending(storageKey)
    );

  const [type, setType] =
    useState<UsageKind>(pending?.type ?? "VOICE");

  const [quantity, setQuantity] = useState(
    String(pending?.quantity ?? 300)
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [receipt, setReceipt] =
    useState<UsageReceipt | null>(null);

  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const available = {
    VOICE: summary.remainingVoiceSeconds,
    DATA: summary.remainingDataMb,
    SMS: summary.remainingSms,
  };

  const service = services[type];

  const amount = pending?.quantity ?? Number(quantity);

  const valid =
    /^\d+$/.test(quantity) &&
    Number.isSafeInteger(amount) &&
    amount > 0 &&
    amount <= service.limit;

  const insufficient =
    valid && amount > available[type];

  const locked = busy || !!pending;

function changeType(next: UsageKind) {
  if (locked) return;

  setReceipt(null);
  setType(next);

  setQuantity(
    next === "VOICE"
      ? "300"
      : next === "DATA"
        ? "100"
        : "1"
  );

  setError("");
}

  async function simulate() {
    if (
      !valid ||
      busy ||
      inFlight.current ||
      receipt ||
      (
        subscriber.status !== "ACTIVE" &&
        !pending
      )
    ) {
      return;
    }

    inFlight.current = true;
    setBusy(true);
    setError("");

    const request: PendingUsage = pending ?? {
      key: crypto.randomUUID(),
      type,
      quantity: amount,
    };

    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify(request)
      );

      setPending(request);

      const result = await api<UsageReceipt>(
        "/usage",
        {
          method: "POST",
          key: request.key,
          body: {
            type: request.type,
            quantity: request.quantity,
          },
        }
      );

      if (
        result.status !== "COMPLETED" ||
        !result.usageId
      ) {
        throw new Error("Usage outcome is unconfirmed.");
      }

      clearPending(storageKey, request.key);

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

      // Insufficient quota is a recorded, final outcome.
      if (
        err instanceof ApiError &&
        err.status === 409 &&
        err.data.status === "REJECTED" &&
        typeof err.data.usageId === "string" &&
        typeof err.data.availableQuantity === "number"
      ) {
        clearPending(storageKey, request.key);

        setPending(null);

        setReceipt({
          usageId: err.data.usageId,
          type: request.type,
          status: "REJECTED",
          quantity: request.quantity,
          remainingQuantity: err.data.availableQuantity,
          message: err.message,
          allocations: [],
        });

        onUpdated();
        return;
      }

      const definitiveFailure =
        err instanceof ApiError &&
        (
          [400, 413, 415, 422].includes(err.status) ||
          (
            err.status === 403 &&
            err.message === "SIM is suspended."
          )
        );

      if (definitiveFailure) {
        clearPending(
          storageKey,
          request.key
        );

        setPending(null);
        setError(err.message);
      } else {
        setError(
          "Usage outcome is unconfirmed. Retry the saved request to avoid duplicate deductions."
        );
      }
    } finally {
      inFlight.current = false;

      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  function startNewUsage() {
    setReceipt(null);
    setError("");
  }

  return (
    <>

      <div className="cd-usage-quota-grid">

        {(["VOICE", "DATA", "SMS"] as const).map(
          (kind) => {
            const item = services[kind];
            const Icon = item.icon;

            return (
              <div
                className="cd-quota-card"
                key={kind}
              >

                <div
                  className={
                    `cd-service-icon ${item.color}`
                  }
                >
                  <Icon size={23} />
                </div>

                <span>{item.label} remaining</span>

                <strong>
                  {formatUsage(kind, available[kind])}
                </strong>

                <small>Active package allowance</small>

              </div>
            );
          }
        )}

      </div>

      <div className="cd-recharge-layout">

        <section className="cd-panel">

          <div className="cd-section-heading">
            <div>
              <h2>Simulate mobile usage</h2>
              <p>
                Select a service to submit a usage event.
              </p>
            </div>

            <div className="cd-service-icon blue">
              <Activity size={23} />
            </div>
          </div>

          <label className="cd-recharge-label">
            Service type
          </label>

          <div className="cd-service-choices">

            {(["VOICE", "DATA", "SMS"] as const).map(
              (kind) => {
                const item = services[kind];
                const Icon = item.icon;

                return (
                  <button
                    key={kind}
                    disabled={locked}
                    className={
                      type === kind ? "selected" : ""
                    }
                    onClick={() => changeType(kind)}
                  >

                    <Icon size={24} />

                    <strong>{item.label}</strong>

                  </button>
                );
              }
            )}

          </div>

          {pending && (
            <div className="cd-warning">
              <RefreshCw size={20} />

              <div>
                <strong>Pending usage request</strong>
                <p>
                  Retry the original request safely.
                </p>
              </div>
            </div>
          )}

          <label
            htmlFor="usage-quantity"
            className="cd-recharge-label"
          >
            {service.title}
          </label>

          <div className="cd-recharge-input">

            <input
              id="usage-quantity"
              type="text"
              inputMode="numeric"
              value={quantity}
              maxLength={5}
              disabled={locked}
              onChange={(event) => {
                setReceipt(null);
                setQuantity(event.target.value);
                setError("");
            }}
            />

            <span className="cd-currency">
              {service.unit}
            </span>

          </div>

          {type === "VOICE" && (
            <p className="cd-recharge-limit">
              60 seconds = 1 minute
            </p>
          )}

          <div className="cd-usage-presets">

            {service.presets.map((preset) => (
              <button
                key={preset.value}
                disabled={locked}
                className={
                  amount === preset.value
                    ? "selected"
                    : ""
                }
                onClick={() => {
                    setReceipt(null);
                    setQuantity(String(preset.value));
                    setError("");
                }}
              >
                {preset.label}
              </button>
            ))}

          </div>

          {insufficient && !pending && !receipt && (
            <div className="cd-warning">
              <AlertCircle size={20} />

              <div>
                <strong>Insufficient quota</strong>
                <p>
                  The charging engine will evaluate this
                  request. No partial usage will be deducted
                  if the quota is insufficient.
                </p>
              </div>
            </div>
          )}

          {error && (
            <div className="error-message" role="alert">
              <AlertCircle size={20} />
              {error}
            </div>
          )}

          {receipt ? (
            <button
              className="primary-button"
              onClick={startNewUsage}
            >
              Start new simulation
              <ArrowRight size={20} />
            </button>
          ) : (
            <button
              className="primary-button"
              disabled={
                !valid ||
                busy ||
                (
                  subscriber.status !== "ACTIVE" &&
                  !pending
                )
              }
              onClick={simulate}
            >
              {busy
                ? "Processing usage..."
                : pending
                  ? "Retry same request"
                  : "Simulate usage"}

              {busy
                ? <Loader size={20} className="spin" />
                : <Activity size={20} />}
            </button>
          )}

          <div className="sandbox-notice">
            <ShieldCheck size={22} />

            <p>
              This simulator does not make real phone calls,
              transmit SMS or consume mobile internet.
              Only your virtual package quota is affected.
            </p>
          </div>

        </section>

        <div>

          <section className="cd-panel">

            <div className="cd-section-heading">
              <div>
                <h2>Usage summary</h2>
                <p>Review your selected service</p>
              </div>
            </div>

            <div className="cd-recharge-summary">

              <div>
                <span>Service</span>
                <strong>{service.label}</strong>
              </div>

              <div>
                <span>Available quota</span>
                <strong>
                  {formatUsage(type, available[type])}
                </strong>
              </div>

              <div>
                <span>Requested usage</span>
                <strong>
                  {valid ? formatUsage(type, amount) : "—"}
                </strong>
              </div>

            </div>

            {!pending && !receipt && (
              <div className="cd-recharge-total">
                <span>Estimated remaining quota</span>

                <strong>
                  {insufficient || !valid
                    ? formatUsage(type, available[type])
                    : formatUsage(
                        type,
                        available[type] - amount
                      )}
                </strong>
              </div>
            )}

            <button
              className="cd-text-button"
              onClick={onStore}
            >
              Browse more packages
              <ArrowRight size={17} />
            </button>

          </section>

          {receipt && (
            <section
              className={
                receipt.status === "COMPLETED"
                  ? "cd-panel cd-usage-result success"
                  : "cd-panel cd-usage-result rejected"
              }
              aria-live="polite"
            >

              <div className="cd-usage-result-icon">
                {receipt.status === "COMPLETED"
                  ? <CheckCircle size={28} />
                  : <AlertCircle size={28} />}
              </div>

              <h2>
                {receipt.status === "COMPLETED"
                  ? "Usage completed"
                  : "Usage rejected"}
              </h2>

              <p>{receipt.message}</p>

              <div className="cd-recharge-summary">

                <div>
                  <span>Requested usage</span>

                  <strong>
                    {formatUsage(
                      receipt.type,
                      receipt.quantity
                    )}
                  </strong>
                </div>

                <div>
                  <span>Quota after request</span>

                  <strong>
                    {formatUsage(
                      receipt.type,
                      receipt.remainingQuantity
                    )}
                  </strong>
                </div>

              </div>

              {receipt.allocations.length > 0 && (
                <div className="cd-usage-allocations">

                  <h3>Package allocation</h3>

                  {receipt.allocations.map((item) => (
                    <div
                      key={item.subscriptionId}
                    >
                      <span>{item.packageName}</span>

                      <strong>
                        {formatUsage(
                          receipt.type,
                          item.quantity
                        )}
                      </strong>
                    </div>
                  ))}

                </div>
              )}

              <button
                className="cd-text-button"
                onClick={onHistory}
              >
                View usage history
                <ArrowRight size={17} />
              </button>

            </section>
          )}

        </div>

      </div>

    </>
  );
}