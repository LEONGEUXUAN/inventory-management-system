import { api } from "./api.js";

let currentUser = null;

export async function getSessionUser() {
  try {
    const res = await api.get("/api/auth/me");
    currentUser = res.user;
    return currentUser;
  } catch {
    return null;
  }
}

export function getCachedUser() {
  return currentUser;
}

export async function logout() {
  await api.post("/api/auth/logout", {});
  window.location.href = "/login.html";
}
