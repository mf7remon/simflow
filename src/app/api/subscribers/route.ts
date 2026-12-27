import { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  AuthError,
  requireAccount,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    await requireAccount(request, "OPERATOR");

    const params = request.nextUrl.searchParams;

    const search = (params.get("q") ?? "").trim().slice(0, 100);
    const status = params.get("status") ?? "ALL";
    const page = Number(params.get("page") ?? "1");

    if (!Number.isInteger(page) || page < 1 || page > 10000) {
      throw new AuthError(400, "Invalid page number.");
    }

    if (!["ALL", "ACTIVE", "SUSPENDED"].includes(status)) {
      throw new AuthError(400, "Invalid SIM status.");
    }

    const pageSize = 20;

    const where: Prisma.SubscriberWhereInput = {};

    if (status === "ACTIVE" || status === "SUSPENDED") {
      where.status = status;
    }

    if (search) {
      where.OR = [
        {
          simNumber: {
            contains: search,
            mode: "insensitive",
          },
        },
        {
          account: {
            name: {
              contains: search,
              mode: "insensitive",
            },
          },
        },
        {
          account: {
            email: {
              contains: search,
              mode: "insensitive",
            },
          },
        },
      ];
    }

    const [total, subscribers] = await Promise.all([
      prisma.subscriber.count({ where }),

      prisma.subscriber.findMany({
        where,
        skip: (page - 1) * pageSize,
        take: pageSize,
        orderBy: [
          { createdAt: "desc" },
          { id: "desc" },
        ],
        select: {
          id: true,
          simNumber: true,
          status: true,
          balancePaisa: true,
          createdAt: true,
          account: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
      }),
    ]);

    return jsonResponse({
      success: true,
      subscribers,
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