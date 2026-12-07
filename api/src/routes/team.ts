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
    verifyPermission([USER_ROLE.TEACHER, USER_ROLE.PRINCIPAL]),
    zValidator("query", teamMemberQuerySchema),
    async (c) => {
      const db = c.get("db");
      const { date = schoolDate() } = c.req.valid("query");
      const { userid, role } = c.get("user");
      const leader = await db.query.user.findFirst({
        where: { id: userid, role },
        columns: { orgid: true },
      });
      if (!leader?.orgid)
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "No school assigned to your account",
        });
      const leaderTeam = await db.query.team.findFirst({
        where: { leaderid: userid, orgid: leader.orgid },
        columns: { id: true, name: true },
        with: {
          teamMembers: {
            columns: {},
            where: { user: { orgid: leader.orgid } },
            with: {
              user: {
                columns: { id: true, name: true, email: true },
              },
            },
          },
        },
      });
      if (!leaderTeam)
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "Team not found",
        });

      const users = leaderTeam.teamMembers
        .map(({ user }) => user)
        .sort(
          (a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id),
        );
      const records = await db
        .select({ userid: attendance.userid, status: attendance.status })
        .from(attendance)
        .where(
          and(
            eq(attendance.orgid, leader.orgid),
            eq(attendance.teamid, leaderTeam.id),
            eq(attendance.date, date),
          ),
        );
      const savedStatuses = new Map(
        records.map(({ userid, status }) => [userid, status]),
      );

      return c.json(
        ok({
          teamid: leaderTeam.id,
          teamName: leaderTeam.name,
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
