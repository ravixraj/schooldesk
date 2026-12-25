import { FEE_STATUSES, HTTPStatus, USER_ROLE, ok, type UserRole } from "#const";
import { studentFee, team, user } from "#db/schema";
import { bodyLimitMw } from "#middleware/bodyLimit";
import { authMw, verifyPermission, type AuthEnv } from "#middleware/auth";
import type { Db } from "#middleware/db";
import { zValidator } from "#middleware/zValidator";
import {
  feeRecordParamSchema,
  feeRegisterQuerySchema,
  updateFeeRecordSchema,
} from "#validation";
import { and, asc, eq, inArray, isNotNull, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

const STAFF_ROLES: UserRole[] = [USER_ROLE.PRINCIPAL, USER_ROLE.TEACHER];
const receivingStaff = alias(user, "fee_receiving_staff");

/** The school comes from the database, never from the request body/token. */
const requireOrgId = async (
  db: Db,
  userid: string,
  roles: UserRole | UserRole[],
): Promise<string> => {
  const allowed = Array.isArray(roles) ? roles : [roles];
  const [account] = await db
    .select({ orgid: user.orgid })
    .from(user)
    .where(
      and(
        eq(user.id, userid),
        inArray(user.role, allowed),
        isNotNull(user.orgid),
      ),
    )
    .limit(1);

  if (!account?.orgid) {
    throw new HTTPException(HTTPStatus.FORBIDDEN, {
      message: "No school assigned to your account",
    });
  }
  return account.orgid;
};

const feeFields = {
  id: studentFee.id,
  userid: studentFee.userid,
  teamid: studentFee.teamid,
  academicYear: studentFee.academicYear,
  month: studentFee.month,
  amount: studentFee.amount,
  paidAmount: studentFee.paidAmount,
  status: studentFee.status,
  paymentAt: studentFee.paymentAt,
  paymentMethod: studentFee.paymentMethod,
} as const;

export default new Hono<AuthEnv>()
  .use(authMw)
  // Student's own register view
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
        ...feeFields,
        teamName: team.name,
        receivedByName: receivingStaff.name,
      })
      .from(studentFee)
      .innerJoin(team, eq(studentFee.teamid, team.id))
      .leftJoin(
        receivingStaff,
        and(
          eq(receivingStaff.id, studentFee.receivedBy),
          eq(receivingStaff.orgid, studentFee.orgid),
        ),
      )
      .where(
        and(
          eq(studentFee.orgid, orgid),
          eq(studentFee.userid, userid),
          eq(team.orgid, orgid),
        ),
      )
      .orderBy(asc(studentFee.academicYear), asc(studentFee.month));

    return c.json(ok({ fees }), HTTPStatus.OK);
  })
  // Staff fee register: each row is one student/month and is updated in place.
  .get(
    "/register",
    verifyPermission(STAFF_ROLES),
    zValidator("query", feeRegisterQuerySchema),
    async (c) => {
      const db = c.get("db");
      const { academicYear, month, teamid, userid, status, limit, offset } =
        c.req.valid("query");
      const orgid = await requireOrgId(db, c.get("user").userid, STAFF_ROLES);

      const conditions: SQL[] = [
        eq(studentFee.orgid, orgid),
        eq(studentFee.academicYear, academicYear),
      ];
      if (month) conditions.push(eq(studentFee.month, month));
      if (teamid) conditions.push(eq(studentFee.teamid, teamid));
      if (userid) conditions.push(eq(studentFee.userid, userid));
      if (status) conditions.push(eq(studentFee.status, status));
      const where = and(...conditions);

      const [totals, rows] = await Promise.all([
        db
          .select({
            payable: sql<number>`coalesce(sum(${studentFee.amount}), 0)::int`,
            paid: sql<number>`coalesce(sum(${studentFee.paidAmount}), 0)::int`,
            outstanding: sql<number>`coalesce(sum(${studentFee.amount} - ${studentFee.paidAmount}), 0)::int`,
          })
          .from(studentFee)
          .where(where),
        db
          .select({
            ...feeFields,
            studentName: user.name,
            studentEmail: user.email,
            teamName: team.name,
            receivedByName: receivingStaff.name,
          })
          .from(studentFee)
          .innerJoin(
            user,
            and(
              eq(user.id, studentFee.userid),
              eq(user.orgid, studentFee.orgid),
            ),
          )
          .innerJoin(
            team,
            and(
              eq(team.id, studentFee.teamid),
              eq(team.orgid, studentFee.orgid),
            ),
          )
          .leftJoin(
            receivingStaff,
            and(
              eq(receivingStaff.id, studentFee.receivedBy),
              eq(receivingStaff.orgid, studentFee.orgid),
            ),
          )
          .where(where)
          .orderBy(asc(user.name), asc(studentFee.month), asc(studentFee.id))
          .limit(limit)
          .offset(offset),
      ]);

      return c.json(
        ok({
          academicYear,
          month: month ?? null,
          totals: totals[0] ?? { payable: 0, paid: 0, outstanding: 0 },
          records: rows.map((row) => ({
            ...row,
            dueAmount: row.amount - row.paidAmount,
          })),
          pagination: { limit, offset },
        }),
        HTTPStatus.OK,
      );
    },
  )
  // Principal accepts cash and updates the monthly register row directly.
  .patch(
    "/register/:studentFeeId",
    bodyLimitMw(2 * 1024),
    verifyPermission(USER_ROLE.PRINCIPAL),
    zValidator("param", feeRecordParamSchema),
    zValidator("json", updateFeeRecordSchema),
    async (c) => {
      const db = c.get("db");
      const { studentFeeId } = c.req.valid("param");
      const { paidAmount, paymentAt, paymentMethod } = c.req.valid("json");
      const staffid = c.get("user").userid;
      const orgid = await requireOrgId(db, staffid, USER_ROLE.PRINCIPAL);

      const [existing] = await db
        .select({ amount: studentFee.amount })
        .from(studentFee)
        .where(
          and(eq(studentFee.id, studentFeeId), eq(studentFee.orgid, orgid)),
        )
        .limit(1);

      if (!existing) {
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "Fee record not found in your school",
        });
      }
      if (paidAmount > existing.amount) {
        throw new HTTPException(HTTPStatus.UNPROCESSABLE_ENTITY, {
          message: "Paid amount cannot exceed the monthly fee",
        });
      }

      // Status is derived from the amounts, matching the DB CHECK constraint.
      const status =
        paidAmount === existing.amount
          ? FEE_STATUSES.PAID
          : paidAmount === 0
            ? FEE_STATUSES.UNPAID
            : FEE_STATUSES.PARTIAL;

      const [updated] = await db
        .update(studentFee)
        .set({
          paidAmount,
          status,
          // Clearing a payment clears the receipt details too.
          paymentAt:
            paidAmount === 0
              ? null
              : paymentAt
                ? new Date(paymentAt)
                : new Date(),
          receivedBy: paidAmount === 0 ? null : staffid,
          paymentMethod: paidAmount === 0 ? null : (paymentMethod ?? null),
          updatedAt: new Date(),
        })
        .where(
          and(eq(studentFee.id, studentFeeId), eq(studentFee.orgid, orgid)),
        )
        .returning({
          ...feeFields,
          dueAmount: sql<number>`${studentFee.amount} - ${studentFee.paidAmount}`,
        });

      return c.json(ok({ fee: updated }), HTTPStatus.OK);
    },
  );
