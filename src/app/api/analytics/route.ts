import { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";

import {
  requireAccount,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

type SubscriberGroup = {
  status: "ACTIVE" | "SUSPENDED";
  total: bigint;
  balancePaisa: bigint;
};

type PlanGroup = {
  isActive: boolean;
  total: bigint;
};

type UsageGroup = {
  type: "VOICE" | "DATA" | "SMS";
  status: "COMPLETED" | "REJECTED";
  total: bigint;
  quantity: bigint;
};

type DailyBilling = {
  day: string;
  rechargePaisa: bigint;
  purchasePaisa: bigint;
};

type DailyUsage = {
  day: string;
  completed: bigint;
  rejected: bigint;
};

export async function GET(request: NextRequest) {
  try {
    await requireAccount(request, "OPERATOR");

    const now = new Date();

    const dayMs = 24 * 60 * 60 * 1000;
    const offsetMs = 6 * 60 * 60 * 1000;

    // Reporting days use Bangladesh local time.
    const today = new Date(
      now.getTime() + offsetMs
    ).toISOString().slice(0, 10);

    const todayStart = new Date(
      `${today}T00:00:00+06:00`
    );

    const start = new Date(
      todayStart.getTime() - 6 * dayMs
    );

    const end = new Date(
      todayStart.getTime() + dayMs
    );

    const [
      subscribers,
      plans,
      activeSubscriptions,
      recharges,
      purchases,
      usage,
      dailyBilling,
      dailyUsage,
      recentSubscribers,
      recentUsage,
    ] = await prisma.$transaction(
      [

        // Subscriber statistics
        prisma.$queryRaw<SubscriberGroup[]>`
          SELECT
            "status"::text AS status,

            COUNT(*)::bigint AS total,

            COALESCE(
              SUM("balancePaisa"),
              0
            )::bigint AS "balancePaisa"

          FROM "Subscriber"

          GROUP BY "status"
        `,

        // Package catalog statistics
        prisma.$queryRaw<PlanGroup[]>`
          SELECT
            "isActive",

            COUNT(*)::bigint AS total

          FROM "PackagePlan"

          GROUP BY "isActive"
        `,

        // Active subscriptions
        prisma.subscription.count({
          where: {
            startsAt: {
              lte: now,
            },

            expiresAt: {
              gt: now,
            },
          },
        }),

        // Total recharge amount
        prisma.recharge.aggregate({
          _count: {
            _all: true,
          },

          _sum: {
            amountPaisa: true,
          },
        }),

        // Total package sales
        prisma.subscription.aggregate({
          _count: {
            _all: true,
          },

          _sum: {
            pricePaisa: true,
          },
        }),

        // Usage statistics
        prisma.$queryRaw<UsageGroup[]>`
          SELECT
            "type"::text AS type,

            "status"::text AS status,

            COUNT(*)::bigint AS total,

            COALESCE(
              SUM("quantity"),
              0
            )::bigint AS quantity

          FROM "UsageRecord"

          GROUP BY "type", "status"
        `,

        // Daily recharge and package sales
        prisma.$queryRaw<DailyBilling[]>`
          SELECT
            TO_CHAR(
              "createdAt" + INTERVAL '6 hours',
              'YYYY-MM-DD'
            ) AS day,

            COALESCE(
              SUM("amountPaisa")
              FILTER (
                WHERE "type" = 'RECHARGE'
              ),
              0
            )::bigint AS "rechargePaisa",

            COALESCE(
              SUM("amountPaisa")
              FILTER (
                WHERE "type" = 'PACKAGE_PURCHASE'
              ),
              0
            )::bigint AS "purchasePaisa"

          FROM "BalanceLedger"

          WHERE
            "createdAt" >= ${start}
            AND "createdAt" < ${end}

          GROUP BY 1
          ORDER BY 1
        `,

        // Daily usage activity
        prisma.$queryRaw<DailyUsage[]>`
          SELECT
            TO_CHAR(
              "createdAt" + INTERVAL '6 hours',
              'YYYY-MM-DD'
            ) AS day,

            COUNT(*)
            FILTER (
              WHERE "status" = 'COMPLETED'
            ) AS completed,

            COUNT(*)
            FILTER (
              WHERE "status" = 'REJECTED'
            ) AS rejected

          FROM "UsageRecord"

          WHERE
            "createdAt" >= ${start}
            AND "createdAt" < ${end}

          GROUP BY 1
          ORDER BY 1
        `,

        // Recently registered subscribers
        prisma.subscriber.findMany({
          take: 5,

          orderBy: [
            {
              createdAt: "desc",
            },
            {
              id: "desc",
            },
          ],

          select: {
            id: true,
            simNumber: true,
            balancePaisa: true,
            status: true,
            createdAt: true,

            account: {
              select: {
                name: true,
                email: true,
              },
            },
          },
        }),

        // Recent telecom usage
        prisma.usageRecord.findMany({
          take: 5,

          orderBy: [
            {
              createdAt: "desc",
            },
            {
              id: "desc",
            },
          ],

          select: {
            id: true,
            type: true,
            quantity: true,
            status: true,
            createdAt: true,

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
          },
        }),

      ],

      {
        isolationLevel:
          Prisma.TransactionIsolationLevel.RepeatableRead,
      }
    );

    // Subscriber calculations
    const activeSubscribers = Number(
      subscribers.find(
        (item) => item.status === "ACTIVE"
      )?.total ?? 0
    );

    const suspendedSubscribers = Number(
      subscribers.find(
        (item) => item.status === "SUSPENDED"
      )?.total ?? 0
    );

    const totalWalletBalancePaisa =
      subscribers.reduce(
        (total, item) =>
          total + Number(item.balancePaisa),
        0
      );

    // Package calculations
    const totalPlans = plans.reduce(
      (total, item) =>
        total + Number(item.total),
      0
    );

    const activePlans = Number(
      plans.find(
        (item) => item.isActive
      )?.total ?? 0
    );

    // Usage calculations
    const completedUsage = usage
      .filter(
        (item) => item.status === "COMPLETED"
      )
      .reduce(
        (total, item) =>
          total + Number(item.total),
        0
      );

    const rejectedUsage = usage
      .filter(
        (item) => item.status === "REJECTED"
      )
      .reduce(
        (total, item) =>
          total + Number(item.total),
        0
      );

    const totalUsage =
      completedUsage + rejectedUsage;

    // Total successfully consumed voice seconds
    const voiceSeconds = Number(
      usage.find(
        (item) =>
          item.type === "VOICE" &&
          item.status === "COMPLETED"
      )?.quantity ?? 0
    );

    // Total successfully consumed data
    const dataMb = Number(
      usage.find(
        (item) =>
          item.type === "DATA" &&
          item.status === "COMPLETED"
      )?.quantity ?? 0
    );

    // Total successfully consumed SMS
    const smsCount = Number(
      usage.find(
        (item) =>
          item.type === "SMS" &&
          item.status === "COMPLETED"
      )?.quantity ?? 0
    );

    // Continuous seven-day reporting series
    const dailyActivity = Array.from(
      { length: 7 },
      (_, index) => {
        const date = new Date(
          start.getTime() +
          index * dayMs +
          offsetMs
        ).toISOString().slice(0, 10);

        const financial = dailyBilling.find(
          (item) => item.day === date
        );

        const network = dailyUsage.find(
          (item) => item.day === date
        );

        return {
          date,

          rechargePaisa: Number(
            financial?.rechargePaisa ?? 0
          ),

          purchasePaisa: Number(
            financial?.purchasePaisa ?? 0
          ),

          completed: Number(
            network?.completed ?? 0
          ),

          rejected: Number(
            network?.rejected ?? 0
          ),
        };
      }
    );

    return jsonResponse({
      success: true,

      generatedAt: now.toISOString(),

      metrics: {
        totalSubscribers:
          activeSubscribers +
          suspendedSubscribers,

        activeSubscribers,
        suspendedSubscribers,
        totalWalletBalancePaisa,

        totalPlans,
        activePlans,
        activeSubscriptions,

        totalRecharges:
          recharges._count._all,

        totalRechargePaisa:
          recharges._sum.amountPaisa ?? 0,

        totalPurchases:
          purchases._count._all,

        packageSalesPaisa:
          purchases._sum.pricePaisa ?? 0,

        totalUsage,
        completedUsage,
        rejectedUsage,

        completionRate:
          totalUsage > 0
            ? Number(
                (
                  completedUsage /
                  totalUsage *
                  100
                ).toFixed(1)
              )
            : 0,
      },

      usageTotals: {
        voiceSeconds,
        dataMb,
        smsCount,
      },

      dailyActivity,
      recentSubscribers,
      recentUsage,
    });
  } catch (error) {
    return handleAuthError(error);
  }
}