import { z } from "zod";
import {
  ATTENDANCE_STATUSES,
  BG,
  FEE_STATUSES,
  GENDER,
  LEAVE_STATUSES,
  PAYMENT_METHODS,
  USER_ROLE,
  schoolDate,
} from "#const";

const uuidSchema = (message: string) => z.uuid({ error: message });

const nameSchema = (message: string) =>
  z
    .string({
      error: (issue) =>
        issue.input === undefined || issue.input === null || issue.input === ""
          ? "Name is required"
          : message,
    })
    .trim()
    .max(50, "Name must be at most 50 characters long");

const emailSchema = z
  .string({
    error: (issue) =>
      issue.input === undefined || issue.input === null || issue.input === ""
        ? "Email is required"
        : "Enter a valid email address",
  })
  .trim()
  .max(254, "Email must be at most 254 characters long")
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

const dateSchema = z.iso.date("Date must be a valid date in YYYY-MM-DD format");

// User schemas
const profileSchema = z.object({
  name: nameSchema("Enter a valid name"),
  email: emailSchema,
  avatar: z.preprocess(
    (value) => (value instanceof File && value.size === 0 ? undefined : value),
    z
      .instanceof(File, { error: "Avatar must be an uploaded file" })
      .refine((file) => file.size <= 100 * 1024, {
        error: "Avatar must be at most 100 KB",
      })
      .refine((file) => file.type === "image/webp", {
        error: "Avatar must be a WebP image",
      })
      .optional(),
  ),
  gender: z.enum(GENDER, "Gender must be MALE, FEMALE, or OTHER"),
  bg: z.enum(BG, "Invalid blood group"),
  dob: z.iso
    .date("Date of birth must be a valid YYYY-MM-DD date")
    .refine(
      (date) => Temporal.PlainDate.compare(date, schoolDate()) <= 0,
      "Date of birth cannot be in the future",
    ),
  address: z
    .string("Enter a valid address")
    .trim()
    .min(1, "Address is required")
    .max(1000, "Address must be at most 1000 characters long"),
});

