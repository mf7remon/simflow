import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { Prisma } from "@/generated/prisma/client";

import {
  AuthError,
  requireAccount,
  requireSameOrigin,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

import { readBillingBody } from "@/lib/billing";

export const runtime = "nodejs";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    requireSameOrigin(request);
    await requireAccount(request, "OPERATOR");

    const { id } = await params;
    const body = await readBillingBody(request);

    if (typeof body.isActive !== "boolean") {
      throw new AuthError(400, "Invalid package status.");
    }

    const plan = await prisma.packagePlan.update({
      where: { id },
      data: {
        isActive: body.isActive,
      },
    });

    return jsonResponse({
      success: true,
      message: plan.isActive
        ? "Package activated successfully."
        : "Package deactivated successfully.",
      package: plan,
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2025"
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Package not found.",
        },
        404
      );
    }

    return handleAuthError(error);
  }
}