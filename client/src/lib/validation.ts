import { z } from "zod";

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
      issue.input === undefined || issue.input === null
        ? "Email is required"
        : "Enter a valid email address",
  })
  .trim()
  .min(1, "Email is required")
  .max(254, "Email must be at most 254 characters long")
  .toLowerCase()
  .pipe(z.email("Enter a valid email address"));

let serverDate: string | null = null;

export function setAuthoritativeDate(date: string) {
  serverDate = date || null;
}

export const schoolDate = () => {
  if (serverDate) return serverDate;

  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const get = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
};

export const loginSchema = z.object({
  email: emailSchema,
  password: z
    .string("Enter a valid password")
    .min(1, "Password is required")
    .max(128, "Password must be at most 128 characters long"),
});

export const orgSchema = z.object({
  name: nameSchema("Enter a valid name"),
  metadata: z
    .string("Metadata must be text")
    .trim()
    .min(1, "Metadata is required")
    .max(500, "Metadata must be at most 500 characters long"),
});

export const deleteOrgSchema = z.object({
  orgid: uuidSchema("Invalid org id"),
});

export const createUserSchema = z
  .object({
    name: nameSchema("Enter a valid name"),
    email: emailSchema,
    password: z
      .string("Enter a valid password")
      .min(8, "Password must be at least 8 characters long")
      .max(50, "Password must be at most 50 characters long")
      .regex(
        /^(?=.*[A-Z])(?=.*[a-z])(?=.*[0-9])(?=.*[#?!@$%^&*-]).+$/,
        "Password must contain at least one uppercase letter, one lowercase letter, number and one special character.",
      ),
    role: z.enum(["STUDENT", "TEACHER", "PRINCIPAL", "ADMIN"], "Invalid role"),
    // An admin's orgid is ignored and stored as null by the API.
    orgid: z.union([z.literal(""), uuidSchema("Invalid org id"), z.null()]),
    gender: z.enum(
      ["MALE", "FEMALE", "OTHER"],
      "Gender must be MALE, FEMALE, or OTHER",
    ),
    bg: z.enum(
      ["A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"],
      "Invalid blood group",
    ),
    dob: z.iso
      .date("Date of birth must be a valid YYYY-MM-DD date")
      .refine(
        (date) => date <= schoolDate(),
        "Date of birth cannot be in the future",
      ),
    address: z
      .string("Enter a valid address")
      .trim()
      .min(1, "Address is required")
      .max(1000, "Address must be at most 1000 characters long"),
    avatar: z.preprocess(
      (value) =>
        value instanceof File && value.size === 0 ? undefined : value,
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
  })
  .refine(({ role, orgid }) => role === "ADMIN" || !!orgid, {
    error: "Non-admin users must belong to an org",
    path: ["orgid"],
  });

export const createTeamSchema = z.object({
  orgid: uuidSchema("Invalid org id"),
  leaderid: uuidSchema("Invalid leader id"),
  name: nameSchema("Enter a valid name"),
});

export const updateTeamSchema = z
  .object({
    orgid: uuidSchema("Invalid org id"),
    teamid: uuidSchema("Invalid team id"),
    name: nameSchema("Enter a valid name").optional(),
    leaderid: uuidSchema("Invalid leader id").optional(),
  })
  .refine(
    ({ name, leaderid }) => name !== undefined || leaderid !== undefined,
    {
      error: "At least one of name or leaderid is required",
    },
  );

export const createTeamFeeSchema = z.object({
  orgid: uuidSchema("Invalid school id"),
  teamid: uuidSchema("Invalid team id"),
  academicYear: z.iso
    .date("Academic year must be a valid date")
    .refine((date) => date.slice(5) === "04-01", {
      error: "Academic year must start on April 1 (YYYY-04-01)",
    }),
  monthlyAmount: z
    .number("Monthly amount must be a number")
    .int("Monthly amount must be an integer")
    .min(0, "Monthly amount cannot be negative")
    .max(10_000_000, "Monthly amount is too large"),
});

export const addTeamMemberSchema = z.object({
  orgid: uuidSchema("Invalid school id"),
  teamid: uuidSchema("Invalid team id"),
  userid: uuidSchema("Invalid user id"),
});

export const deleteTeamMemberSchema = z.object({
  teamid: uuidSchema("Invalid team id"),
  userid: uuidSchema("Invalid user id"),
  orgid: uuidSchema("Invalid school id"),
});

export const markAttendanceDateSchema = z.iso
  .date("Attendance date must be a valid YYYY-MM-DD date")
  .refine((date) => date <= schoolDate(), {
    error: "Attendance cannot be marked for a future date",
  })
  .refine((date) => date.slice(5, 7) !== "06", {
    error: "Attendance is not allowed in June",
  });

export const applyLeaveSchema = z
  .object({
    startDate: z.iso.date(
      "Start date must be a valid date in YYYY-MM-DD format",
    ),
    endDate: z.iso.date("End date must be a valid date in YYYY-MM-DD format"),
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
      const firstYear = Number(startDate.slice(0, 4));
      for (let year = firstYear; year <= Number(endDate.slice(0, 4)); year++) {
        if (`${year}-06-01` <= endDate && `${year}-06-30` >= startDate)
          return false;
      }
      return true;
    },
    { error: "Leave cannot be applied for dates in June", path: ["startDate"] },
  )
  .refine(({ startDate }) => startDate >= schoolDate(), {
    error: "Leave cannot be applied for a past date",
    path: ["startDate"],
  });

export const leaveStatuses = ["PENDING", "APPROVED", "REJECTED"] as const;

export const leaveQuerySchema = z.object({
  status: z.enum(leaveStatuses, "Invalid leave status").optional(),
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

// Fee register schemas

const feeDateSchema = z.iso.date("Date must be a valid YYYY-MM-DD date");

export const feeAcademicYearSchema = feeDateSchema.refine(
  (date) => date.slice(5) === "04-01",
  "Academic year must start on 1 April",
);

export const updateFeeRecordFormSchema = z.object({
  paidAmount: z
    .number("Enter a valid paid amount")
    .int("Amount must be a whole number of paise")
    .min(0, "Paid amount cannot be negative"),
  paymentAt: z.iso.datetime().optional(),
  paymentMethod: z.enum(
    ["CASH", "UPI", "BANK", "CHEQUE"],
    "Invalid payment method",
  ),
});
