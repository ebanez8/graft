export type ApprovalRequestId = number | string;

interface ApprovalBase {
  requestId: ApprovalRequestId;
  threadId: string;
  turnId: string;
  itemId: string;
  reason: string | null;
  rawParams: Record<string, unknown>;
}

export type ApprovalRequest =
  | (ApprovalBase & {
      kind: "command";
      command: string | null;
      cwd: string | null;
      networkApprovalContext: { host: string; protocol: string } | null;
    })
  | (ApprovalBase & { kind: "fileChange"; grantRoot: string | null })
  | (ApprovalBase & {
      kind: "permissions";
      cwd: string;
      requestedPermissions: Record<string, unknown>;
    });

export type ApprovalChoice =
  | {
      kind: "command" | "fileChange";
      decision: "accept" | "acceptForSession" | "decline" | "cancel";
    }
  | {
      kind: "permissions";
      grant: "requested";
      scope: "turn" | "session";
    }
  | { kind: "permissions"; grant: "none" };

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function requiredString(value: unknown, field: string): string {
  if (typeof value !== "string" || value.length === 0) {
    throw new Error(
      `Invalid approval request: ${field} must be a nonempty string`,
    );
  }
  return value;
}

function optionalString(value: unknown, field: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== "string") {
    throw new Error(`Invalid approval request: ${field} must be a string`);
  }
  return value;
}

/** Returns null only for methods that are not Codex approval requests. */
export function parseApprovalRequest(
  requestId: ApprovalRequestId,
  method: string,
  params: unknown,
): ApprovalRequest | null {
  const kind =
    method === "item/commandExecution/requestApproval"
      ? "command"
      : method === "item/fileChange/requestApproval"
        ? "fileChange"
        : method === "item/permissions/requestApproval"
          ? "permissions"
          : null;
  if (kind === null) return null;
  if (typeof requestId !== "number" && typeof requestId !== "string") {
    throw new Error("Invalid approval request ID");
  }
  if (!isObject(params)) throw new Error("Invalid approval request parameters");

  const base: ApprovalBase = {
    requestId,
    threadId: requiredString(params.threadId, "threadId"),
    turnId: requiredString(params.turnId, "turnId"),
    itemId: requiredString(params.itemId, "itemId"),
    reason: optionalString(params.reason, "reason"),
    rawParams: params,
  };

  if (kind === "command") {
    let networkApprovalContext: { host: string; protocol: string } | null =
      null;
    if (
      params.networkApprovalContext !== undefined &&
      params.networkApprovalContext !== null
    ) {
      if (!isObject(params.networkApprovalContext)) {
        throw new Error(
          "Invalid approval request: networkApprovalContext must be an object",
        );
      }
      networkApprovalContext = {
        host: requiredString(
          params.networkApprovalContext.host,
          "network host",
        ),
        protocol: requiredString(
          params.networkApprovalContext.protocol,
          "network protocol",
        ),
      };
    }
    return {
      ...base,
      kind,
      command: optionalString(params.command, "command"),
      cwd: optionalString(params.cwd, "cwd"),
      networkApprovalContext,
    };
  }
  if (kind === "fileChange") {
    return {
      ...base,
      kind,
      grantRoot: optionalString(params.grantRoot, "grantRoot"),
    };
  }
  if (!isObject(params.permissions)) {
    throw new Error("Invalid approval request: permissions must be an object");
  }
  return {
    ...base,
    kind,
    cwd: requiredString(params.cwd, "cwd"),
    requestedPermissions: params.permissions,
  };
}

/** Builds only responses supported by the installed Codex v2 approval schema. */
export function buildApprovalResponse(
  request: ApprovalRequest,
  choice: ApprovalChoice,
): Record<string, unknown> {
  if (!isObject(choice)) {
    throw new Error("Approval choice does not match the request");
  }

  if (request.kind === "permissions") {
    if (choice.kind !== "permissions") {
      throw new Error("Approval choice does not match the request");
    }
    if (choice.grant === "none") return { permissions: {}, scope: "turn" };
    if (
      choice.grant !== "requested" ||
      (choice.scope !== "turn" && choice.scope !== "session")
    ) {
      throw new Error("Invalid permission approval choice");
    }
    const permissions: Record<string, unknown> = {};
    const requested = request.requestedPermissions;
    if (isObject(requested.network)) permissions.network = requested.network;
    if (isObject(requested.fileSystem))
      permissions.fileSystem = requested.fileSystem;
    return { permissions, scope: choice.scope };
  }

  if (choice.kind !== request.kind) {
    throw new Error("Approval choice does not match the request");
  }

  if (
    choice.decision !== "accept" &&
    choice.decision !== "acceptForSession" &&
    choice.decision !== "decline" &&
    choice.decision !== "cancel"
  ) {
    throw new Error("Invalid approval decision");
  }
  return { decision: choice.decision };
}
