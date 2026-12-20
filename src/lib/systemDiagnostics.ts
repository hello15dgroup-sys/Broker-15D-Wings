export interface BrokerSystemDiagnostics {
  ok: boolean;
  checkedAt: string;
  services: {
    missionBridge: { ready: boolean; missing: string[] };
    premiumMailer: { identityReady: boolean; deliveryReady: boolean; missing: string[] };
    standardBooking: { configured: boolean; baseUrl: string };
    urgentBooking: { configured: boolean; baseUrl: string };
  };
}

export async function getBrokerSystemDiagnostics(): Promise<BrokerSystemDiagnostics> {
  const response = await fetch("/api/system/config", {
    method: "GET",
    headers: { Accept: "application/json" },
    cache: "no-store",
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok || result.ok !== true) {
    throw new Error(result.message || "Could not check the broker services.");
  }
  return result as BrokerSystemDiagnostics;
}
