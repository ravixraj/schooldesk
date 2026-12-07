import { DrizzleQueryError } from "drizzle-orm";
import { HTTPException } from "hono/http-exception";
import { HTTPStatus } from "#const";

const getPgCode = (error: unknown): string | undefined => {
  const cause = error instanceof DrizzleQueryError ? error.cause : error;
  if (!cause || typeof cause !== "object" || !("code" in cause))
    return undefined;
  const code = (cause as { code?: unknown }).code;
  return typeof code === "string" ? code : undefined;
};

type ConstraintMessages = {
  conflict: string;
  foreignKey: string;
  notNull: string;
  fallback: string;
};

/**
 * Map Postgres constraint failures to client-friendly errors.
 * Expected HTTPExceptions (e.g. "not found") are passed through unchanged.
 */
const constraintDbError = (
  error: unknown,
  messages: ConstraintMessages,
): HTTPException => {
  switch (getPgCode(error)) {
    case "23505": // unique_violation
      return new HTTPException(HTTPStatus.CONFLICT, {
        message: messages.conflict,
      });
    case "23503": // foreign_key_violation
      return new HTTPException(HTTPStatus.BAD_REQUEST, {
        message: messages.foreignKey,
      });
    case "23502": // not_null_violation
      return new HTTPException(HTTPStatus.BAD_REQUEST, {
        message: messages.notNull,
      });
    default:
      return error instanceof HTTPException
        ? error
        : new HTTPException(HTTPStatus.INTERNAL_SERVER_ERROR, {
            message: messages.fallback,
          });
  }
};

export const teamDbError = (error: unknown): HTTPException =>
  constraintDbError(error, {
    conflict: "A team with this name already exists in this school",
    foreignKey:
      "Invalid school or leader. Choose a teacher from the selected school",
    notNull: "School, leader and name are required",
    fallback: "Failed to save team",
  });

export const teamMemberDbError = (error: unknown): HTTPException =>
  constraintDbError(error, {
    conflict: "User already belongs to a team",
    foreignKey: "Team and user must belong to the same school",
    notNull: "School, team and user are required",
    fallback: "Failed to save team member",
  });

export const teamFeeDbError = (error: unknown): HTTPException =>
  constraintDbError(error, {
    conflict: "Fees for this team and academic year already exist",
    foreignKey: "Team must belong to the selected school",
    notNull: "School, team, academic year and monthly amount are required",
    fallback: "Failed to save team fee",
  });
