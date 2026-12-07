import {
  ATTENDANCE_STATUSES,
  BG,
  FEE_STATUSES,
  GENDER,
  LEAVE_STATUSES,
  PAYMENT_METHODS,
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
  integer,
  jsonb,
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
    dob: date("dob"),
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
    createdAt: date("created_at").notNull(),
    reviewedAt: date("reviewed_at"),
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

export const feeStatusEnum = pgEnum("fee_status", FEE_STATUSES);
export const paymentMethodEnum = pgEnum("payment_method", PAYMENT_METHODS);

export const teamFee = pgTable(
  "team_fee",
  {
    orgid: uuid("orgid").notNull(),
    teamid: uuid("teamid").notNull(),
    academicYear: date("academic_year").notNull(),
    monthlyAmount: integer("monthly_amount").notNull(),
    ...timestamps,
  },
  (t) => [
    primaryKey({ columns: [t.orgid, t.teamid, t.academicYear] }),
    check(
      "team_fee_academic_year_check",
      sql`extract(month from ${t.academicYear}) = 4 and extract(day from ${t.academicYear}) = 1`,
    ),
    check("team_fee_monthly_amount_check", sql`${t.monthlyAmount} >= 0`),
    foreignKey({
      name: "team_fee_org_team_fk",
      columns: [t.orgid, t.teamid],
      foreignColumns: [team.orgid, team.id],
    }).onDelete("cascade"),
  ],
);

export type FeeAllocation = {
  studentFeeId: string;
  month: string;
  allocatedAmount: number;
};

export const studentFee = pgTable(
  "student_fee",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    orgid: uuid("orgid").notNull(),
    userid: uuid("userid").notNull(),
    teamid: uuid("teamid").notNull(),
    academicYear: date("academic_year").notNull(),
    month: date("month").notNull(),
    amount: integer("amount").notNull(),
    paidAmount: integer("paid_amount").notNull().default(0),
    status: feeStatusEnum("status").notNull().default("UNPAID"),
    ...timestamps,
  },
  (t) => [
    unique("student_fee_org_user_year_month_unique").on(
      t.orgid,
      t.userid,
      t.academicYear,
      t.month,
    ),
    index("student_fee_org_user_month_idx").on(t.orgid, t.userid, t.month),
    index("student_fee_org_team_year_idx").on(
      t.orgid,
      t.teamid,
      t.academicYear,
    ),
    check(
      "student_fee_academic_year_check",
      sql`extract(month from ${t.academicYear}) = 4 and extract(day from ${t.academicYear}) = 1`,
    ),
    check(
      "student_fee_month_first_day_check",
      sql`extract(day from ${t.month}) = 1`,
    ),
    check(
      "student_fee_month_in_year_check",
      sql`${t.month} >= ${t.academicYear} and ${t.month} < ${t.academicYear} + interval '1 year'`,
    ),
    check("student_fee_amount_check", sql`${t.amount} >= 0`),
    check(
      "student_fee_paid_amount_check",
      sql`${t.paidAmount} >= 0 and ${t.paidAmount} <= ${t.amount}`,
    ),
    // A zero-fee row can only be PAID (paidAmount = amount = 0), so it never
    // gets stuck as UNPAID. Status is derived from the two amount columns.
    check(
      "student_fee_status_check",
      sql`(
        (${t.status} = 'PAID' and ${t.paidAmount} = ${t.amount})
        or
        (${t.status} = 'UNPAID' and ${t.paidAmount} = 0 and ${t.amount} > 0)
        or
        (${t.status} = 'PARTIAL' and ${t.paidAmount} > 0 and ${t.paidAmount} < ${t.amount})
      )`,
    ),
    foreignKey({
      name: "student_fee_org_user_fk",
      columns: [t.orgid, t.userid],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "student_fee_org_team_fk",
      columns: [t.orgid, t.teamid],
      foreignColumns: [team.orgid, team.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "student_fee_team_fee_fk",
      columns: [t.orgid, t.teamid, t.academicYear],
      foreignColumns: [teamFee.orgid, teamFee.teamid, teamFee.academicYear],
    }).onDelete("restrict"),
  ],
);

// A receipt plus its immutable month-wise allocation breakdown, so the exact
// receipt can be reprinted later. Create rows through create_fee_payment().
export const feePayment = pgTable(
  "fee_payment",
  {
    id: uuid("id")
      .default(sql`uuidv7()`)
      .primaryKey(),
    orgid: uuid("orgid").notNull(),
    userid: uuid("userid").notNull(),
    receiptNo: text("receipt_no").notNull(),
    amount: integer("amount").notNull(),
    paymentDate: date("payment_date").notNull(),
    paymentMethod: paymentMethodEnum("payment_method").notNull(),
    receivedBy: uuid("received_by").notNull(),
    allocations: jsonb("allocations").$type<FeeAllocation[]>().notNull(),
    transactionId: text("transaction_id"),
    note: text("note"),
    ...timestamps,
  },
  (t) => [
    unique("fee_payment_org_receipt_unique").on(t.orgid, t.receiptNo),
    // Per-student receipt lists and school-wide date-range lists.
    index("fee_payment_org_user_date_idx").on(t.orgid, t.userid, t.paymentDate),
    index("fee_payment_org_date_idx").on(t.orgid, t.paymentDate),
    check("fee_payment_amount_check", sql`${t.amount} > 0`),
    // Deeper allocation rules live in a trigger: PostgreSQL CHECK expressions
    // cannot contain subqueries over the JSONB array.
    check(
      "fee_payment_allocations_array_check",
      sql`jsonb_typeof(${t.allocations}) = 'array'`,
    ),
    foreignKey({
      name: "fee_payment_org_user_fk",
      columns: [t.orgid, t.userid],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "fee_payment_org_receiver_fk",
      columns: [t.orgid, t.receivedBy],
      foreignColumns: [user.orgid, user.id],
    }).onDelete("restrict"),
  ],
);

export const relations = defineRelations(
  {
    user,
    org,
    team,
    teamMember,
    attendance,
    leave,
    teamFee,
    studentFee,
    feePayment,
  },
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
      studentFees: r.many.studentFee({ alias: "student_fee_student" }),
      studentPayments: r.many.feePayment({ alias: "fee_payment_student" }),
      collectedPayments: r.many.feePayment({ alias: "fee_payment_collector" }),
    },
    org: {
      users: r.many.user(),
      teams: r.many.team(),
      leaves: r.many.leave(),
      teamFees: r.many.teamFee(),
      studentFees: r.many.studentFee(),
      feePayments: r.many.feePayment(),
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
      teamFees: r.many.teamFee(),
      studentFees: r.many.studentFee(),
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
    teamFee: {
      org: r.one.org({
        from: r.teamFee.orgid,
        to: r.org.id,
        optional: false,
      }),
      team: r.one.team({
        from: r.teamFee.teamid,
        to: r.team.id,
        optional: false,
      }),
      studentFees: r.many.studentFee({
        from: [r.teamFee.orgid, r.teamFee.teamid, r.teamFee.academicYear],
        to: [
          r.studentFee.orgid,
          r.studentFee.teamid,
          r.studentFee.academicYear,
        ],
      }),
    },
    studentFee: {
      org: r.one.org({
        from: r.studentFee.orgid,
        to: r.org.id,
        optional: false,
      }),
      student: r.one.user({
        from: r.studentFee.userid,
        to: r.user.id,
        alias: "student_fee_student",
        optional: false,
      }),
      team: r.one.team({
        from: r.studentFee.teamid,
        to: r.team.id,
        optional: false,
      }),
      teamFee: r.one.teamFee({
        from: [
          r.studentFee.orgid,
          r.studentFee.teamid,
          r.studentFee.academicYear,
        ],
        to: [r.teamFee.orgid, r.teamFee.teamid, r.teamFee.academicYear],
        optional: false,
      }),
    },
    feePayment: {
      student: r.one.user({
        from: r.feePayment.userid,
        to: r.user.id,
        alias: "fee_payment_student",
        optional: false,
      }),
      collector: r.one.user({
        from: r.feePayment.receivedBy,
        to: r.user.id,
        alias: "fee_payment_collector",
        optional: false,
      }),
      org: r.one.org({
        from: r.feePayment.orgid,
        to: r.org.id,
        optional: false,
      }),
    },
  }),
);
