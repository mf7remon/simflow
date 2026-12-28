"use client";

import { useEffect, useRef, useState } from "react";

import {
  ShoppingBag,
  Plus,
  Search,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Phone,
  Wifi,
  MessageSquare,
  Layers,
  CheckCircle,
  AlertCircle,
} from "lucide-react";

import {
  api,
  ApiError,
  formatMoney,
} from "@/lib/client-api";

type PackageType =
  | "VOICE"
  | "DATA"
  | "SMS"
  | "COMBO";

type PackageFilter = "ALL" | PackageType;

type Plan = {
  id: string;
  code: string;
  name: string;
  description: string;
  type: PackageType;
  pricePaisa: number;
  voiceSeconds: number;
  dataMb: number;
  smsCount: number;
  validityDays: number;
  isActive: boolean;
};

type Catalog = {
  success: boolean;
  packages: Plan[];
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

const packageTypes = [
  {
    value: "VOICE",
    label: "Voice",
    icon: Phone,
  },
  {
    value: "DATA",
    label: "Internet",
    icon: Wifi,
  },
  {
    value: "SMS",
    label: "SMS",
    icon: MessageSquare,
  },
  {
    value: "COMBO",
    label: "Combo",
    icon: Layers,
  },
] as const;

function emptyForm() {
  return {
    code: "",
    name: "",
    description: "",
    type: "DATA" as PackageType,
    price: "",
    validityDays: "7",
    voiceMinutes: "",
    dataMb: "",
    smsCount: "",
  };
}

function wholeNumber(
  value: string,
  label: string,
  minimum: number,
  maximum: number
) {
  const number = Number(value || "0");

  if (
    !/^\d+$/.test(value || "0") ||
    !Number.isSafeInteger(number) ||
    number < minimum ||
    number > maximum
  ) {
    throw new Error(
      `${label} must be between ${minimum} and ${maximum}.`
    );
  }

  return number;
}

function priceToPaisa(value: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value)) {
    throw new Error(
      "Enter a valid price with up to two decimal places."
    );
  }

  const [whole, fraction = ""] = value.split(".");

  const paisa =
    Number(whole) * 100 +
    Number(fraction.padEnd(2, "0"));

  if (
    !Number.isSafeInteger(paisa) ||
    paisa < 100 ||
    paisa > 100000
  ) {
    throw new Error(
      "Package price must be between ৳1 and ৳1,000."
    );
  }

  return paisa;
}

function quotaLabel(plan: Plan) {
  const quotas: string[] = [];

  if (plan.dataMb > 0) {
    quotas.push(
      plan.dataMb >= 1000
        ? `${plan.dataMb / 1000} GB`
        : `${plan.dataMb} MB`
    );
  }

  if (plan.voiceSeconds > 0) {
    const minutes = Math.floor(
      plan.voiceSeconds / 60
    );

    const seconds = plan.voiceSeconds % 60;

    quotas.push(
      `${minutes} min${
        seconds ? ` ${seconds} sec` : ""
      }`
    );
  }

  if (plan.smsCount > 0) {
    quotas.push(`${plan.smsCount} SMS`);
  }

  return quotas.join(" · ");
}

