// K Desk replica v1 - D1 읽기 복제본(Sessions API): 조회는 가까운 복제본에서, 쓰기는 본 DB 에서
import type { MiddlewareHandler } from "hono";
import { getCookie, setCookie } from "hono/cookie";

const COOKIE = "d1b";

export const dbSession: MiddlewareHandler = async (c, next) => {
  const db: any = (c.env as any)?.DB;
  if (!db || typeof db.withSession !== "function") return next();   // 로컬 등 지원 안 하면 그대로
  const read = c.req.method === "GET" || c.req.method === "HEAD";
  // 읽기: 직전 북마크 이후 상태 이상이면 아무 복제본 OK / 북마크 없으면 가까운 복제본 / 쓰기: 항상 본 DB 부터
  const session = db.withSession(read ? (getCookie(c, COOKIE) || "first-unconstrained") : "first-primary");
  c.env = { ...(c.env as any), DB: session };
  await next();
  try {
    const bm = session.getBookmark?.();
    if (bm) setCookie(c, COOKIE, bm, { path: "/api", httpOnly: true, secure: true, sameSite: "Lax", maxAge: 600 });
  } catch { /* 북마크 실패해도 응답은 그대로 */ }
};
