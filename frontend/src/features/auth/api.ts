export const API = import.meta.env.VITE_API_ORIGIN ?? "";

export function readCsrfToken() {
  return document.cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith("finsight_csrf="))
    ?.slice("finsight_csrf=".length);
}

export async function request<T>(
  path: string,
  body?: unknown,
  method?: "POST" | "PATCH" | "DELETE",
  key?: string,
): Promise<T> {
  let csrf = readCsrfToken();
  if (
    !csrf &&
    body !== undefined &&
    !path.startsWith("/auth/login") &&
    !path.startsWith("/auth/register")
  ) {
    const response = await fetch(`${API}/api/v1/auth/csrf`, { credentials: "include" });
    if (response.ok) csrf = (await response.json()).data?.token as string | undefined;
  }

  const response = await fetch(`${API}/api/v1${path}`, {
    method: body === undefined ? "GET" : (method ?? "POST"),
    credentials: "include",
    headers: {
      ...(key ? { "Idempotency-Key": key } : {}),
      ...(body === undefined ? {} : { "content-type": "application/json" }),
      ...(csrf ? { "x-csrf-token": decodeURIComponent(csrf) } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error?.code ?? "error");
  return result.data as T;
}
