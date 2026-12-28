import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

import {
  AuthError,
  requireAccount,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);

    if (account.role === "CUSTOMER" && !account.subscriber) {
      throw new AuthError(404, "Subscriber not found.");
    }

    const subscriberId =
      request.nextUrl.searchParams.get("subscriberId")?.trim();

    if (
      account.role === "CUSTOMER" &&
      subscriberId &&
      subscriberId !== account.subscriber!.id
    ) {
      throw new AuthError(403, "Access denied.");
    }

    const where: Prisma.BalanceLedgerWhereInput =
      account.role === "CUSTOMER"
        ? { subscriberId: account.subscriber!.id }
        : subscriberId
          ? { subscriberId }
          : {};

    const search = (
      request.nextUrl.searchParams.get("q") ?? ""
    ).trim().slice(0, 100);

    if (account.role === "OPERATOR" && search) {
      where.OR = [
        {
          subscriber: {
            simNumber: {
              contains: search,
              mode: "insensitive",
            },
          },
        },
        {
          subscriber: {
            account: {
              name: {
                contains: search,
                mode: "insensitive",
              },
            },
          },
        },
      ];
    }

    const type =
      request.nextUrl.searchParams.get("type") ?? "ALL";

    if (type === "RECHARGE" || type === "PACKAGE_PURCHASE") {
      where.type = type;
    } else if (type !== "ALL") {
      throw new AuthError(400, "Invalid ledger type.");
    }

    const rawPage = Number(
      request.nextUrl.searchParams.get("page") ?? "1"
    );

    const page =
      Number.isSafeInteger(rawPage) && rawPage > 0
        ? Math.min(rawPage, 10000)
        : 1;

    const pageSize = 20;

    const [entries, total] = await prisma.$transaction(
      [
        prisma.balanceLedger.findMany({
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
            subscription: {
              select: {
                packageName: true,
              },
            },
          },
        }),

        prisma.balanceLedger.count({ where }),
      ],
      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,
      }
    );

    return jsonResponse({
      success: true,

      entries: entries.map((entry) => ({
        ...entry,

        direction:
          entry.type === "RECHARGE" ? "CREDIT" : "DEBIT",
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