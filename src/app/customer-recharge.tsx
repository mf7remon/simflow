"use client";

import { useEffect, useRef, useState } from "react";

import {
  Wallet,
  Smartphone,
  Plus,
  ShieldCheck,
  CheckCircle,
  ArrowRight,
  RefreshCw,
  Loader,
  AlertCircle,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
  type Subscriber,
} from "@/lib/client-api";

type PendingRecharge = {
  key: string;
  amountPaisa: number;
};

type RechargeReceipt = {
  success: boolean;
  rechargeId: string;
  amountPaisa: number;
  balancePaisa: number;
  createdAt: string;
};

function parseAmount(value: string) {
  if (!/^\d{1,5}(\.\d{1,2})?$/.test(value)) {
    return null;
  }

  const [whole, fraction = ""] = value.split(".");

  return (
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"))
  );
}

function readPending(
  storageKey: string
): PendingRecharge | null {
  try {
    const value = sessionStorage.getItem(storageKey);

    if (!value) return null;

    const data = JSON.parse(value);

    if (
      typeof data.key === "string" &&
      /^[A-Za-z0-9._:-]{8,128}$/.test(data.key) &&
      Number.isSafeInteger(data.amountPaisa) &&
      data.amountPaisa >= 1000 &&
      data.amountPaisa <= 100000
    ) {
      return data;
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
    const current = readPending(storageKey);

    if (current?.key === requestKey) {
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // A later retry will still use the original key.
  }
}

export default function CustomerRecharge({
  accountId,
  subscriber,
  onUpdated,
  onSessionExpired,
}: {
  accountId: string;
  subscriber: Subscriber;
  onUpdated: () => void;
  onSessionExpired: () => void;
}) {
  const storageKey = `simflow:recharge:${accountId}`;

  const [pending, setPending] =
    useState<PendingRecharge | null>(() =>
      readPending(storageKey)
    );

  const [amount, setAmount] = useState(
    pending
      ? String(pending.amountPaisa / 100)
      : "100"
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const [receipt, setReceipt] =
    useState<RechargeReceipt | null>(null);

  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;

    return () => {
      mounted.current = false;
    };
  }, []);

  const amountPaisa =
    pending?.amountPaisa ?? parseAmount(amount);

  const validAmount =
    amountPaisa !== null &&
    amountPaisa >= 1000 &&
    amountPaisa <= 100000;

  const balanceExceeded =
    !pending &&
    validAmount &&
    subscriber.balancePaisa + amountPaisa > 1000000;

  const canSubmit =
    validAmount &&
    !balanceExceeded &&
    !busy &&
    !receipt &&
    (subscriber.status === "ACTIVE" || !!pending);

  async function recharge() {
    if (!canSubmit || inFlight.current) return;

    if (amountPaisa === null) return;

    inFlight.current = true;
    setBusy(true);
    setError("");

    const request: PendingRecharge = pending ?? {
      key: crypto.randomUUID(),
      amountPaisa,
    };

    try {
      sessionStorage.setItem(
        storageKey,
        JSON.stringify(request)
      );

      setPending(request);

      const result = await api<RechargeReceipt>(
        "/recharges",
        {
          method: "POST",
          key: request.key,
          body: {
            amountPaisa: request.amountPaisa,
          },
        }
      );

      if (!result.success || !result.rechargeId) {
        throw new Error("Recharge outcome is unconfirmed.");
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

      const definitiveFailure =
        err instanceof ApiError &&
        (
          [400, 413, 415, 422].includes(err.status) ||
          (
            err.status === 403 &&
            err.message === "SIM is suspended."
          ) ||
          (
            err.status === 409 &&
            err.message ===
              "Balance limit exceeded or SIM unavailable."
          )
        );

      if (definitiveFailure) {
        clearPending(storageKey, request.key);
        setPending(null);

        setError(err.message);
      } else {
        setError(
          "Recharge outcome is unconfirmed. If a request was saved, retry the same request to avoid duplicate credit."
        );
      }
    } finally {
      inFlight.current = false;

      if (mounted.current) {
        setBusy(false);
      }
    }
  }

  function startNewRecharge() {
    setReceipt(null);
    setError("");
    setAmount("100");
  }

  return (
    <div className="cd-recharge-layout">

      <section className="cd-panel">

        <div className="cd-section-heading">
          <div>
            <h2>Recharge balance</h2>
            <p>Add funds to your virtual SIM.</p>
          </div>

          <div className="cd-service-icon blue">
            <Wallet size={23} />
          </div>
        </div>

        <div className="cd-recharge-sim">

          <div className="cd-service-icon blue">
            <Smartphone size={23} />
          </div>

          <div>
            <small>Recharge for</small>
            <strong>{subscriber.simNumber}</strong>
          </div>

          <span
            className={
              subscriber.status === "ACTIVE"
                ? "cd-status active"
                : "cd-status rejected"
            }
          >
            {subscriber.status}
          </span>

        </div>

        {pending && !receipt && (
          <div className="cd-warning">
            <RefreshCw size={20} />
            <div>
              <strong>Pending recharge request</strong>
              <p>
                Retry the original request.
                It will not create duplicate credit.
              </p>
            </div>
          </div>
        )}

        <label
          className="cd-recharge-label"
          htmlFor="recharge-amount"
        >
          Recharge amount
        </label>

        <div className="cd-recharge-input">
          <span>৳</span>

          <input
            id="recharge-amount"
            type="text"
            inputMode="decimal"
            value={amount}
            maxLength={8}
            disabled={busy || !!pending || !!receipt}
            onChange={(event) => {
              setAmount(event.target.value);
              setError("");
            }}
          />

          <span className="cd-currency">BDT</span>
        </div>

        <p className="cd-recharge-limit">
          Minimum ৳10 · Maximum ৳1,000
        </p>

        <div className="cd-recharge-presets">

          {[50, 100, 200, 300, 500, 1000].map(
            (value) => (
              <button
                key={value}
                type="button"
                disabled={busy || !!pending || !!receipt}
                className={
                  amountPaisa === value * 100
                    ? "selected"
                    : ""
                }
                onClick={() => {
                  setAmount(String(value));
                  setError("");
                }}
              >
                ৳{value}
              </button>
            )
          )}

        </div>

        {balanceExceeded && (
          <div className="error-message" role="alert">
            <AlertCircle size={20} />
            Maximum wallet balance is ৳10,000.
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
            onClick={startNewRecharge}
          >
            Start another recharge
            <Plus size={20} />
          </button>
        ) : (
          <button
            className="primary-button"
            disabled={!canSubmit}
            onClick={recharge}
          >
            {busy
              ? "Processing..."
              : pending
                ? "Retry same request"
                : `Recharge ৳${
                    validAmount
                      ? formatMoney(amountPaisa)
                      : "0.00"
                  }`}

            {busy
              ? <Loader size={20} className="spin" />
              : <ArrowRight size={20} />}
          </button>
        )}

        <div className="sandbox-notice">
          <ShieldCheck size={22} />

          <p>
            This is a simulated recharge.
            No bank account, card or real payment
            is required.
          </p>
        </div>

      </section>

      <div>

        <section className="cd-panel">

          <div className="cd-section-heading">
            <div>
              <h2>Recharge summary</h2>
              <p>Review your balance</p>
            </div>
          </div>

          <div className="cd-recharge-summary">

            <div>
              <span>Current balance</span>
              <strong>
                ৳{formatMoney(subscriber.balancePaisa)}
              </strong>
            </div>

            <div>
              <span>Recharge amount</span>
              <strong>
                ৳{formatMoney(amountPaisa ?? 0)}
              </strong>
            </div>

            <div>
              <span>Recharge fee</span>
              <strong>৳0.00</strong>
            </div>

          </div>

          {!pending && !receipt && (
            <div className="cd-recharge-total">

              <span>Estimated balance after recharge</span>

              <strong>
                ৳{formatMoney(
                  subscriber.balancePaisa +
                  (validAmount ? amountPaisa : 0)
                )}
              </strong>

            </div>
          )}

        </section>

        {receipt && (
          <section
            className="cd-panel cd-recharge-receipt"
            aria-live="polite"
          >

            <div className="cd-receipt-icon">
              <CheckCircle size={29} />
            </div>

            <h2>Recharge successful</h2>
            <p>Your virtual SIM has been credited.</p>

            <div className="cd-receipt-amount">
              +৳{formatMoney(receipt.amountPaisa)}
            </div>

            <div className="cd-recharge-summary">
              <div>
                <span>Balance after transaction</span>
                <strong>
                  ৳{formatMoney(receipt.balancePaisa)}
                </strong>
              </div>

              <div>
                <span>Reference</span>
                <strong className="cd-receipt-reference">
                  {receipt.rechargeId}
                </strong>
              </div>

              <div>
                <span>Transaction date</span>
                <strong>
                  {new Date(
                    receipt.createdAt
                  ).toLocaleString("en-GB", {
                    timeZone: "Asia/Dhaka",
                  })}
                </strong>
              </div>
            </div>

          </section>
        )}

      </div>

    </div>
  );
}