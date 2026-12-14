"use client";

import { useRouter } from "next/navigation";
import { logout } from "@/lib/api";

export function LogoutLink() {
  const router = useRouter();
  return (
    <button
      type="button"
      className="lnk"
      onClick={async () => {
        await logout().catch(() => {});
        router.replace("/login");
        router.refresh();
      }}
    >
      Log out
    </button>
  );
}
