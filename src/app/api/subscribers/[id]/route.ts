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

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  context: {
    params: Promise<{ id: string }>;
  }
) {
  try {
    requireSameOrigin(request);

    await requireAccount(request, "OPERATOR");

    const { id } = await context.params;

    const body = await request.json().catch(() => null);
    const status = body?.status;

    if (status !== "ACTIVE" && status !== "SUSPENDED") {
      throw new AuthError(400, "Invalid SIM status.");
    }

    const subscriber = await prisma.subscriber.update({
      where: { id },

      data: { status },

      select: {
        id: true,
        simNumber: true,
        status: true,
        balancePaisa: true,
        account: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    });

    return jsonResponse({
      success: true,
      message:
        status === "ACTIVE"
          ? "SIM activated successfully."
          : "SIM suspended successfully.",
      subscriber,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Subscriber not found.",
        },
        404
      );
    }

    return handleAuthError(error);
  }
}