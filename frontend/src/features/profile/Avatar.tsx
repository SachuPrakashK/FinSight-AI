import { useState } from "react";
import { API } from "../auth/api";
import type { AuthUser } from "../auth/AuthProvider";

export function Avatar({
  user,
  preview,
}: {
  user: Pick<AuthUser, "name" | "avatarUrl">;
  preview?: string;
}) {
  const [broken, setBroken] = useState<string>();
  const initials = user.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => Array.from(part)[0])
    .join("")
    .toUpperCase();
  const source = preview ?? (user.avatarUrl ? API + "/api/v1" + user.avatarUrl : undefined);
  return (
    <span className="avatar" aria-hidden="true">
      {source && source !== broken ? (
        <img onError={() => setBroken(source)} src={source} alt="" />
      ) : (
        initials
      )}
    </span>
  );
}
