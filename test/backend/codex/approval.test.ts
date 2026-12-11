import { describe, expect, it } from "vitest";
import {
  buildApprovalResponse,
  parseApprovalRequest,
} from "../../../src/backend/codex/approval.js";

const identifiers = {
  threadId: "thread-1",
  turnId: "turn-1",
  itemId: "item-1",
};

describe("Codex approval protocol", () => {
  it("retains request identity and distinguishes network command approvals", () => {
    const request = parseApprovalRequest(
      7,
      "item/commandExecution/requestApproval",
      {
        ...identifiers,
        command: null,
        cwd: "C:\\Project",
        networkApprovalContext: { host: "example.com", protocol: "https" },
      },
    );
    expect(request).toMatchObject({
      requestId: 7,
      kind: "command",
      threadId: "thread-1",
      networkApprovalContext: { host: "example.com", protocol: "https" },
    });
    expect(
      buildApprovalResponse(request!, { kind: "command", decision: "decline" }),
    ).toEqual({
      decision: "decline",
    });
  });

  it("maps explicit file approval choices and rejects mismatched choices", () => {
    const request = parseApprovalRequest(
      "req-2",
      "item/fileChange/requestApproval",
      {
        ...identifiers,
        grantRoot: "C:\\Project",
      },
    );
    expect(request).toMatchObject({
      kind: "fileChange",
      grantRoot: "C:\\Project",
    });
    expect(
      buildApprovalResponse(request!, {
        kind: "fileChange",
        decision: "accept",
      }),
    ).toEqual({
      decision: "accept",
    });
    expect(() =>
      buildApprovalResponse(request!, { kind: "command", decision: "accept" }),
    ).toThrow("does not match");
  });

  it("withholds permissions unless an explicit requested grant is chosen", () => {
    const request = parseApprovalRequest(
      3,
      "item/permissions/requestApproval",
      {
        ...identifiers,
        cwd: "C:\\Project",
        permissions: {
          network: { enabled: true },
          fileSystem: null,
        },
      },
    );
    expect(request).toMatchObject({ kind: "permissions" });
    expect(
      buildApprovalResponse(request!, { kind: "permissions", grant: "none" }),
    ).toEqual({
      permissions: {},
      scope: "turn",
    });
    expect(
      buildApprovalResponse(request!, {
        kind: "permissions",
        grant: "requested",
        scope: "session",
      }),
    ).toEqual({
      permissions: { network: { enabled: true } },
      scope: "session",
    });
  });

  it("fails closed for malformed requests, unknown decisions, and unrelated methods", () => {
    expect(
      parseApprovalRequest(1, "item/tool/requestUserInput", {}),
    ).toBeNull();
    expect(() =>
      parseApprovalRequest(1, "item/fileChange/requestApproval", {
        threadId: "thread-1",
      }),
    ).toThrow("turnId");
    const request = parseApprovalRequest(
      1,
      "item/fileChange/requestApproval",
      identifiers,
    )!;
    expect(() =>
      buildApprovalResponse(request, {
        kind: "fileChange",
        decision: "approve",
      } as never),
    ).toThrow("Invalid approval decision");
    expect(() => buildApprovalResponse(request, undefined as never)).toThrow(
      "does not match",
    );
  });
});
