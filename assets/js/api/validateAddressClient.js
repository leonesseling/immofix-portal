export async function validateAddress(address) {
  const res = await fetch("/api/validateAddress", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ address }),
  });

  if (!res.ok) {
    const txt = await res.text();
    throw new Error(txt || "Adressprüfung fehlgeschlagen");
  }

  return await res.json(); // { valid, formattedAddress, location:{lat,lng} }
}
