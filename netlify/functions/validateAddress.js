// netlify/functions/validateAddress.js
export const handler = async (event) => {
  try {
    if (event.httpMethod !== "POST") {
      return { statusCode: 405, body: "Method Not Allowed" };
    }

    const body = event.body ? JSON.parse(event.body) : {};
    const address = body?.address;

    if (!address || typeof address !== "string" || address.trim().length < 5) {
      return { statusCode: 400, body: "Invalid address" };
    }

    const apiKey = process.env.GOOGLE_MAPS_API_KEY || "";
    if (!apiKey) {
      console.error("GOOGLE_MAPS_API_KEY not set");
      return { statusCode: 500, body: "Server config error" };
    }

    const url =
      "https://maps.googleapis.com/maps/api/geocode/json" +
      `?address=${encodeURIComponent(address)}` +
      `&key=${encodeURIComponent(apiKey)}`;

    const res = await fetch(url);
    if (!res.ok) {
      console.error("Geocoding HTTP error:", res.status);
      return { statusCode: 502, body: "Upstream error" };
    }

    const data = await res.json();

    if (data.status !== "OK" || !Array.isArray(data.results) || data.results.length === 0) {
      return {
        statusCode: 200,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ valid: false }),
      };
    }

    const best = data.results[0];
    const loc = best?.geometry?.location || {};
    const placeId = best?.place_id || null;

    // postal_code + locality extrahieren
    const comps = Array.isArray(best.address_components) ? best.address_components : [];
    const getComp = (type) => {
      const found = comps.find((c) => Array.isArray(c.types) && c.types.includes(type));
      return found?.long_name || null;
    };

    const postalCode = getComp("postal_code");
    const locality =
      getComp("locality") ||
      getComp("postal_town") ||
      getComp("administrative_area_level_2");

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        valid: true,
        formattedAddress: best.formatted_address,
        placeId,
        components: {
          postalCode,
          locality
        },
        location: {
          lat: loc.lat ?? null,
          lng: loc.lng ?? null
        }
      })
    };
  } catch (err) {
    console.error("validateAddress exception:", err);
    return { statusCode: 500, body: "Server error" };
  }
};
