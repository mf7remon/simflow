import { randomBytes } from "node:crypto";
import { NextRequest } from "next/server";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { hashPassword } from "@/lib/password";
import {
  AuthError,
  accountSelect,
  newSession,
  setSessionCookie,
  requireSameOrigin,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new AuthError(400, "Invalid request.");
    }

    const name =
      typeof body.name === "string" ? body.name.trim() : "";

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string" ? body.password : "";

    if (name.length < 2 || name.length > 80) {
      throw new AuthError(
        400,
        "Name must contain 2 to 80 characters."
      );
    }

    if (
      email.length > 254 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      throw new AuthError(400, "Enter a valid email address.");
    }

    if (password.length < 12 || password.length > 64) {
      throw new AuthError(
        400,
        "Password must contain 12 to 64 characters."
      );
    }

    const existing = await prisma.account.findUnique({
      where: { email },
      select: { id: true },
    });

    if (existing) {
      throw new AuthError(409, "Account already exists.");
    }

    const passwordHash = await hashPassword(password);

    const simNumber =
      "SIM-" + randomBytes(6).toString("hex").toUpperCase();

    const session = newSession();

    const account = await prisma.account.create({
      data: {
        name,
        email,
        passwordHash,
        role: "CUSTOMER",

        subscriber: {
          create: {
            simNumber,
            status: "ACTIVE",
            balancePaisa: 0,
          },
        },

        sessions: {
          create: {
            tokenHash: session.tokenHash,
            expiresAt: session.expiresAt,
          },
        },
      },

      select: accountSelect,
    });

    const response = jsonResponse(
      {
        success: true,
        message: "Account and virtual SIM created successfully.",
        account,
      },
      201
    );

    return setSessionCookie(response, session.token);
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return jsonResponse(
        {
          success: false,
          message: "Account or identifier already exists.",
        },
        409
      );
    }

    return handleAuthError(error);
  }
}