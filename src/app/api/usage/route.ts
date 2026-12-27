import { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

import {
  AuthError,
  requireAccount,
  requireSameOrigin,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

import {
  getIdempotencyKey,
  readBillingBody,
  withBillingRequest,
} from "@/lib/billing";

import { recordUsage } from "@/lib/usage-engine";

export const runtime = "nodejs";

// Simulate telecom usage
export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);

    const account = await requireAccount(request, "CUSTOMER");

    if (!account.subscriber) {
      throw new AuthError(409, "Subscriber not found.");
    }

    const body = await readBillingBody(request);

    const type = body.type;
    const quantity = body.quantity;

    if (
      type !== "VOICE" &&
      type !== "DATA" &&
      type !== "SMS"
    ) {
      throw new AuthError(400, "Invalid usage type.");
    }

    if (
      typeof quantity !== "number" ||
      !Number.isSafeInteger(quantity) ||
      quantity <= 0
    ) {
      throw new AuthError(400, "Invalid usage quantity.");
    }

    const key = getIdempotencyKey(request);

    const result = await withBillingRequest(
      account.subscriber.id,
      key,
      {
        operation: "TELECOM_USAGE",
        type,
        quantity,
      },
      async (tx, subscriber) => {
        return recordUsage(
          tx,
          subscriber.id,
          type,
          quantity
        );
      }
    );

    return jsonResponse(result.body, result.statusCode);
  } catch (error) {
    return handleAuthError(error);
  }
}

// View telecom usage history
export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);

    if (
      account.role === "CUSTOMER" &&
      !account.subscriber
    ) {
      throw new AuthError(404, "Subscriber not found.");
    }

    const subscriberId =
      request.nextUrl.searchParams
        .get("subscriberId")
        ?.trim();

    if (
      account.role === "CUSTOMER" &&
      subscriberId &&
      subscriberId !== account.subscriber!.id
    ) {
      throw new AuthError(403, "Access denied.");
    }

    const where: Prisma.UsageRecordWhereInput =
      account.role === "CUSTOMER"
        ? { subscriberId: account.subscriber!.id }
        : subscriberId
          ? { subscriberId }
          : {};

    const type =
      request.nextUrl.searchParams.get("type") ?? "ALL";

    const status =
      request.nextUrl.searchParams.get("status") ?? "ALL";

    if (
      type === "VOICE" ||
      type === "DATA" ||
      type === "SMS"
    ) {
      where.type = type;
    } else if (type !== "ALL") {
      throw new AuthError(400, "Invalid usage type.");
    }

    if (
      status === "COMPLETED" ||
      status === "REJECTED"
    ) {
      where.status = status;
    } else if (status !== "ALL") {
      throw new AuthError(400, "Invalid usage status.");
    }

    const q = (
      request.nextUrl.searchParams.get("q") ?? ""
    ).trim().slice(0, 100);

    if (account.role === "OPERATOR" && q) {
      where.subscriber = {
        OR: [
          {
            simNumber: {
              contains: q,
              mode: "insensitive",
            },
          },
          {
            account: {
              name: {
                contains: q,
                mode: "insensitive",
              },
            },
          },
        ],
      };
    }

    const rawPage = Number(
      request.nextUrl.searchParams.get("page") ?? "1"
    );

    const page =
      Number.isSafeInteger(rawPage) && rawPage > 0
        ? Math.min(rawPage, 10000)
        : 1;

    const pageSize = 20;

    const [records, total] = await prisma.$transaction(
      [
        prisma.usageRecord.findMany({
          where,

          orderBy: [
            { createdAt: "desc" },
            { id: "desc" },
          ],

          skip: (page - 1) * pageSize,
          take: pageSize,

          include: {
            subscriber: {
              select: {
                id: true,
                simNumber: true,
                account: {
                  select: {
                    name: true,
                  },
                },
              },
            },

            allocations: {
              include: {
                subscription: {
                  select: {
                    packageName: true,
                    expiresAt: true,
                  },
                },
              },
            },
          },
        }),

        prisma.usageRecord.count({ where }),
      ],
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,
      }
    );

    return jsonResponse({
      success: true,

      usageRecords: records.map((record) => ({
        ...record,

        unit:
          record.type === "VOICE"
            ? "SECONDS"
            : record.type === "DATA"
              ? "MB"
              : "SMS",
      })),

      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    });
  } catch (error) {
    return handleAuthError(error);
  }
}