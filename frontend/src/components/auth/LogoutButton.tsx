import { logOut } from "@/app/(auth)/actions";
import { Icon } from "@/components/ui/Icon";

/**
 * Log out: a plain form posting to the logOut Server Action, so it works without JavaScript
 * and gets Next's origin check. It ends the session on the backend and removes the cookie.
 */
export function LogoutButton({ className = "", withIcon = false }: { className?: string; withIcon?: boolean }) {
  return (
    <form action={logOut}>
      <button type="submit" className={className}>
        {withIcon && <Icon name="logout" size={18} />}
        Log out
      </button>
    </form>
  );
}
