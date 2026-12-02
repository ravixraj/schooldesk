import { USER_ROLE, ok, HTTPStatus, schoolDate } from "#const";
import { authMw, verifyPermission, type AuthEnv } from "#middleware/auth";
import { zValidator } from "#middleware/zValidator";
import { teamMemberQuerySchema } from "#validation";
import { attendance, team } from "#db/schema";
import { and, eq } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

export default new Hono<AuthEnv>()
  .use(authMw)
  .get(
    "/member",
    verifyPermission(USER_ROLE.TEACHER),
    zValidator("query", teamMemberQuerySchema),
    async (c) => {
      const db = c.get("db");
      const { date = schoolDate() } = c.req.valid("query");
      const teacherId = c.get("user").userid;
      const teacher = await db.query.user.findFirst({
        where: { id: teacherId, role: USER_ROLE.TEACHER },
        columns: { orgid: true },
      });
      if (!teacher?.orgid)
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "No school assigned to your account",
        });
      const teacherTeam = await db.query.team.findFirst({
        where: { leaderid: teacherId, orgid: teacher.orgid },
        columns: { id: true, name: true },
        with: {
          teamMembers: {
            columns: {},
            where: { user: { orgid: teacher.orgid } },
            with: {
              user: {
                columns: { id: true, name: true, email: true },
              },
            },
          },
        },
      });
      if (!teacherTeam)
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "Team not found",
        });

      const users = teacherTeam.teamMembers
        .map(({ user }) => user)
        .sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        );
      const records = await db
        .select({ userid: attendance.userid, status: attendance.status })
        .from(attendance)
        .where(
          and(
            eq(attendance.orgid, teacher.orgid),
            eq(attendance.teamid, teacherTeam.id),
            eq(attendance.date, date),
          ),
        );
      const savedStatuses = new Map(
        records.map(({ userid, status }) => [userid, status]),
      );

      return c.json(
        ok({
          teamid: teacherTeam.id,
          teamName: teacherTeam.name,
          date,
          users: users.map((user) => ({
            ...user,
            status: savedStatuses.get(user.id) ?? null,
          })),
        }),
        HTTPStatus.OK,
      );
    },
  )
  .get("/all", verifyPermission(USER_ROLE.PRINCIPAL), async (c) => {
    const db = c.get("db");
    const principal = await db.query.user.findFirst({
      where: { id: c.get("user").userid, role: USER_ROLE.PRINCIPAL },
      columns: { orgid: true },
    });
    if (!principal?.orgid) {
      throw new HTTPException(HTTPStatus.FORBIDDEN, {
        message: "No school assigned to your account",
      });
    }

    const teams = await db
      .select({ id: team.id, name: team.name })
      .from(team)
      .where(eq(team.orgid, principal.orgid))
      .orderBy(team.name, team.id);

    return c.json(ok({ teams }), HTTPStatus.OK);
  });
