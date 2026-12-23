import { describe, expect, test } from "bun:test";

import {
  getGetMyUnreadNotificationCountQueryKey,
  getGetMyUnreadNotificationCountUrl,
} from "../src/api/generated/endpoints/me/me";
import { unreadCountQueryKey, unreadCountRequestUrl } from "../src/api/me-unread-count";

describe("unread count outside the generated client", () => {
  const params = { division_id: "0190a1b2-c3d4-7e5f-8a9b-0c1d2e3f4a5b" };

  test("query key matches the generated key so invalidations still reach it", () => {
    expect(unreadCountQueryKey(params)).toEqual(getGetMyUnreadNotificationCountQueryKey(params));
    expect(unreadCountQueryKey(params)[0]).toBe(getGetMyUnreadNotificationCountQueryKey()[0]);
  });

  test("request URL matches the generated URL", () => {
    expect(unreadCountRequestUrl(params)).toBe(getGetMyUnreadNotificationCountUrl(params));
  });
});
