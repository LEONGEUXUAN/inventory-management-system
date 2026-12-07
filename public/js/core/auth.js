import { api } from "./api.js";

let currentUser = null;

export function setSessionUser(user) {
  currentUser = user;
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
  } catch {
    // The client must still leave the protected page when the server is unavailable.
  } finally {
    currentUser = null;
    window.location.replace("/logout.html");
  }
}
