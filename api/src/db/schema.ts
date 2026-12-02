import {
  ATTENDANCE_STATUSES,
  BG,
  GENDER,
  LEAVE_STATUSES,
  USER_ROLE,
} from "#const";
import { defineRelations, sql } from "drizzle-orm";
import {
  pgTable,
  pgEnum,
  text,
  uuid,
  timestamp,
  boolean,
  index,
  primaryKey,
  date,
  check,
  unique,
  foreignKey,
} from "drizzle-orm/pg-core";

export const userRoleEnum = pgEnum("user_role", USER_ROLE);
export const genderEnum = pgEnum("gender", GENDER);
export const bgEnum = pgEnum("bg", BG);

const timestamps = {
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
};

export const user = pgTable(
  "user",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    orgid: uuid("orgid").references(() => org.id, {
      onDelete: "cascade",
    }),
    email: text("email").notNull().unique(),
    emailVerified: boolean("email_verified").default(false).notNull(),
    password: text("password").notNull(),
    name: text("name").notNull(),
    role: userRoleEnum("role").notNull(),
    avatar: text("avatar"),
    gender: genderEnum("gender").notNull(),
    dob: date("dob", { mode: "date" }),
    bg: bgEnum("bg").notNull(),
    address: text("address"),
    refreshToken: text("refresh_token"),
    ...timestamps,
  },
  (t) => [
    unique("user_org_id_unique").on(t.orgid, t.id),
    check(
      "user_org_role_check",
      sql`(
      ${t.role} = 'ADMIN' AND ${t.orgid} IS NULL)
      OR
      (${t.role} <> 'ADMIN' AND ${t.orgid} IS NOT NULL)`,
    ),
  ],
);

export const org = pgTable("org", {
  id: uuid("id")
    .default(sql`uuidv7()`)
    .primaryKey(),
  name: text("name").notNull(),
  metadata: text("metadata").notNull(),
  ...timestamps,
});

export const team = pgTable(
  "team",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    orgid: uuid("orgid")
      .notNull()
      .references(() => org.id, { onDelete: "cascade" }),
    leaderid: uuid("leaderid").notNull(),
    name: text("name").notNull(),
    ...timestamps,
  },
  (t) => [
    index("team_leaderid_idx").on(t.leaderid),
    unique("team_org_name_unique").on(t.orgid, t.name),
    unique("team_org_id_unique").on(t.orgid, t.id),
    foreignKey({
      name: "team_org_leader_fk",
      columns: [t.orgid, t.leaderid],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("cascade"),
  ],
);

export const teamMember = pgTable(
  "team_member",
  {
    orgid: uuid("orgid").notNull(),
    teamid: uuid("teamid").notNull(),
    userid: uuid("userid").notNull().unique(),
    createdAt: timestamps.createdAt,
  },
  (t) => [
    primaryKey({ columns: [t.teamid, t.userid] }),

    foreignKey({
      name: "team_member_org_team_fk",
      columns: [t.orgid, t.teamid],
      foreignColumns: [team.orgid, team.id],
    }).onDelete("cascade"),

    foreignKey({
      name: "team_member_org_user_fk",
      columns: [t.orgid, t.userid],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("cascade"),
  ],
);

export const attendanceStatusEnum = pgEnum(
  "attendance_status",
  ATTENDANCE_STATUSES,
);
export const attendance = pgTable(
  "attendance",
  {
    orgid: uuid("orgid").notNull(),
    // Kept on the row so a later team change cannot rewrite history.
    teamid: uuid("teamid").notNull(),
    userid: uuid("userid").notNull(),
    date: date("date").notNull(),
    status: attendanceStatusEnum("status").notNull(),
    // Always set; see attendance_org_marker_fk below.
    markedBy: uuid("marked_by").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userid, t.date] }),
    // The PK covers (userid, date); these cover date and tenant/class filters.
    index("attendance_date_idx").on(t.date),
    index("attendance_org_date_idx").on(t.orgid, t.date),
    index("attendance_org_team_date_idx").on(t.orgid, t.teamid, t.date),
    foreignKey({
      name: "attendance_org_user_fk",
      columns: [t.orgid, t.userid],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "attendance_org_team_fk",
      columns: [t.orgid, t.teamid],
      foreignColumns: [team.orgid, team.id],
    }).onDelete("restrict"),
    // RESTRICT protects history; composite SET NULL would also clear orgid.
    foreignKey({
      name: "attendance_org_marker_fk",
      columns: [t.orgid, t.markedBy],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("restrict"),
  ],
);

export const leaveStatusEnum = pgEnum("leave_status", LEAVE_STATUSES);
export const leave = pgTable(
  "leave",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    userid: uuid("userid").notNull(),
    orgid: uuid("orgid")
      .notNull()
      .references(() => org.id, { onDelete: "cascade" }),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    reason: text("reason").notNull(),
    status: leaveStatusEnum("status").notNull().default("PENDING"),
    createdAt: date("created_at", { mode: "date" }).defaultNow().notNull(),
    reviewedAt: date("reviewed_at", { mode: "date" }),
  },
  (t) => [
    index("leave_userid_created_idx").on(t.userid, t.createdAt),
    index("leave_org_status_created_idx").on(
      t.orgid,
      t.status,
      t.createdAt.desc(),
      t.id.desc(),
    ),

    check("leave_date_range_check", sql`${t.endDate} >= ${t.startDate}`),

    foreignKey({
      name: "leave_org_user_fk",
      columns: [t.orgid, t.userid],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("cascade"),
  ],
);

export const relations = defineRelations(
  { user, org, team, teamMember, attendance, leave },
  (r) => ({
    user: {
      org: r.one.org({
        from: r.user.orgid,
        to: r.org.id,
        optional: true,
      }),
      teamMember: r.one.teamMember({
        from: r.user.id,
        to: r.teamMember.userid,
        optional: true,
      }),
      ledTeams: r.many.team(),
      attendanceRecords: r.many.attendance({
        alias: "attendance_user",
      }),
      markedAttendances: r.many.attendance({
        alias: "attendance_marker",
      }),
      leaveRequests: r.many.leave(),
    },
    org: {
      users: r.many.user(),
      teams: r.many.team(),
      leaves: r.many.leave(),
    },
    team: {
      org: r.one.org({
        from: r.team.orgid,
        to: r.org.id,
        optional: false,
      }),
      leader: r.one.user({
        from: r.team.leaderid,
        to: r.user.id,
        optional: false,
      }),
      teamMembers: r.many.teamMember(),
      attendanceRecords: r.many.attendance(),
    },
    teamMember: {
      team: r.one.team({
        from: r.teamMember.teamid,
        to: r.team.id,
        optional: false,
      }),
      user: r.one.user({
        from: r.teamMember.userid,
        to: r.user.id,
        optional: false,
      }),
    },
    attendance: {
      user: r.one.user({
        from: r.attendance.userid,
        to: r.user.id,
        alias: "attendance_user",
        optional: false,
      }),
      team: r.one.team({
        from: r.attendance.teamid,
        to: r.team.id,
        optional: false,
      }),
      marker: r.one.user({
        from: r.attendance.markedBy,
        to: r.user.id,
        alias: "attendance_marker",
        optional: false,
      }),
    },
    leave: {
      user: r.one.user({
        from: r.leave.userid,
        to: r.user.id,
        optional: false,
      }),
      org: r.one.org({
        from: r.leave.orgid,
        to: r.org.id,
        optional: false,
      }),
    },
  }),
);
