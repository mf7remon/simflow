import { NextRequest } from "next/server";
import {
  requireAccount,
  jsonResponse,
  handleAuthError,
} from "@/lib/auth";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  try {
    const account = await requireAccount(request);

    return jsonResponse({
      success: true,
      account,
    });
  } catch (error) {
    return handleAuthError(error);
  }
}