import type { User } from "@/api/generated/model/user";

/** Whether the account is linked to Ecopa (`User.ecopa_linked`; the sub value is not sent). */
export function isEcopaLinked(user: User): boolean {
  return user.ecopa_linked;
}
