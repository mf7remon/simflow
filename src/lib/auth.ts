import { randomBytes, createHash } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "./prisma";

const SESSION_COOKIE = "simflow_session";
const SESSION_SECONDS = 24 * 60 * 60;

export class AuthError extends Error {
  constructor(
    public statusCode: number,
    message: string
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export const accountSelect = {
  id: true,
  name: true,
  email: true,
  role: true,
  subscriber: {
    select: {
      id: true,
      simNumber: true,
      status: true,
      balancePaisa: true,
    },
  },
} as const;

function hashToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

export function newSession() {
  const token = randomBytes(32).toString("base64url");

  return {
    token,
    tokenHash: hashToken(token),
    expiresAt: new Date(
      Date.now() + SESSION_SECONDS * 1000
    ),
  };
}

export async function createSession(accountId: string) {
  const session = newSession();

  await prisma.authSession.create({
    data: {
      accountId,
      tokenHash: session.tokenHash,
      expiresAt: session.expiresAt,
    },
  });

  return session;
}

export function setSessionCookie(
  response: NextResponse,
  token: string
) {
  response.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_SECONDS,
  });

  return response;
}

export function clearSessionCookie(
  response: NextResponse
) {
  response.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });

  return response;
}

function getToken(request: NextRequest) {
  const token = request.cookies.get(
    SESSION_COOKIE
  )?.value;

  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) {
    return null;
  }

  return token;
}

export async function getAccount(
  request: NextRequest
) {
  const token = getToken(request);

  if (!token) return null;

  const session = await prisma.authSession.findUnique({
    where: {
      tokenHash: hashToken(token),
    },
    select: {
      expiresAt: true,
      account: {
        select: accountSelect,
      },
    },
  });

  if (
    !session ||
    session.expiresAt.getTime() <= Date.now()
  ) {
    return null;
  }

  return session.account;
}

export async function requireAccount(
  request: NextRequest,
  role?: "CUSTOMER" | "OPERATOR"
) {
  const account = await getAccount(request);

  if (!account) {
    throw new AuthError(401, "Authentication required.");
  }

  if (role && account.role !== role) {
    throw new AuthError(403, "Access denied.");
  }

  return account;
}

export async function revokeSession(
  request: NextRequest
) {
  const token = getToken(request);

  if (token) {
    await prisma.authSession.deleteMany({
      where: {
        tokenHash: hashToken(token),
      },
    });
  }
}

export function requireSameOrigin(
  request: NextRequest
) {
  const origin = request.headers.get("origin");

  if (!origin || origin !== new URL(request.url).origin) {
    throw new AuthError(403, "Invalid request origin.");
  }
}

export function jsonResponse(
  data: unknown,
  status = 200
) {
  return NextResponse.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}

export function handleAuthError(error: unknown) {
  if (error instanceof AuthError) {
    return jsonResponse(
      {
        success: false,
        message: error.message,
      },
      error.statusCode
    );
  }

  console.error("Authentication error:", error instanceof Error
    ? error.name
    : "Unknown error"
  );

  return jsonResponse(
    {
      success: false,
      message: "Internal server error.",
    },
    500
  );
}