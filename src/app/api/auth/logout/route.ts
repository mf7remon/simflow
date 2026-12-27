import { NextRequest } from "next/server";
import {
  requireSameOrigin,
  revokeSession,
  clearSessionCookie,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    requireSameOrigin(request);

    await revokeSession(request);

    const response = jsonResponse({
      success: true,
      message: "Logged out successfully.",
    });

    return clearSessionCookie(response);
  } catch (error) {
    return handleAuthError(error);
  }
}