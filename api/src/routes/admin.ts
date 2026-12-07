import { Hono } from "hono";
import { authMw, verifyPermission, type AuthEnv } from "#middleware/auth";
import { bodyLimitMw } from "#middleware/bodyLimit";
import { zValidator } from "#middleware/zValidator";
import { HTTPException } from "hono/http-exception";
import { org, studentFee, team, teamFee, teamMember, user } from "#db/schema";
import { deriveFeeStatus, hashPassword, uploadAvatar } from "#lib/helper";
import { teamDbError, teamFeeDbError, teamMemberDbError } from "#lib/dbError";
import { and, eq } from "drizzle-orm";
import { USER_ROLE, ok, HTTPStatus } from "#const";
import {
  deleteOrgSchema,
  orgSchema,
  createUserSchema,
  createTeamSchema,
  updateTeamSchema,
  addTeamMemberSchema,
  deleteTeamMemberSchema,
  createTeamFeeSchema,
} from "#validation";

export default new Hono<AuthEnv>()
  .use(authMw)
  .use(verifyPermission(USER_ROLE.ADMIN))
  .get("/info", async (c) => {
    const db = c.get("db");
    const [orgCount, userCount] = await Promise.all([
      db.$count(org),
      db.$count(user),
    ]);
    return c.json(
      ok({
        orgCount,
        userCount,
      }),
      HTTPStatus.OK,
    );
  })
  .post(
    "/org",
    bodyLimitMw(4 * 1024),
    zValidator("json", orgSchema),
    async (c) => {
      const db = c.get("db");
      const [created] = await db
        .insert(org)
        .values(c.req.valid("json"))
        .returning({ id: org.id, name: org.name, metadata: org.metadata });
      if (!created)
        throw new HTTPException(HTTPStatus.INTERNAL_SERVER_ERROR, {
          message: "Failed to create school",
        });
      return c.json(ok(created), HTTPStatus.CREATED);
    },
  )
  .delete(
    "/org",
    bodyLimitMw(2 * 1024),
    zValidator("json", deleteOrgSchema),
    async (c) => {
      const db = c.get("db");
      const { orgid } = c.req.valid("json");
      const [deleted] = await db
        .delete(org)
        .where(eq(org.id, orgid))
        .returning({ id: org.id });
      if (!deleted)
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "School not found",
        });
      return c.json(ok(deleted), HTTPStatus.OK);
    },
  )
  .post(
    "/user",
    bodyLimitMw(112 * 1024),
    zValidator("form", createUserSchema),
    async (c) => {
      const db = c.get("db");
      const {
        name,
        email,
        password,
        role,
        orgid: requestedOrgid,
        avatar,
        gender,
        bg,
        dob,
        address,
      } = c.req.valid("form");

      const orgid = role === USER_ROLE.ADMIN ? null : requestedOrgid;

      if (orgid) {
        const existingOrg = await db.query.org.findFirst({
          where: { id: orgid },
          columns: { id: true },
        });

        if (!existingOrg) {
          throw new HTTPException(HTTPStatus.NOT_FOUND, {
            message: "School not found",
          });
        }
      }

      const [hashedPassword, uploadedAvatar] = await Promise.all([
        hashPassword(password),
        avatar ? uploadAvatar(c, avatar) : null,
      ]);

      try {
        const [createdUser] = await db
          .insert(user)
          .values({
            name,
            email,
            password: hashedPassword,
            role,
            orgid,
            avatar: uploadedAvatar?.key,
            gender,
            bg,
            dob,
            address,
          })
          .onConflictDoNothing({ target: user.email })
          .returning({
            id: user.id,
            name: user.name,
            email: user.email,
            role: user.role,
            orgid: user.orgid,
          });

        if (!createdUser) {
          throw new HTTPException(HTTPStatus.CONFLICT, {
            message: "A user with this email already exists",
          });
        }

        return c.json(ok({ user: createdUser }), HTTPStatus.CREATED);
      } catch (error) {
        if (uploadedAvatar) {
          await c.env.BUCKET.delete(uploadedAvatar.key).catch(() => {});
        }

        if (error instanceof HTTPException) throw error;

        throw new HTTPException(HTTPStatus.INTERNAL_SERVER_ERROR, {
          message: "Failed to create user",
        });
      }
    },
  )
  .post(
    "/team",
    bodyLimitMw(2 * 1024),
    zValidator("json", createTeamSchema),
    async (c) => {
      const db = c.get("db");
      const data = c.req.valid("json");
      try {
        const [created] = await db
          .insert(team)
          .values(data)
          .returning({ id: team.id, name: team.name });
        if (!created)
          throw new HTTPException(HTTPStatus.INTERNAL_SERVER_ERROR, {
            message: "Failed to create team",
          });
        return c.json(ok(created), HTTPStatus.CREATED);
      } catch (error) {
        console.error("Error creating team:", error);
        throw teamDbError(error);
      }
    },
  )
  .patch(
    "/team",
    bodyLimitMw(2 * 1024),
    zValidator("json", updateTeamSchema),
    async (c) => {
      const db = c.get("db");
      const { orgid, teamid, name, leaderid } = c.req.valid("json");
      try {
        const [updated] = await db
          .update(team)
          .set({ name, leaderid })
          .where(and(eq(team.id, teamid), eq(team.orgid, orgid)))
          .returning({ id: team.id, name: team.name, leaderid: team.leaderid });
        if (!updated)
          throw new HTTPException(HTTPStatus.NOT_FOUND, {
            message: "Team not found",
          });
        return c.json(ok(updated), HTTPStatus.OK);
      } catch (error) {
        throw teamDbError(error);
      }
    },
  )
  .post(
    "/team/member",
    bodyLimitMw(2 * 1024),
    zValidator("json", addTeamMemberSchema),
    async (c) => {
      const db = c.get("db");
      const { orgid, teamid, userid } = c.req.valid("json");
      try {
        const [created] = await db
          .insert(teamMember)
          .values({ orgid, teamid, userid })
          .returning({
            orgid: teamMember.orgid,
            teamid: teamMember.teamid,
            userid: teamMember.userid,
          });
        if (!created)
          throw new HTTPException(HTTPStatus.INTERNAL_SERVER_ERROR, {
            message: "Failed to add team member",
          });
        return c.json(ok(created), HTTPStatus.CREATED);
      } catch (error) {
        throw teamMemberDbError(error);
      }
    },
  )
  .delete(
    "/team/member",
    bodyLimitMw(2 * 1024),
    zValidator("json", deleteTeamMemberSchema),
    async (c) => {
      const db = c.get("db");
      const { teamid, userid, orgid } = c.req.valid("json");
      const [deleted] = await db
        .delete(teamMember)
        .where(
          and(
            eq(teamMember.orgid, orgid),
            eq(teamMember.userid, userid),
            eq(teamMember.teamid, teamid),
          ),
        )
        .returning({
          orgid: teamMember.orgid,
          teamid: teamMember.teamid,
          userid: teamMember.userid,
        });

      if (!deleted)
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "Team member not found",
        });
      return c.json(ok(deleted), HTTPStatus.OK);
    },
  )
  .post(
    "/team/fee",
    bodyLimitMw(2 * 1024),
    zValidator("json", createTeamFeeSchema),
    async (c) => {
      const db = c.get("db");
      const { orgid, teamid, academicYear, monthlyAmount } =
        c.req.valid("json");

      const existingTeam = await db.query.team.findFirst({
        where: { id: teamid, orgid },
        columns: { id: true },
      });
      if (!existingTeam)
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "Team not found",
        });

      const members = await db
        .select({ userid: teamMember.userid })
        .from(teamMember)
        .where(and(eq(teamMember.orgid, orgid), eq(teamMember.teamid, teamid)));

      const academicStart = Temporal.PlainDate.from(academicYear);
      const months = Array.from({ length: 12 }, (_, index) =>
        academicStart.add({ months: index }).toString(),
      );
      const feeRows = members.flatMap(({ userid }) =>
        months.map((month) => ({
          orgid,
          teamid,
          userid,
          academicYear,
          month,
          amount: monthlyAmount,
          paidAmount: 0,
          status: deriveFeeStatus(monthlyAmount, 0),
        })),
      );

      try {
        const [created] = await db
          .insert(teamFee)
          .values({ orgid, teamid, academicYear, monthlyAmount })
          .returning({
            orgid: teamFee.orgid,
            teamid: teamFee.teamid,
            academicYear: teamFee.academicYear,
            monthlyAmount: teamFee.monthlyAmount,
          });
        if (!created)
          throw new HTTPException(HTTPStatus.INTERNAL_SERVER_ERROR, {
            message: "Failed to create team fee",
          });

        try {
          // One statement keeps the generated student fees atomic.
          if (feeRows.length > 0) await db.insert(studentFee).values(feeRows);
        } catch (error) {
          // neon-http has no interactive transactions: undo the header row if
          // generating the student fees failed.
          await db
            .delete(teamFee)
            .where(
              and(
                eq(teamFee.orgid, orgid),
                eq(teamFee.teamid, teamid),
                eq(teamFee.academicYear, academicYear),
              ),
            )
            .catch(() => {});
          throw error;
        }

        return c.json(
          ok({
            teamFee: created,
            studentsCount: members.length,
            feesCreated: feeRows.length,
          }),
          HTTPStatus.CREATED,
        );
      } catch (error) {
        throw teamFeeDbError(error);
      }
    },
  );