export default function OperatorPackages({
  refreshToken,
  onUpdated,
  onSessionExpired,
}: Props) {
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");

  const [filter, setFilter] =
    useState<PackageFilter>("ALL");

  const [page, setPage] = useState(1);

  const [result, setResult] = useState<{
    key: string;
    data: Catalog;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(emptyForm);

  const [selection, setSelection] =
    useState<Plan | null>(null);

  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  const [message, setMessage] = useState("");
  const [actionError, setActionError] = useState("");

  const queryKey = new URLSearchParams({
    q: query,
    type: filter,
    page: String(page),
  }).toString();

  const catalog =
    result?.key === queryKey
      ? result.data
      : null;

  const packages = catalog?.packages ?? [];
  const pagination = catalog?.pagination;

  useEffect(() => {
    let disposed = false;
    let controller: AbortController | null = null;

    async function loadPackages() {
      if (disposed || controller) return;

      controller = new AbortController();

      setLoading(true);

      try {
        const response = await api<Catalog>(
          `/packages?${queryKey}`,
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
            : "Unable to load package catalog."
        );
      } finally {
        controller = null;

        if (!disposed) {
          setLoading(false);
        }
      }
    }

    void loadPackages();

    const timer = window.setInterval(() => {
      if (
        document.visibilityState === "visible" &&
        !savingRef.current
      ) {
        void loadPackages();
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

  function updateField(
    field: keyof ReturnType<typeof emptyForm>,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function openCreateForm() {
    setCreating(true);
    setSelection(null);
    setActionError("");
    setMessage("");
  }

  async function createPackage() {
    if (savingRef.current) return;

    setMessage("");
    setActionError("");

    const code = form.code.trim().toUpperCase();
    const name = form.name.trim();

    let payload;

    try {
      if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
        throw new Error(
          "Use a package code of 3–40 letters, numbers, underscores or hyphens."
        );
      }

      if (name.length < 3 || name.length > 100) {
        throw new Error(
          "Package name must contain 3–100 characters."
        );
      }

      const voiceSeconds =
        form.type === "VOICE" ||
        form.type === "COMBO"
          ? wholeNumber(
              form.voiceMinutes,
              "Voice minutes",
              0,
              60000
            ) * 60
          : 0;

      const dataMb =
        form.type === "DATA" ||
        form.type === "COMBO"
          ? wholeNumber(
              form.dataMb,
              "Data MB",
              0,
              1000000
            )
          : 0;

      const smsCount =
        form.type === "SMS" ||
        form.type === "COMBO"
          ? wholeNumber(
              form.smsCount,
              "SMS count",
              0,
              100000
            )
          : 0;

      const quotaCount = [
        voiceSeconds,
        dataMb,
        smsCount,
      ].filter((value) => value > 0).length;

      if (
        (form.type === "COMBO" &&
          quotaCount < 2) ||
        (form.type !== "COMBO" &&
          quotaCount !== 1)
      ) {
        throw new Error(
          form.type === "COMBO"
            ? "A Combo package must include at least two services."
            : "Enter a quota greater than zero."
        );
      }

      payload = {
        code,
        name,
        description: form.description.trim(),
        type: form.type,
        pricePaisa: priceToPaisa(form.price),
        validityDays: wholeNumber(
          form.validityDays,
          "Validity",
          1,
          365
        ),
        voiceSeconds,
        dataMb,
        smsCount,
      };
    } catch (error) {
      setActionError(
        error instanceof Error
          ? error.message
          : "Check your package information."
      );

      return;
    }

    savingRef.current = true;
    setSaving(true);

    try {
      const response = await api<{
        success: boolean;
        message: string;
        package: Plan;
      }>("/packages", {
        method: "POST",
        body: payload,
      });

      setMessage(
        `${response.package.name} created successfully and is available in the customer store.`
      );

      setCreating(false);
      setForm(emptyForm());

      setSearch(response.package.code);
      setQuery(response.package.code);
      setFilter("ALL");
      setPage(1);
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
          : "Unable to confirm package creation."
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
      onUpdated();
    }
  }

  function requestStatusChange(plan: Plan) {
    setSelection(plan);
    setMessage("");
    setActionError("");

    requestAnimationFrame(() => {
      document
        .getElementById("opp-confirmation")
        ?.scrollIntoView({
          behavior: "smooth",
          block: "center",
        });
    });
  }

  async function changePackageStatus() {
    if (!selection || savingRef.current) return;

    savingRef.current = true;
    setSaving(true);
    setMessage("");
    setActionError("");

    try {
      const response = await api<{
        success: boolean;
        message: string;
        package: Plan;
      }>(`/packages/${selection.id}`, {
        method: "PATCH",
        body: {
          isActive: !selection.isActive,
        },
      });

      setMessage(response.message);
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
          : "Unable to confirm package status."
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
          <h1>Package management</h1>

          <p>
            Create and manage mobile offers for your subscribers.
          </p>
        </div>

        <button
          type="button"
          className="ops-action positive"
          disabled={creating || saving}
          onClick={openCreateForm}
        >
          <Plus size={19} />
          Create package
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

      {creating && (
        <section className="cd-panel">

          <div className="ops-panel-heading">

            <div>
              <h2>Create a mobile package</h2>
              <p>
                Configure the price, allowances and validity.
              </p>
            </div>

            <div className="cd-service-icon blue">
              <ShoppingBag size={22} />
            </div>

          </div>

          <form
            className="opp-form"
            onSubmit={(event) => {
              event.preventDefault();
              void createPackage();
            }}
          >

            <div className="opp-type-grid">

              {packageTypes.map((item) => {
                const Icon = item.icon;

                return (
                  <button
                    key={item.value}
                    type="button"
                    aria-pressed={
                      form.type === item.value
                    }
                    className={
                      form.type === item.value
                        ? "opp-type selected"
                        : "opp-type"
                    }
                    disabled={saving}
                    onClick={() =>
                      setForm((current) => ({
                        ...current,
                        type: item.value,
                        voiceMinutes: "",
                        dataMb: "",
                        smsCount: "",
                      }))
                    }
                  >
                    <Icon size={25} />
                    <strong>{item.label}</strong>
                  </button>
                );
              })}

            </div>

            <div className="opp-form-grid">

              <label>
                Package name
                <input
                  required
                  minLength={3}
                  maxLength={100}
                  placeholder="e.g. Internet Daily"
                  value={form.name}
                  disabled={saving}
                  onChange={(event) =>
                    updateField(
                      "name",
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                Package code
                <input
                  required
                  maxLength={40}
                  placeholder="e.g. DATA_DAILY"
                  value={form.code}
                  disabled={saving}
                  onChange={(event) =>
                    updateField(
                      "code",
                      event.target.value.toUpperCase()
                    )
                  }
                />
              </label>

              <label>
                Price (BDT)
                <input
                  required
                  type="number"
                  min="1"
                  max="1000"
                  step="0.01"
                  placeholder="49"
                  value={form.price}
                  disabled={saving}
                  onChange={(event) =>
                    updateField(
                      "price",
                      event.target.value
                    )
                  }
                />
              </label>

              <label>
                Validity (days)
                <input
                  required
                  type="number"
                  min="1"
                  max="365"
                  step="1"
                  value={form.validityDays}
                  disabled={saving}
                  onChange={(event) =>
                    updateField(
                      "validityDays",
                      event.target.value
                    )
                  }
                />
              </label>

              {(form.type === "VOICE" ||
                form.type === "COMBO") && (
                <label>
                  Voice allowance (minutes)
                  <input
                    type="number"
                    min="0"
                    max="60000"
                    step="1"
                    placeholder="100"
                    value={form.voiceMinutes}
                    disabled={saving}
                    onChange={(event) =>
                      updateField(
                        "voiceMinutes",
                        event.target.value
                      )
                    }
                  />
                </label>
              )}

              {(form.type === "DATA" ||
                form.type === "COMBO") && (
                <label>
                  Data allowance (MB)
                  <input
                    type="number"
                    min="0"
                    max="1000000"
                    step="1"
                    placeholder="1000"
                    value={form.dataMb}
                    disabled={saving}
                    onChange={(event) =>
                      updateField(
                        "dataMb",
                        event.target.value
                      )
                    }
                  />
                </label>
              )}

              {(form.type === "SMS" ||
                form.type === "COMBO") && (
                <label>
                  SMS allowance
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    step="1"
                    placeholder="50"
                    value={form.smsCount}
                    disabled={saving}
                    onChange={(event) =>
                      updateField(
                        "smsCount",
                        event.target.value
                      )
                    }
                  />
                </label>
              )}

              <label className="opp-full-width">
                Description
                <textarea
                  rows={3}
                  maxLength={500}
                  placeholder="Describe the mobile offer."
                  value={form.description}
                  disabled={saving}
                  onChange={(event) =>
                    updateField(
                      "description",
                      event.target.value
                    )
                  }
                />
              </label>

            </div>

            {form.type === "COMBO" && (
              <div className="opp-note">
                Combo packages must include at least two
                positive service allowances.
              </div>
            )}

            <div className="opp-form-footer">

              <p>
                New packages are published to the simulated
                customer store immediately.
              </p>

              <div>

                <button
                  type="button"
                  className="ops-refresh"
                  disabled={saving}
                  onClick={() => {
                    setCreating(false);
                    setForm(emptyForm());
                    setActionError("");
                  }}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="ops-action positive"
                  disabled={saving}
                >
                  <Plus size={17} />

                  {saving
                    ? "Creating..."
                    : "Publish package"}
                </button>

              </div>

            </div>

          </form>

        </section>
      )}

      {selection && (
        <section
          id="opp-confirmation"
          className="ops-confirmation"
        >

          <div>
            <h3>
              {selection.isActive
                ? "Deactivate this package?"
                : "Activate this package?"}
            </h3>

            <strong>
              {selection.name} · {selection.code}
            </strong>

            <p>
              {selection.isActive
                ? "This package will no longer appear in the customer store. Existing subscriptions will remain valid."
                : "This package will become available for new customer purchases."}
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
                selection.isActive
                  ? "ops-action danger"
                  : "ops-action positive"
              }
              disabled={saving}
              onClick={changePackageStatus}
            >
              {saving
                ? "Updating..."
                : selection.isActive
                  ? "Confirm deactivation"
                  : "Confirm activation"}
            </button>

          </div>

        </section>
      )}

      <section className="cd-panel">

        <div className="ops-panel-heading">

          <div>
            <h2>Package catalog</h2>
            <p>
              {pagination
                ? `${pagination.total} matching ${
                    pagination.total === 1
                      ? "package"
                      : "packages"
                  }`
                : "Manage your mobile offers"}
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
                aria-label="Search packages"
                placeholder="Search package name or code"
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
            aria-label="Filter package type"
            value={filter}
            onChange={(event) => {
              setFilter(
                event.target.value as PackageFilter
              );
              setPage(1);
            }}
          >
            <option value="ALL">All types</option>

            {packageTypes.map((item) => (
              <option
                key={item.value}
                value={item.value}
              >
                {item.label}
              </option>
            ))}

          </select>

          {(query || filter !== "ALL") && (
            <button
              type="button"
              className="ops-refresh"
              onClick={() => {
                setSearch("");
                setQuery("");
                setFilter("ALL");
                setPage(1);
              }}
            >
              Clear filters
            </button>
          )}

        </div>

        {!catalog ? (
          <div className="ops-empty">
            {loading
              ? "Loading package catalog..."
              : "Package catalog is unavailable."}
          </div>
        ) : packages.length === 0 ? (
          <div className="ops-empty">
            <ShoppingBag size={34} />
            <h3>No packages found</h3>
            <p>Try a different search or filter.</p>
          </div>
        ) : (
          <div
            className="cd-table-scroll"
            aria-busy={loading}
          >
            <table className="cd-table ops-table">

              <thead>
                <tr>
                  <th>Package</th>
                  <th>Type</th>
                  <th>Allowance</th>
                  <th>Price</th>
                  <th>Validity</th>
                  <th>Status</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>

                {packages.map((plan) => {
                  const item = packageTypes.find(
                    (type) =>
                      type.value === plan.type
                  );

                  const Icon = item?.icon ?? Layers;

                  return (
                    <tr key={plan.id}>

                      <td>
                        <div className="ops-person">

                          <div
                            className="cd-service-icon blue"
                          >
                            <Icon size={20} />
                          </div>

                          <div>
                            <strong>
                              {plan.name}
                            </strong>

                            <small>
                              {plan.code}
                            </small>
                          </div>

                        </div>
                      </td>

                      <td>{item?.label ?? plan.type}</td>

                      <td>{quotaLabel(plan)}</td>

                      <td>
                        <strong>
                          ৳{formatMoney(plan.pricePaisa)}
                        </strong>
                      </td>

                      <td>
                        {plan.validityDays}{" "}
                        {plan.validityDays === 1
                          ? "day"
                          : "days"}
                      </td>

                      <td>
                        <span
                          className={
                            plan.isActive
                              ? "ops-status active"
                              : "ops-status suspended"
                          }
                        >
                          {plan.isActive
                            ? "ACTIVE"
                            : "INACTIVE"}
                        </span>
                      </td>

                      <td>
                        <button
                          type="button"
                          className={
                            plan.isActive
                              ? "ops-row-action suspend"
                              : "ops-row-action activate"
                          }
                          disabled={saving || creating}
                          onClick={() =>
                            requestStatusChange(plan)
                          }
                        >
                          {plan.isActive
                            ? "Deactivate"
                            : "Activate"}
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
              {pagination.total}{" "}
              {pagination.total === 1
                ? "package"
                : "packages"}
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