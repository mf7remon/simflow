import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";


import { NextRequest } from "next/server";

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

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);

    const account = await requireAccount(request, "CUSTOMER");

    if (!account.subscriber) {
      throw new AuthError(409, "Subscriber not found.");
    }

    const body = await readBillingBody(request);

    const packagePlanId =
      typeof body.packagePlanId === "string"
        ? body.packagePlanId.trim()
        : "";

    if (!packagePlanId || packagePlanId.length > 128) {
      throw new AuthError(400, "Invalid package ID.");
    }

    const key = getIdempotencyKey(request);

    const result = await withBillingRequest(
      account.subscriber.id,
      key,
      {
        operation: "PACKAGE_PURCHASE",
        packagePlanId,
      },
      async (tx, subscriber) => {
        const plan = await tx.packagePlan.findUnique({
          where: { id: packagePlanId },
        });

        if (!plan) {
          throw new AuthError(404, "Package not found.");
        }

        if (!plan.isActive) {
          throw new AuthError(409, "Package is unavailable.");
        }

        if (plan.pricePaisa <= 0 || plan.validityDays <= 0) {
          throw new AuthError(409, "Invalid package configuration.");
        }

        const debit = await tx.subscriber.updateMany({
          where: {
            id: subscriber.id,
            status: "ACTIVE",
            balancePaisa: {
              gte: plan.pricePaisa,
            },
          },
          data: {
            balancePaisa: {
              decrement: plan.pricePaisa,
            },
          },
        });

        if (debit.count !== 1) {
          throw new AuthError(
            409,
            "Insufficient balance or SIM unavailable."
          );
        }

        const wallet = await tx.subscriber.findUniqueOrThrow({
          where: { id: subscriber.id },
        });

        const startsAt = new Date();

        const expiresAt = new Date(
          startsAt.getTime() +
            plan.validityDays * 24 * 60 * 60 * 1000
        );

        const subscription = await tx.subscription.create({
          data: {
            subscriberId: subscriber.id,
            packagePlanId: plan.id,
            packageName: plan.name,
            pricePaisa: plan.pricePaisa,

            allocatedVoiceSeconds: plan.voiceSeconds,
            allocatedDataMb: plan.dataMb,
            allocatedSms: plan.smsCount,

            remainingVoiceSeconds: plan.voiceSeconds,
            remainingDataMb: plan.dataMb,
            remainingSms: plan.smsCount,

            startsAt,
            expiresAt,
          },
        });

        await tx.balanceLedger.create({
          data: {
            subscriberId: subscriber.id,
            type: "PACKAGE_PURCHASE",
            amountPaisa: plan.pricePaisa,

            balanceBeforePaisa:
              wallet.balancePaisa + plan.pricePaisa,

            balanceAfterPaisa: wallet.balancePaisa,

            subscriptionId: subscription.id,
          },
        });

        return {
          statusCode: 201,
          body: {
            success: true,
            message: "Package purchased successfully.",
            subscriptionId: subscription.id,
            packageName: plan.name,
            pricePaisa: plan.pricePaisa,
            balancePaisa: wallet.balancePaisa,
            voiceSeconds: plan.voiceSeconds,
            dataMb: plan.dataMb,
            smsCount: plan.smsCount,
            startsAt: startsAt.toISOString(),
            expiresAt: expiresAt.toISOString(),
          },
        };
      }
    );

    return jsonResponse(result.body, result.statusCode);
  } catch (error) {
    return handleAuthError(error);
  }
}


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

    const baseWhere: Prisma.SubscriptionWhereInput =
      account.role === "CUSTOMER"
        ? { subscriberId: account.subscriber!.id }
        : subscriberId
          ? { subscriberId }
          : {};

    const now = new Date();

    const status =
      request.nextUrl.searchParams.get("status") ?? "ALL";

    const activeWhere: Prisma.SubscriptionWhereInput = {
      ...baseWhere,
      startsAt: { lte: now },
      expiresAt: { gt: now },
    };

    const where: Prisma.SubscriptionWhereInput = {
      ...baseWhere,
    };

    if (status === "ACTIVE") {
      Object.assign(where, activeWhere);
    } else if (status === "EXPIRED") {
      where.expiresAt = { lte: now };
    } else if (status !== "ALL") {
      throw new AuthError(400, "Invalid subscription status.");
    }

    const rawPage = Number(
      request.nextUrl.searchParams.get("page") ?? "1"
    );

    const page =
      Number.isSafeInteger(rawPage) && rawPage > 0
        ? Math.min(rawPage, 10000)
        : 1;

    const pageSize = 20;

    const [subscriptions, total, summary] =
      await prisma.$transaction(
        [
          prisma.subscription.findMany({
            where,
            orderBy: [
              { startsAt: "desc" },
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
                    select: { name: true },
                  },
                },
              },
            },
          }),

          prisma.subscription.count({ where }),

          prisma.subscription.aggregate({
            where: activeWhere,
            _count: {
              _all: true,
            },
            _sum: {
              remainingVoiceSeconds: true,
              remainingDataMb: true,
              remainingSms: true,
            },
          }),
        ],
        {
          isolationLevel:
            Prisma.TransactionIsolationLevel.RepeatableRead,
        }
      );

    return jsonResponse({
      success: true,

      summary: {
        activePackages: summary._count._all,

        remainingVoiceSeconds:
          summary._sum.remainingVoiceSeconds ?? 0,

        remainingDataMb:
          summary._sum.remainingDataMb ?? 0,

        remainingSms:
          summary._sum.remainingSms ?? 0,
      },

      subscriptions: subscriptions.map((item) => ({
        ...item,

        status:
          item.expiresAt <= now
            ? "EXPIRED"
            : item.startsAt > now
              ? "SCHEDULED"
              : "ACTIVE",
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