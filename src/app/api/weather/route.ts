import { NextRequest, NextResponse } from "next/server";
import { requireUser } from "@/lib/api";
import {
  findCity,
  nearestCity,
  openWeatherIcon,
  weatherKind,
  type WeatherCityId,
} from "@/lib/weatherCities";

export const dynamic = "force-dynamic";

type OpenMeteoCurrent = {
  temperature_2m: number;
  weather_code: number;
  is_day: number;
};

type OpenMeteoDaily = {
  time: string[];
  temperature_2m_max: number[];
  temperature_2m_min: number[];
  weather_code: number[];
};

async function fetchWeather(lat: number, lon: number) {
  const url = new URL("https://api.open-meteo.com/v1/forecast");
  url.searchParams.set("latitude", String(lat));
  url.searchParams.set("longitude", String(lon));
  url.searchParams.set("current", "temperature_2m,weather_code,is_day");
  url.searchParams.set(
    "daily",
    "weather_code,temperature_2m_max,temperature_2m_min"
  );
  url.searchParams.set("forecast_days", "7");
  url.searchParams.set("timezone", "auto");
  const res = await fetch(url.toString(), { next: { revalidate: 600 } });
  if (!res.ok) throw new Error("weather_upstream");
  const data = (await res.json()) as {
    current?: OpenMeteoCurrent;
    daily?: OpenMeteoDaily;
  };
  if (!data.current) throw new Error("weather_empty");
  return data;
}

function clientIp(req: NextRequest) {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0]?.trim() || null;
  return (
    req.headers.get("x-real-ip") ||
    req.headers.get("cf-connecting-ip") ||
    null
  );
}

async function locateByIp(req: NextRequest) {
  const ip = clientIp(req);
  if (
    !ip ||
    ip === "127.0.0.1" ||
    ip.startsWith("10.") ||
    ip.startsWith("192.168.") ||
    ip === "::1"
  ) {
    return findCity("bishkek")!;
  }

  try {
    const url = `https://ipapi.co/${encodeURIComponent(ip)}/json/`;
    const res = await fetch(url, { next: { revalidate: 3600 } });
    if (!res.ok) return findCity("bishkek")!;
    const data = (await res.json()) as {
      error?: boolean;
      latitude?: number;
      longitude?: number;
      lat?: number;
      lon?: number;
    };
    if (data.error) return findCity("bishkek")!;
    const lat = data.latitude ?? data.lat;
    const lon = data.longitude ?? data.lon;
    if (lat == null || lon == null) return findCity("bishkek")!;
    return nearestCity(lat, lon);
  } catch {
    return findCity("bishkek")!;
  }
}

export async function GET(req: NextRequest) {
  const authResult = await requireUser(req);
  if ("error" in authResult) return authResult.error;
  try {
    const cityParam = req.nextUrl.searchParams.get("city") as WeatherCityId | null;
    const latParam = req.nextUrl.searchParams.get("lat");
    const lonParam = req.nextUrl.searchParams.get("lon");
    const lat = latParam != null ? Number(latParam) : NaN;
    const lon = lonParam != null ? Number(lonParam) : NaN;

    let city =
      cityParam && cityParam !== "auto" ? findCity(cityParam) : null;

    if (!city && Number.isFinite(lat) && Number.isFinite(lon)) {
      city = nearestCity(lat, lon);
    }

    if (!city) {
      city = await locateByIp(req);
    }

    const weatherLat =
      Number.isFinite(lat) && Number.isFinite(lon) ? lat : city.lat;
    const weatherLon =
      Number.isFinite(lat) && Number.isFinite(lon) ? lon : city.lon;

    const data = await fetchWeather(weatherLat, weatherLon);
    const current = data.current!;
    const temp = Math.round(current.temperature_2m);
    const code = current.weather_code;
    const isDay = current.is_day === 1;
    const kind = weatherKind(code);
    const icon = openWeatherIcon(code, isDay);

    const forecast =
      data.daily?.time?.map((date, i) => {
        const dayCode = data.daily!.weather_code[i] ?? code;
        return {
          date,
          tempMax: Math.round(data.daily!.temperature_2m_max[i] ?? temp),
          tempMin: Math.round(data.daily!.temperature_2m_min[i] ?? temp),
          code: dayCode,
          kind: weatherKind(dayCode),
          icon: openWeatherIcon(dayCode, true),
        };
      }) || [];

    return NextResponse.json({
      temp,
      code,
      kind,
      isDay,
      icon,
      cityId: city.id,
      names: city.names,
      lat: city.lat,
      lon: city.lon,
      forecast,
      fetchedAt: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ error: "weather_failed" }, { status: 502 });
  }
}
