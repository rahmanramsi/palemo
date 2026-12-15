import type { User } from "@/api/generated/model/user";

export function isEcopaLinked(user: User): boolean {
  return user.ecopa_linked;
}
