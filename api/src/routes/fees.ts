import { studentFee, team } from "#db/schema";
import { authMw, verifyPermission, type AuthEnv } from "#middleware/auth";
import { HTTPStatus, USER_ROLE, ok } from "#const";
import { and, asc, eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

export default new Hono<AuthEnv>()
  .use(authMw)
  .get("/me", verifyPermission(USER_ROLE.STUDENT), async (c) => {
    const db = c.get("db");
    const { userid, orgid } = c.get("user");

    if (!orgid) {
      throw new HTTPException(HTTPStatus.FORBIDDEN, {
        message: "No school assigned to your account",
      });
    }

    const fees = await db
      .select({
        id: studentFee.id,
        academicYear: studentFee.academicYear,
        month: studentFee.month,
        amount: studentFee.amount,
        paidAmount: studentFee.paidAmount,
        status: studentFee.status,
        teamName: team.name,
      })
      .from(studentFee)
      .innerJoin(team, eq(studentFee.teamid, team.id))
      .where(
        and(
          eq(studentFee.orgid, orgid),
          eq(studentFee.userid, userid),
          eq(team.orgid, orgid),
        ),
      )
      .orderBy(asc(studentFee.academicYear), asc(studentFee.month));

    return c.json(ok({ fees }), HTTPStatus.OK);
  });
