import { Prisma } from "@/generated/prisma/client";
import { AuthError } from "./auth";
import type { BillingResult } from "./billing";

export type UsageKind = "VOICE" | "DATA" | "SMS";

const quotaFields = {
  VOICE: "remainingVoiceSeconds",
  DATA: "remainingDataMb",
  SMS: "remainingSms",
} as const;

const usageLimits: Record<UsageKind, number> = {
  VOICE: 86400,
  DATA: 50000,
  SMS: 1000,
};

export async function recordUsage(
  tx: Prisma.TransactionClient,
  subscriberId: string,
  type: UsageKind,
  quantity: number
): Promise<BillingResult> {
  if (
    !Number.isSafeInteger(quantity) ||
    quantity <= 0 ||
    quantity > usageLimits[type]
  ) {
    throw new AuthError(400, "Invalid usage quantity.");
  }

  const field = quotaFields[type];
  const now = new Date();

  // Use the package that expires first.
  const subscriptions = await tx.subscription.findMany({
    where: {
      subscriberId,
      startsAt: { lte: now },
      expiresAt: { gt: now },
      [field]: { gt: 0 },
    },

    orderBy: [
      { expiresAt: "asc" },
      { startsAt: "asc" },
      { id: "asc" },
    ],
  });

  const available = subscriptions.reduce(
    (total, item) => total + item[field],
    0
  );

  // Reject the entire event when the total quota is insufficient.
  if (available < quantity) {
    const rejected = await tx.usageRecord.create({
      data: {
        subscriberId,
        type,
        quantity,
        status: "REJECTED",
        reason: "INSUFFICIENT_QUOTA",
      },
    });

    return {
      statusCode: 409,
      body: {
        success: false,
        status: "REJECTED",
        usageId: rejected.id,
        message: "Insufficient active package quota.",
        type,
        requestedQuantity: quantity,
        availableQuantity: available,
        createdAt: rejected.createdAt.toISOString(),
      },
    };
  }

  const usage = await tx.usageRecord.create({
    data: {
      subscriberId,
      type,
      quantity,
      status: "COMPLETED",
    },
  });

  let remaining = quantity;

  const allocations: {
    subscriptionId: string;
    packageName: string;
    quantity: number;
  }[] = [];

  for (const subscription of subscriptions) {
    if (remaining === 0) {
      break;
    }

    const allocated = Math.min(
      subscription[field],
      remaining
    );

    if (allocated <= 0) {
      continue;
    }

    // Prevent concurrent usage from making quota negative.
    const updated = await tx.subscription.updateMany({
      where: {
        id: subscription.id,
        subscriberId,
        startsAt: { lte: now },
        expiresAt: { gt: now },
        [field]: {
          gte: allocated,
        },
      },

      data: {
        [field]: {
          decrement: allocated,
        },
      },
    });

    if (updated.count !== 1) {
      throw new AuthError(
        409,
        "Concurrent usage conflict. Please retry."
      );
    }

    allocations.push({
      subscriptionId: subscription.id,
      packageName: subscription.packageName,
      quantity: allocated,
    });

    remaining -= allocated;
  }

  if (remaining !== 0) {
    throw new AuthError(
      409,
      "Usage allocation could not be completed."
    );
  }

  await tx.usageAllocation.createMany({
    data: allocations.map((item) => ({
      usageRecordId: usage.id,
      subscriptionId: item.subscriptionId,
      quantity: item.quantity,
    })),
  });

  return {
    statusCode: 201,

    body: {
      success: true,
      status: "COMPLETED",
      message: "Usage recorded successfully.",
      usageId: usage.id,
      type,
      quantity,
      remainingQuantity: available - quantity,
      allocations,
      createdAt: usage.createdAt.toISOString(),
    },
  };
}