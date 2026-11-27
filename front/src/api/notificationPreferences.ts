import axios from "axios";
const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:8000";

const api = axios.create({
  baseURL: `${API_URL}/api/owner/notifications`,
  withCredentials: true,
});

// ─── Types ────────────────────────────────────────────────────────────────────

export type CanalNotification = "SMS" | "EMAIL" | "WHATSAPP";

export interface CanauxNotificationData {
  canaux: CanalNotification[];
  canauxDisponibles: CanalNotification[];
  canauxMultiplesDisponibles: boolean;
}

export interface UpdateCanauxPayload {
  canaux: CanalNotification[];
}

export interface UpdateCanauxResult {
  canaux: CanalNotification[];
}

// ─── API Calls ────────────────────────────────────────────────────────────────

export const getCanauxNotificationApi = (): Promise<CanauxNotificationData> =>
  api.get<{ data: CanauxNotificationData }>("/canaux").then((r) => r.data.data);

export const updateCanauxNotificationApi = (
  payload: UpdateCanauxPayload
): Promise<UpdateCanauxResult> =>
  api.put<{ data: UpdateCanauxResult }>("/canaux", payload).then((r) => r.data.data);
