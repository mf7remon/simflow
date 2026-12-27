import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";

import {
  AuthError,
  requireAccount,
  requireSameOrigin,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

import { readBillingBody } from "@/lib/billing";
import { Prisma } from "@/generated/prisma/client";

export const runtime = "nodejs";

const PACKAGE_TYPES = ["VOICE", "DATA", "SMS", "COMBO"] as const;

type PackageType = (typeof PACKAGE_TYPES)[number];

function readInteger(
  value: unknown,
  field: string,
  min: number,
  max: number
): number {
  if (
    typeof value !== "number" ||
    !Number.isSafeInteger(value) ||
    value < min ||
    value > max
  ) {
    throw new AuthError(
      400,
      `${field} must be between ${min} and ${max}.`
    );
  }

  return value;
}

// View available packages
export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);

    const q = (
      request.nextUrl.searchParams.get("q") ?? ""
    ).trim().slice(0, 100);

    const type =
      request.nextUrl.searchParams.get("type") ?? "ALL";

    const where: Prisma.PackagePlanWhereInput = {};

    if (account.role === "CUSTOMER") {
      where.isActive = true;
    }

    if (type !== "ALL") {
      if (!PACKAGE_TYPES.includes(type as PackageType)) {
        throw new AuthError(400, "Invalid package type.");
      }

      where.type = type as PackageType;
    }

    if (q) {
      where.OR = [
        {
          name: {
            contains: q,
            mode: "insensitive",
          },
        },
        {
          code: {
            contains: q,
            mode: "insensitive",
          },
        },
        {
          description: {
            contains: q,
            mode: "insensitive",
          },
        },
      ];
    }

    const rawPage = Number(
      request.nextUrl.searchParams.get("page") ?? "1"
    );

    const page =
      Number.isSafeInteger(rawPage) && rawPage > 0
        ? Math.min(rawPage, 10000)
        : 1;

    const pageSize = 20;

    const [packages, total] = await prisma.$transaction([
      prisma.packagePlan.findMany({
        where,
        orderBy: [
          { pricePaisa: "asc" },
          { id: "asc" },
        ],
        skip: (page - 1) * pageSize,
        take: pageSize,
      }),
      prisma.packagePlan.count({ where }),
    ]);

    return jsonResponse({
      success: true,
      packages,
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

// Create a new package — Operator only
export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);
    await requireAccount(request, "OPERATOR");

    const body = await readBillingBody(request);

    const code =
      typeof body.code === "string"
        ? body.code.trim().toUpperCase()
        : "";

    const name =
      typeof body.name === "string"
        ? body.name.trim()
        : "";

    const description =
      typeof body.description === "string"
        ? body.description.trim()
        : "";

    const type = body.type as PackageType;

    if (!/^[A-Z0-9_-]{3,40}$/.test(code)) {
      throw new AuthError(400, "Invalid package code.");
    }

    if (name.length < 3 || name.length > 100) {
      throw new AuthError(
        400,
        "Package name must contain 3 to 100 characters."
      );
    }

    if (description.length > 500) {
      throw new AuthError(400, "Description is too long.");
    }

    if (!PACKAGE_TYPES.includes(type)) {
      throw new AuthError(400, "Invalid package type.");
    }

    const pricePaisa = readInteger(
      body.pricePaisa,
      "Price",
      100,
      100000
    );

    const validityDays = readInteger(
      body.validityDays,
      "Validity",
      1,
      365
    );

    const voiceSeconds = readInteger(
      body.voiceSeconds ?? 0,
      "Voice seconds",
      0,
      3600000
    );

    const dataMb = readInteger(
      body.dataMb ?? 0,
      "Data MB",
      0,
      1000000
    );

    const smsCount = readInteger(
      body.smsCount ?? 0,
      "SMS count",
      0,
      100000
    );

    const quotaCount = [
      voiceSeconds,
      dataMb,
      smsCount,
    ].filter((value) => value > 0).length;

    if (
      (type === "VOICE" &&
        (voiceSeconds === 0 || quotaCount !== 1)) ||
      (type === "DATA" &&
        (dataMb === 0 || quotaCount !== 1)) ||
      (type === "SMS" &&
        (smsCount === 0 || quotaCount !== 1)) ||
      (type === "COMBO" && quotaCount < 2)
    ) {
      throw new AuthError(
        400,
        "Package quotas do not match the package type."
      );
    }

    const plan = await prisma.packagePlan.create({
      data: {
        code,
        name,
        description,
        type,
        pricePaisa,
        validityDays,
        voiceSeconds,
        dataMb,
        smsCount,
        isActive: true,
      },
    });

    return jsonResponse(
      {
        success: true,
        message: "Package created successfully.",
        package: plan,
      },
      201
    );
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Package code already exists.",
        },
        409
      );
    }

    return handleAuthError(error);
  }
}