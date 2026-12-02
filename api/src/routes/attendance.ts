import {
  ATTENDANCE_STATUSES,
  USER_ROLE,
  ok,
  HTTPStatus,
  schoolDate,
} from "#const";
import {
  attendanceQuerySchema,
  markAttendanceSchema,
  teamAttendanceQuerySchema,
} from "#validation";
import { attendance, team, teamMember, user } from "#db/schema";
import { zValidator } from "#middleware/zValidator";
import { authMw, verifyPermission, type AuthEnv } from "#middleware/auth";
import { bodyLimitMw } from "#middleware/bodyLimit";
import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";

export default new Hono<AuthEnv>()
  .use(authMw)
  .post(
    "/",
    bodyLimitMw(16 * 1024),
    verifyPermission(USER_ROLE.TEACHER),
    zValidator("json", markAttendanceSchema),
    async (c) => {
      const db = c.get("db");
      const { teamid, date, records } = c.req.valid("json");
      const teacherId = c.get("user").userid;
      const teacher = await db.query.user.findFirst({
        where: { id: teacherId, role: USER_ROLE.TEACHER },
        columns: { orgid: true },
      });
      if (!teacher?.orgid)
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "No school assigned to your account",
        });

      // Check leadership first; never derive it from the submitted roster.
      const teacherTeam = await db.query.team.findFirst({
        where: {
          id: teamid,
          orgid: teacher.orgid,
          leaderid: teacherId,
        },
        columns: { id: true },
      });
      if (!teacherTeam)
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "You do not lead this team in your school",
        });

      // Membership decides eligibility; the member's role does not.
      const userIds = records.map((record) => record.userid);
      const eligible = await db
        .select({ userid: teamMember.userid })
        .from(teamMember)
        .innerJoin(user, eq(user.id, teamMember.userid))
        .where(
          and(
            eq(teamMember.orgid, teacher.orgid),
            eq(teamMember.teamid, teamid),
            eq(user.orgid, teacher.orgid),
            inArray(teamMember.userid, userIds),
          ),
        );
      if (eligible.length !== records.length) {
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "Every user must belong to a team you lead in your school",
        });
      }

      // A date belongs to the team that first marked it; reject attempts to move it.
      const existing = await db
        .select({
          userid: attendance.userid,
          orgid: attendance.orgid,
          teamid: attendance.teamid,
        })
        .from(attendance)
        .where(
          and(eq(attendance.date, date), inArray(attendance.userid, userIds)),
        );
      if (
        existing.some(
          (row) => row.orgid !== teacher.orgid || row.teamid !== teamid,
        )
      ) {
        throw new HTTPException(HTTPStatus.CONFLICT, {
          message:
            "Attendance for this date already belongs to a different team",
        });
      }

      const marked = await db
        .insert(attendance)
        .values(
          records.map((record) => ({
            ...record,
            orgid: teacher.orgid!,
            teamid,
            date,
            markedBy: teacherId,
          })),
        )
        .onConflictDoUpdate({
          target: [attendance.userid, attendance.date],
          set: {
            status: sql`excluded.status`,
            markedBy: sql`excluded.marked_by`,
          },
          // Status/marker may change; teamid may not.
          where: eq(attendance.teamid, teamid),
        })
        .returning({ userid: attendance.userid, status: attendance.status });
      if (marked.length !== records.length) {
        throw new HTTPException(HTTPStatus.CONFLICT, {
          message: "Attendance for this date changed team; reload and retry",
        });
      }
      return c.json(ok({ attendance: marked }), HTTPStatus.OK);
    },
  )
  .get(
    "/me",
    verifyPermission([USER_ROLE.STUDENT, USER_ROLE.TEACHER]),
    zValidator("query", attendanceQuerySchema),
    async (c) => {
      const db = c.get("db");
      const {
        from,
        to,
        limit,
        offset,
        summary: includeSummary,
      } = c.req.valid("query");
      const userid = c.get("user").userid;
      const currentUser = await db.query.user.findFirst({
        where: { id: userid },
        columns: { orgid: true },
      });
      if (!currentUser?.orgid)
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "No school assigned to your account",
        });

      const where = and(
        eq(attendance.orgid, currentUser.orgid),
        eq(attendance.userid, userid),
        from ? gte(attendance.date, from) : undefined,
        to ? lte(attendance.date, to) : undefined,
      );
      const [counts, page] = await Promise.all([
        includeSummary === "true"
          ? db
              .select({
                status: attendance.status,
                total: sql<number>`count(*)::int`,
              })
              .from(attendance)
              .where(where)
              .groupBy(attendance.status)
          : Promise.resolve(null),
        db
          .select({ date: attendance.date, status: attendance.status })
          .from(attendance)
          .where(where)
          .orderBy(desc(attendance.date))
          .limit(limit + 1)
          .offset(offset),
      ]);
      const summary = counts
        ? { total: 0, present: 0, absent: 0, leave: 0 }
        : null;
      if (summary && counts) {
        for (const row of counts) {
          summary.total += row.total;
          if (row.status === ATTENDANCE_STATUSES.PRESENT)
            summary.present = row.total;
          else if (row.status === ATTENDANCE_STATUSES.ABSENT)
            summary.absent = row.total;
          else if (row.status === ATTENDANCE_STATUSES.LEAVE)
            summary.leave = row.total;
        }
      }
      return c.json(
        ok({
          summary,
          pagination: { limit, offset, hasMore: page.length > limit },
          records: page.slice(0, limit),
        }),
        HTTPStatus.OK,
      );
    },
  )
  .get(
    "/team",
    verifyPermission(USER_ROLE.PRINCIPAL),
    zValidator("query", teamAttendanceQuerySchema),
    async (c) => {
      const db = c.get("db");
      const { teamid, date = schoolDate() } = c.req.valid("query");
      const principal = await db.query.user.findFirst({
        where: { id: c.get("user").userid, role: USER_ROLE.PRINCIPAL },
        columns: { orgid: true },
      });
      if (!principal?.orgid) {
        throw new HTTPException(HTTPStatus.FORBIDDEN, {
          message: "No school assigned to your account",
        });
      }
      const selectedTeam = await db.query.team.findFirst({
        where: { id: teamid, orgid: principal.orgid },
        columns: { id: true, name: true },
      });
      if (!selectedTeam) {
        throw new HTTPException(HTTPStatus.NOT_FOUND, {
          message: "Team not found in your school",
        });
      }

      const [counts, absentStudents] = await Promise.all([
        db
          .select({
            status: attendance.status,
            total: sql<number>`count(*)::int`,
          })
          .from(attendance)
          .where(
            and(
              eq(attendance.orgid, principal.orgid),
              eq(attendance.teamid, selectedTeam.id),
              eq(attendance.date, date),
            ),
          )
          .groupBy(attendance.status),
        db
          .select({ id: user.id, name: user.name, email: user.email })
          .from(attendance)
          .innerJoin(user, eq(attendance.userid, user.id))
          .where(
            and(
              eq(attendance.orgid, principal.orgid),
              eq(attendance.teamid, selectedTeam.id),
              eq(attendance.date, date),
              eq(attendance.status, ATTENDANCE_STATUSES.ABSENT),
              eq(user.orgid, principal.orgid),
            ),
          )
          .orderBy(user.name, user.id),
      ]);
      const summary = { present: 0, absent: 0, leave: 0 };
      for (const { status, total } of counts) {
        if (status === ATTENDANCE_STATUSES.PRESENT) summary.present = total;
        else if (status === ATTENDANCE_STATUSES.ABSENT) summary.absent = total;
        else if (status === ATTENDANCE_STATUSES.LEAVE) summary.leave = total;
      }
      return c.json(
        ok({ team: selectedTeam, date, summary, absentStudents }),
        HTTPStatus.OK,
      );
    },
  );
