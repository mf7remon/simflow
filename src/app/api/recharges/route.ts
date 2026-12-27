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

import { prisma } from "@/lib/prisma";

export const runtime = "nodejs";

const MIN_RECHARGE = 1000;
const MAX_RECHARGE = 100000;
const MAX_BALANCE = 1000000;

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);

    const account = await requireAccount(request, "CUSTOMER");

    if (!account.subscriber) {
      throw new AuthError(409, "Subscriber not found.");
    }

    const body = await readBillingBody(request);
    const amountPaisa = body.amountPaisa;

    if (
      typeof amountPaisa !== "number" ||
      !Number.isSafeInteger(amountPaisa) ||
      amountPaisa < MIN_RECHARGE ||
      amountPaisa > MAX_RECHARGE
    ) {
      throw new AuthError(
        400,
        "Recharge amount must be between BDT 10 and BDT 1000."
      );
    }

    const key = getIdempotencyKey(request);

    const result = await withBillingRequest(
      account.subscriber.id,
      key,
      {
        operation: "RECHARGE",
        amountPaisa,
      },
      async (tx, subscriber) => {
        const updated = await tx.subscriber.updateMany({
          where: {
            id: subscriber.id,
            status: "ACTIVE",
            balancePaisa: {
              lte: MAX_BALANCE - amountPaisa,
            },
          },
          data: {
            balancePaisa: {
              increment: amountPaisa,
            },
          },
        });

        if (updated.count !== 1) {
          throw new AuthError(
            409,
            "Balance limit exceeded or SIM unavailable."
          );
        }

        const wallet = await tx.subscriber.findUniqueOrThrow({
          where: { id: subscriber.id },
        });

        const recharge = await tx.recharge.create({
          data: {
            subscriberId: subscriber.id,
            amountPaisa,
          },
        });

        await tx.balanceLedger.create({
          data: {
            subscriberId: subscriber.id,
            type: "RECHARGE",
            amountPaisa,
            balanceBeforePaisa:
              wallet.balancePaisa - amountPaisa,
            balanceAfterPaisa: wallet.balancePaisa,
            rechargeId: recharge.id,
          },
        });

        return {
          statusCode: 201,
          body: {
            success: true,
            message: "Demo recharge successful.",
            rechargeId: recharge.id,
            amountPaisa,
            balancePaisa: wallet.balancePaisa,
            createdAt: recharge.createdAt.toISOString(),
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

    const where =
      account.role === "OPERATOR"
        ? {}
        : { subscriberId: account.subscriber!.id };

    const rawPage = Number(
      request.nextUrl.searchParams.get("page") ?? "1"
    );

    const page =
      Number.isSafeInteger(rawPage) && rawPage > 0
        ? Math.min(rawPage, 10000)
        : 1;

    const pageSize = 20;

    const [recharges, total] = await prisma.$transaction([
      prisma.recharge.findMany({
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
              simNumber: true,
              account: {
                select: { name: true },
              },
            },
          },
        },
      }),
      prisma.recharge.count({ where }),
    ]);

    return jsonResponse({
      success: true,
      recharges,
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