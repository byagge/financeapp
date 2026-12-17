import { NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import { getExchangeRates, getRateToKgs } from "@/lib/exchange";
import { isValidCurrency } from "@/lib/currency";

export async function GET(req: Request) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;
  const { searchParams } = new URL(req.url);
  const currency = searchParams.get("currency")?.toUpperCase();
  const force = searchParams.get("refresh") === "1";

  try {
    if (currency) {
      if (!isValidCurrency(currency)) {
        return NextResponse.json({ error: "Unknown currency" }, { status: 400 });
      }
      const rate = await getRateToKgs(currency);
      const all = await getExchangeRates(force);
      return NextResponse.json({
        currency,
        rate,
        date: all.date,
        source: all.source,
      });
    }

    const data = await getExchangeRates(force);
    return NextResponse.json(data);
  } catch {
    return NextResponse.json({ error: "FX unavailable" }, { status: 502 });
  }
}
