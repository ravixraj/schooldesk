import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import type { ApplyGlobalResponse } from "hono/client";
import type {
  ClientErrorStatusCode,
  ServerErrorStatusCode,
} from "hono/utils/http-status";

// routes
import authRouter from "#routes/auth";
import adminRouter from "#routes/admin";
import attendanceRouter from "#routes/attendance";
import leaveRouter from "#routes/leave";
import teamRouter from "#routes/team";
import feesRouter from "#routes/fees";
import { HTTPStatus } from "./const";

// mw
import type { AuthEnv } from "#middleware/auth";
import { dbMiddleware } from "#middleware/db";
import { cors } from "hono/cors";
import { secureHeaders } from "hono/secure-headers";

const app = new Hono<AuthEnv>()
  .use(
    "*",
    cors({
      origin: (_, c) => c.env.CLIENT_URL,
      credentials: true,
      allowHeaders: ["Content-Type", "Authorization"],
      allowMethods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      exposeHeaders: ["Content-Length"],
      maxAge: 86400,
    }),
  )
  .use(
    secureHeaders({
      xFrameOptions: "DENY",
      xContentTypeOptions: "nosniff",
      strictTransportSecurity: "max-age=31536000; includeSubDomains",
    }),
  )
  .notFound((c) =>
    c.json(
      {
        success: false,
        message: "The requested route was not found",
        details: null,
      },
      HTTPStatus.NOT_FOUND,
    ),
  )
  .onError((c) => {
    const err = c.error;
    const isHttp = err instanceof HTTPException;
    const status = isHttp ? err.status : HTTPStatus.INTERNAL_SERVER_ERROR;
    const details: unknown[] | null =
      isHttp && Array.isArray(err.cause) ? err.cause : null;

    console.error(
      JSON.stringify({
        message: "request_failed",
        method: c.req.method,
        path: c.req.path,
        status,
        error: err instanceof Error ? err.message : String(err),
      }),
    );

    return c.json(
      {
        success: false,
        message: isHttp ? err.message : "Internal Server Error",
        details,
      },
      status,
    );
  })
  .basePath("/api")
  .use(dbMiddleware)
  .route("/auth", authRouter)
  .route("/admin", adminRouter)
  .route("/team", teamRouter)
  .route("/leave", leaveRouter)
  .route("/attendance", attendanceRouter)
  .route("/fees", feesRouter);

export type AppType = ApplyGlobalResponse<
  typeof app,
  {
    [Status in ClientErrorStatusCode | ServerErrorStatusCode]: {
      json: {
        success: false;
        message: string;
        details?: unknown;
      };
    };
  }
>;

export default app;
