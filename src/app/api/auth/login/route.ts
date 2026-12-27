import { NextRequest } from "next/server";
import { prisma } from "@/lib/prisma";
import { verifyPassword } from "@/lib/password";
import {
  AuthError,
  accountSelect,
  createSession,
  setSessionCookie,
  requireSameOrigin,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

const DUMMY_HASH = "0".repeat(32) + ":" + "0".repeat(128);

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);

    const body = await request.json().catch(() => null);

    if (!body || typeof body !== "object" || Array.isArray(body)) {
      throw new AuthError(400, "Invalid request.");
    }

    const email =
      typeof body.email === "string"
        ? body.email.trim().toLowerCase()
        : "";

    const password =
      typeof body.password === "string" ? body.password : "";

    if (
      !email ||
      email.length > 254 ||
      password.length < 12 ||
      password.length > 64
    ) {
      throw new AuthError(401, "Invalid email or password.");
    }

    const account = await prisma.account.findUnique({
      where: { email },

      select: {
        ...accountSelect,
        passwordHash: true,
      },
    });

    const valid = await verifyPassword(
      password,
      account?.passwordHash ?? DUMMY_HASH
    );

    if (!account || !valid) {
      throw new AuthError(401, "Invalid email or password.");
    }

    const session = await createSession(account.id);

    const response = jsonResponse({
      success: true,
      message: "Login successful.",
      account: {
        id: account.id,
        name: account.name,
        email: account.email,
        role: account.role,
        subscriber: account.subscriber,
      },
    });

    return setSessionCookie(response, session.token);
  } catch (error) {
    return handleAuthError(error);
  }
}