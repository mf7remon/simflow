import { createHash } from "node:crypto";
import { Prisma, type Subscriber } from "@/generated/prisma/client";
import { prisma } from "./prisma";
import { AuthError } from "./auth";

type DatabaseTransaction = Prisma.TransactionClient;

export interface BillingResult {
  statusCode: number;
  body: Prisma.InputJsonObject;
}

export function getIdempotencyKey(request: Request) {
  const key = request.headers.get("Idempotency-Key") ?? "";

  if (!/^[A-Za-z0-9._:-]{8,128}$/.test(key)) {
    throw new AuthError(400, "A valid idempotency key is required.");
  }

  return key;
}

export async function readBillingBody(request: Request) {
  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    .trim()
    .toLowerCase();

  if (contentType !== "application/json") {
    throw new AuthError(415, "JSON request required.");
  }

  const text = await request.text();

  if (text.length > 4096) {
    throw new AuthError(413, "Request is too large.");
  }

  try {
    const body: unknown = JSON.parse(text);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new Error("Invalid body.");
    }

    return body as Record<string, unknown>;
  } catch {
    throw new AuthError(400, "Invalid request body.");
  }
}

function replayRequest(
  existing: {
    requestHash: string;
    response: Prisma.JsonValue;
    statusCode: number | null;
  },
  requestHash: string
): BillingResult {
  if (existing.requestHash !== requestHash) {
    throw new AuthError(
      422,
      "Idempotency key was used with a different request."
    );
  }

  if (
    !existing.response ||
    typeof existing.response !== "object" ||
    Array.isArray(existing.response) ||
    existing.statusCode === null
  ) {
    throw new AuthError(409, "Request is already processing.");
  }

  return {
    statusCode: existing.statusCode,
    body: existing.response as Prisma.InputJsonObject,
  };
}

export async function withBillingRequest(
  subscriberId: string,
  key: string,
  payload: Prisma.InputJsonObject,
  operation: (
    tx: DatabaseTransaction,
    subscriber: Subscriber
  ) => Promise<BillingResult>
): Promise<BillingResult> {
  const requestHash = createHash("sha256")
    .update(JSON.stringify(payload))
    .digest("hex");

  const where = {
    subscriberId_key: {
      subscriberId,
      key,
    },
  };

  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      return await prisma.$transaction(
        async (tx) => {
          const existing = await tx.idempotencyRequest.findUnique({
            where,
          });

          if (existing) {
            return replayRequest(existing, requestHash);
          }

          const subscriber = await tx.subscriber.findUnique({
            where: { id: subscriberId },
          });

          if (!subscriber) {
            throw new AuthError(404, "Subscriber not found.");
          }

          if (subscriber.status !== "ACTIVE") {
            throw new AuthError(403, "SIM is suspended.");
          }

          await tx.idempotencyRequest.create({
            data: {
              subscriberId,
              key,
              requestHash,
            },
          });

          const result = await operation(tx, subscriber);

          await tx.idempotencyRequest.update({
            where,

            data: {
              response: result.body,
              statusCode: result.statusCode,
            },
          });

          return result;
        },
        {
          isolationLevel: Prisma.TransactionIsolationLevel.Serializable,
          maxWait: 30000,
          timeout: 30000,
        }
      );
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2002") {
          const existing = await prisma.idempotencyRequest.findUnique({
            where,
          });

          if (existing) {
            return replayRequest(existing, requestHash);
          }
        }

        if (error.code === "P2034") {
          if (attempt < 2) {
            await new Promise((resolve) =>
              setTimeout(resolve, 100 * (attempt + 1))
            );

            continue;
          }

          throw new AuthError(
            409,
            "Concurrent billing conflict. Please retry."
          );
        }
      }

      throw error;
    }
  }

  throw new AuthError(500, "Billing operation failed.");
}