export const createUserSchema = profileSchema
  .extend({
    password: z
      .string("Enter a valid password")
      .min(8, "Password must be at least 8 characters long")
      .max(50, "Password must be at most 50 characters long")
      .regex(
        /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[#?!@$%^&*-]).+$/,
        "Password must contain at least one uppercase letter, one lowercase letter, number and one special character.",
      ),
    role: z.enum(USER_ROLE, "Invalid role"),
    orgid: z.preprocess(
      (value) => (value === "" ? null : value),
      uuidSchema("Invalid school id").nullish(),
    ),
  })
  .refine(({ role, orgid }) => role === USER_ROLE.ADMIN || orgid != null, {
    // An admin's orgid is ignored and stored as null by the route.
    error: "Non-admin users must belong to a school",
    path: ["orgid"],
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string("Enter a valid password")
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters long"),
});

// Org & team schemas

export const orgSchema = z.object({
  name: nameSchema("Enter a valid name"),
  metadata: z
    .string("Metadata must be text")
    .trim()
    .min(1, "Metadata is required")
    .max(500, "Metadata must be at most 500 characters long"),
});

export const deleteOrgSchema = z.object({
  orgid: uuidSchema("Invalid school id"),
});

export const createTeamSchema = z.object({
  orgid: uuidSchema("Invalid school id"),
  leaderid: uuidSchema("Invalid leader id"),
  name: nameSchema("Enter a valid name"),
});

export const updateTeamSchema = z
  .object({
    orgid: uuidSchema("Invalid school id"),
    teamid: uuidSchema("Invalid team id"),
    name: nameSchema("Enter a valid name").optional(),
    leaderid: uuidSchema("Invalid leader id").optional(),
  })
  .refine(
    ({ name, leaderid }) => name !== undefined || leaderid !== undefined,
    { error: "At least one of name or leaderid is required" },
  );

export const addTeamMemberSchema = z.object({
  orgid: uuidSchema("Invalid school id"),
  teamid: uuidSchema("Invalid team id"),
  userid: uuidSchema("Invalid user id"),
});

export const deleteTeamMemberSchema = addTeamMemberSchema.pick({
  orgid: true,
  teamid: true,
  userid: true,
});

export const createTeamFeeSchema = z.object({
  orgid: uuidSchema("Invalid school id"),
  teamid: uuidSchema("Invalid team id"),
  academicYear: dateSchema.refine((date) => date.slice(5) === "04-01", {
    error: "Academic year must start on April 1 (YYYY-04-01)",
  }),
  monthlyAmount: z
    .number("Monthly amount must be a number")
    .int("Monthly amount must be an integer")
    .min(0, "Monthly amount cannot be negative")
    .max(10_000_000, "Monthly amount is too large"),
});

// Attendance schemas

export const markAttendanceSchema = z.object({
  teamid: uuidSchema("Invalid team id"),
  date: dateSchema
    .refine((date) => date <= schoolDate(), {
      error: "Attendance cannot be marked for a future date",
    })
    .refine((date) => date.slice(5, 7) !== "06", {
      error: "Attendance is not allowed in June",
    }),
  records: z
    .array(
      z.object({
        userid: uuidSchema("Invalid user id"),
        status: z.enum(ATTENDANCE_STATUSES, "Invalid attendance status"),
      }),
      "Records must be an array",
    )
    .min(1, "At least one attendance record is required")
    .max(200, "Cannot mark more than 200 users at once")
    .refine(
      (records) =>
        new Set(records.map((record) => record.userid)).size === records.length,
      { error: "Each user can appear only once in the records" },
    ),
});

export const teamMemberQuerySchema = z.object({
  date: dateSchema.optional(),
});

export const teamAttendanceQuerySchema = z.object({
  teamid: uuidSchema("Choose a valid team"),
  date: dateSchema.optional(),
});

export const attendanceQuerySchema = z
  .object({
    summary: z
      .enum(["true", "false"], "Summary must be true or false")
      .default("true"),
    from: dateSchema.optional(),
    to: dateSchema.optional(),
    limit: z.coerce
      .number("Limit must be a number")
      .int("Limit must be an integer")
      .min(1, "Limit must be at least 1")
      .max(366, "Limit must be at most 366")
      .default(31),
    offset: z.coerce
      .number("Offset must be a number")
      .int("Offset must be an integer")
      .min(0, "Offset must be 0 or greater")
      .default(0),
  })
  .refine((query) => !query.from || !query.to || query.from <= query.to, {
    error: "'from' must be on or before 'to'",
    path: ["from"],
  });

// Leave schemas

export const applyLeaveSchema = z
  .object({
    startDate: dateSchema,
    endDate: dateSchema,
    reason: z
      .string("Enter a valid reason")
      .trim()
      .min(1, "Reason is required")
      .max(1000, "Reason must be at most 1000 characters long"),
  })
  .refine(({ startDate, endDate }) => startDate <= endDate, {
    error: "End date must be on or after the start date",
    path: ["endDate"],
  })
  .refine(
    ({ startDate, endDate }) => {
      const year = Number(startDate.slice(0, 4));
      for (let y = year; y <= Number(endDate.slice(0, 4)); y++) {
        if (`${y}-06-01` <= endDate && `${y}-06-30` >= startDate) return false;
      }
      return true;
    },
    { error: "Leave cannot be applied for dates in June", path: ["startDate"] },
  )
  .refine(({ startDate }) => startDate >= schoolDate(), {
    error: "Leave cannot be applied for a past date",
    path: ["startDate"],
  });

export const leaveQuerySchema = z.object({
  status: z.enum(LEAVE_STATUSES, "Invalid leave status").optional(),
  limit: z.coerce
    .number("Limit must be a number")
    .int("Limit must be an integer")
    .min(1, "Limit must be at least 1")
    .max(100, "Limit must be at most 100")
    .default(50),
  offset: z.coerce
    .number("Offset must be a number")
    .int("Offset must be an integer")
    .min(0, "Offset must be 0 or greater")
    .default(0),
});

export const reviewLeaveSchema = z.object({
  leaveId: uuidSchema("Invalid leave id"),
  status: z.enum(
    [LEAVE_STATUSES.APPROVED, LEAVE_STATUSES.REJECTED],
    "Status must be APPROVED or REJECTED",
  ),
});

// Fee register schemas

const feeAcademicYearSchema = dateSchema.refine(
  (date) => date.slice(5) === "04-01",
  "Academic year must start on 1 April",
);

export const feeRegisterQuerySchema = z
  .object({
    academicYear: feeAcademicYearSchema,
    // Always the first day of the selected month, e.g. 2027-04-01.
    month: dateSchema
      .refine((date) => date.slice(8) === "01", {
        error: "Month must be the first day of the month",
      })
      .optional(),
    teamid: uuidSchema("Invalid class-section id").optional(),
    userid: uuidSchema("Invalid student id").optional(),
    status: z.enum(FEE_STATUSES, "Invalid fee status").optional(),
    limit: z.coerce
      .number("Limit must be a number")
      .int("Limit must be an integer")
      .min(1, "Limit must be at least 1")
      .max(200, "Limit must be at most 200")
      .default(50),
    offset: z.coerce
      .number("Offset must be a number")
      .int("Offset must be an integer")
      .min(0, "Offset must be 0 or greater")
      .default(0),
  })
  .refine(
    ({ academicYear, month }) =>
      !month ||
      (month >= academicYear &&
        month < `${Number(academicYear.slice(0, 4)) + 1}-04-01`),
    { error: "Month must fall within the academic year", path: ["month"] },
  );

export const feeRecordParamSchema = z.object({
  studentFeeId: uuidSchema("Invalid monthly fee id"),
});

export const updateFeeRecordSchema = z.object({
  paidAmount: z
    .number("Paid amount must be a number")
    .int("Paid amount must be a whole number of paise")
    .min(0, "Paid amount cannot be negative"),
  paymentAt: z.iso.datetime("Invalid payment time").optional(),
  paymentMethod: z.enum(PAYMENT_METHODS, "Invalid payment method").optional(),
});
