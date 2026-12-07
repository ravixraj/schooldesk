export const HTTPStatus = {
  OK: 200,
  CREATED: 201,
  BAD_REQUEST: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  UNSUPPORTED_MEDIA_TYPE: 415,
  UNPROCESSABLE_ENTITY: 422,
  TOO_MANY_REQUESTS: 429,

  INTERNAL_SERVER_ERROR: 500,
} as const;

export function ok<T>(data: T): { success: true; data: T } {
  return { success: true, data };
}

export const USER_ROLE = {
  ADMIN: "ADMIN",
  STUDENT: "STUDENT",
  TEACHER: "TEACHER",
  PRINCIPAL: "PRINCIPAL",
} as const;

export type UserRole = (typeof USER_ROLE)[keyof typeof USER_ROLE];

export const GENDER = {
  MALE: "MALE",
  FEMALE: "FEMALE",
  OTHER: "OTHER",
} as const;

export const BG = {
  "A+": "A+",
  "A-": "A-",
  "B+": "B+",
  "B-": "B-",
  "AB+": "AB+",
  "AB-": "AB-",
  "O+": "O+",
  "O-": "O-",
} as const;

export const ATTENDANCE_STATUSES = {
  PRESENT: "PRESENT",
  ABSENT: "ABSENT",
  LEAVE: "LEAVE",
} as const;

export const LEAVE_STATUSES = {
  PENDING: "PENDING",
  APPROVED: "APPROVED",
  REJECTED: "REJECTED",
} as const;

export const FEE_STATUSES = {
  UNPAID: "UNPAID",
  PARTIAL: "PARTIAL",
  PAID: "PAID",
} as const;

export type FeeStatus = (typeof FEE_STATUSES)[keyof typeof FEE_STATUSES];

export const PAYMENT_METHODS = {
  CASH: "CASH",
  UPI: "UPI",
  BANK: "BANK",
  CHEQUE: "CHEQUE",
} as const;

const SCHOOL_TIME_ZONE = "Asia/Kolkata";
export function schoolDate(
  now: Temporal.ZonedDateTime = Temporal.Now.zonedDateTimeISO(SCHOOL_TIME_ZONE),
): string {
  return now.withTimeZone(SCHOOL_TIME_ZONE).toPlainDate().toString();
}
