export type Subscriber = {
  id: string;
  simNumber: string;
  status: "ACTIVE" | "SUSPENDED";
  balancePaisa: number;
};

export type Account = {
  id: string;
  name: string;
  email: string;
  role: "CUSTOMER" | "OPERATOR";
  subscriber: Subscriber | null;
};

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
    public data: Record<string, unknown> = {}
  ) {
    super(message);
    this.name = "ApiError";
  }
}

type ApiOptions = {
  method?: "GET" | "POST" | "PATCH";
  body?: unknown;
  key?: string;
  signal?: AbortSignal;
};

export async function api<T>(
  path: string,
  options: ApiOptions = {}
): Promise<T> {
  const headers = new Headers();

  if (options.body !== undefined) {
    headers.set("Content-Type", "application/json");
  }

  if (options.key) {
    headers.set("Idempotency-Key", options.key);
  }

  const response = await fetch(`/api${path}`, {
    method: options.method ?? "GET",
    headers,
    credentials: "same-origin",
    cache: "no-store",
    signal: options.signal,

    body:
      options.body === undefined
        ? undefined
        : JSON.stringify(options.body),
  });

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    throw new ApiError(
      response.status,
      data?.message ?? "Something went wrong. Please try again.",
      data ?? {}
    );
  }

  return data as T;
}

export function formatMoney(paisa: number) {
  return new Intl.NumberFormat("en-BD", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(paisa / 100);
}