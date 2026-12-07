import { api } from "./api.js";

let currentUser = null;

export function setSessionUser(user) {
  currentUser = user;
}

export function getUserInitials(username = "") {
  const parts = String(username).trim().split(/[\s_-]+/).filter(Boolean);
  if (parts.length > 1) return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
  return String(username).trim().slice(0, 2).toUpperCase() || "--";
}

export async function getSessionUser() {
  try {
    const response = await api.get("/api/auth/me");
    currentUser = response.user || null;
    return currentUser;
  } catch {
    currentUser = null;
    return null;
  }
}

export function getCachedUser() {
  return currentUser;
}

export async function logout() {
  try {
    await api.post("/api/auth/logout", {});
  } finally {
    currentUser = null;
    window.location.replace("/logout.html");
  }
}
