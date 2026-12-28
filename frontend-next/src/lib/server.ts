const SERVER_COOKIE = "backend-server";

export function getServer(): "1" | "2" {
  if (typeof document === "undefined") return "1";
  const match = document.cookie.match(/(?:^|;\s*)backend-server=([^;]*)/);
  return match?.[1] === "2" ? "2" : "1";
}

export function setServer(value: "1" | "2") {
  document.cookie = `${SERVER_COOKIE}=${value}; path=/; max-age=31536000; SameSite=Lax`;
  window.location.reload();
}
