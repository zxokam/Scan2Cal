// @vitest-environment node
import http from "node:http";
import path from "node:path";
import readline from "node:readline";
import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const PLUGIN_PATH = path.resolve(__dirname, "../../executas/scan2cal-calendar/plugin.mjs");

interface RpcFrame {
  jsonrpc: "2.0";
  id?: string | number | null;
  method?: string;
  params?: Record<string, unknown>;
  result?: unknown;
  error?: { code: number; message: string; data?: Record<string, unknown> };
}

class PluginHarness {
  proc: ChildProcessWithoutNullStreams;
  pending = new Map<string | number, { resolve: (f: RpcFrame) => void; reject: (e: Error) => void }>();
  reverseHandler: (req: RpcFrame) => Promise<RpcFrame | null> | RpcFrame | null;
  stderrLogs: string[] = [];

  constructor(
    env: Record<string, string>,
    reverseHandler: (req: RpcFrame) => Promise<RpcFrame | null> | RpcFrame | null
  ) {
    this.reverseHandler = reverseHandler;
    this.proc = spawn(process.execPath, [PLUGIN_PATH], {
      env: { ...process.env, ...env },
      stdio: ["pipe", "pipe", "pipe"],
    });
    this.proc.stderr.on("data", (chunk) => this.stderrLogs.push(String(chunk)));
    const rl = readline.createInterface({ input: this.proc.stdout });
    rl.on("line", (line) => {
      const msg = JSON.parse(line) as RpcFrame;
      if (msg.method) {
        void Promise.resolve(this.reverseHandler(msg)).then((reply) => {
          if (reply) this.proc.stdin.write(JSON.stringify(reply) + "\n");
        });
        return;
      }
      const p = msg.id != null ? this.pending.get(msg.id) : undefined;
      if (p) {
        this.pending.delete(msg.id!);
        p.resolve(msg);
      }
    });
  }

  send(frame: RpcFrame): Promise<RpcFrame> {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        if (frame.id != null) this.pending.delete(frame.id);
        reject(new Error(`Timed out waiting for response to ${frame.method} (${frame.id})`));
      }, 10_000);
      this.pending.set(frame.id!, {
        resolve: (res) => {
          clearTimeout(timer);
          resolve(res);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.proc.stdin.write(JSON.stringify(frame) + "\n");
    });
  }

  close(): Promise<number | null> {
    return new Promise((resolve) => {
      this.proc.once("exit", (code) => resolve(code));
      this.proc.stdin.end();
    });
  }
}

describe("scan2cal-calendar Executa stdio v2 protocol", () => {
  let gcalServer: http.Server;
  let gcalBaseUrl = "";
  const createdPayloads: Record<string, unknown>[] = [];
  let force400Once = false;
  let force403Scope = false;

  beforeAll(async () => {
    gcalServer = http.createServer((req, res) => {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      const auth = req.headers.authorization || "";
      if (auth !== "Bearer tok-work-123" && auth !== "Bearer tok-default-456") {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Invalid Credentials" } }));
        return;
      }
      if (force403Scope) {
        res.writeHead(403, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ error: { message: "Request had insufficient authentication scopes." } }));
        return;
      }
      if (req.method === "GET" && url.pathname === "/users/me/calendarList") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            items: [
              { id: "primary", summary: "Zaid Classes", primary: true, accessRole: "owner" },
              { id: "exams@group.calendar.google.com", summary: "Exams", accessRole: "writer" },
            ],
          })
        );
        return;
      }
      if (req.method === "GET" && url.pathname.endsWith("/events")) {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(
          JSON.stringify({
            items: [
              {
                id: "existing-1",
                summary: "Already Scheduled",
                start: { dateTime: "2026-09-07T09:00:00+08:00" },
                status: "confirmed",
              },
            ],
          })
        );
        return;
      }
      if (req.method === "POST" && url.pathname.endsWith("/events")) {
        let body = "";
        req.on("data", (c) => (body += c));
        req.on("end", () => {
          const parsed = JSON.parse(body) as Record<string, unknown>;
          if (force400Once && parsed.colorId) {
            force400Once = false;
            res.writeHead(400, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: { message: "Invalid colorId" } }));
            return;
          }
          createdPayloads.push(parsed);
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(
            JSON.stringify({
              id: `gcal-${createdPayloads.length}`,
              htmlLink: `https://calendar.google.com/event?eid=${createdPayloads.length}`,
            })
          );
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => {
      gcalServer.listen(0, "127.0.0.1", () => {
        const addr = gcalServer.address() as { port: number };
        gcalBaseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  afterAll(async () => {
    await new Promise<void>((resolve) => gcalServer.close(() => resolve()));
  });

  it("handles v2 handshake, describe manifest, multi-account Google sync, vision agent/complete, ICS export, and clean EOF exit", async () => {
    const reverseCalls: RpcFrame[] = [];
    const apsKv = new Map<string, unknown>();

    const harness = new PluginHarness(
      { SCAN2CAL_GCAL_API_BASE: gcalBaseUrl },
      (req) => {
        reverseCalls.push(req);
        if (req.method === "credentials/listAccounts") {
          return {
            jsonrpc: "2.0",
            id: req.id,
            result: {
              accounts: [
                { account_id: "acc-default", email: "zaid@gmail.com", is_default: true, status: "active" },
                { account_id: "acc-work", email: "zaid@uni.edu.my", is_default: false, status: "active" },
              ],
            },
          };
        }
        if (req.method === "credentials/getToken") {
          const accountId = (req.params?.account_id as string) || "acc-default";
          const access_token = accountId === "acc-work" ? "tok-work-123" : "tok-default-456";
          return {
            jsonrpc: "2.0",
            id: req.id,
            result: { access_token, account_id: accountId, expires_at: "2026-12-31T00:00:00Z" },
          };
        }
        if (req.method === "storage/get") {
          const key = String(req.params?.key);
          const exists = apsKv.has(key);
          return {
            jsonrpc: "2.0",
            id: req.id,
            result: { exists, value: exists ? apsKv.get(key) : null, etag: exists ? "e1" : null },
          };
        }
        if (req.method === "storage/set") {
          apsKv.set(String(req.params?.key), req.params?.value);
          return { jsonrpc: "2.0", id: req.id, result: { etag: "e2", size_bytes: 120 } };
        }
        if (req.method === "agent/complete") {
          return {
            jsonrpc: "2.0",
            id: req.id,
            result: {
              role: "assistant",
              model: "gemini-2.5-flash",
              stopReason: "endTurn",
              content: {
                type: "text",
                text: JSON.stringify({
                  language: "ms",
                  documentType: "university-timetable",
                  events: [
                    {
                      title: "Sistem Pangkalan Data",
                      subjectCode: "CSC3401",
                      date: null,
                      startTime: "8.30 pagi",
                      endTime: "10.30 pagi",
                      location: "DK2",
                      category: "class",
                      recurrence: { freq: "weekly", byDay: ["Isnin"], until: null, excludedDates: [] },
                    },
                  ],
                }),
              },
            },
          };
        }
        return { jsonrpc: "2.0", id: req.id, error: { code: -32601, message: `Unhandled ${req.method}` } };
      }
    );

    // 1. initialize v2
    const initResp = await harness.send({
      jsonrpc: "2.0",
      id: 0,
      method: "initialize",
      params: { protocolVersion: "2.0" },
    });
    expect((initResp.result as { protocolVersion: string }).protocolVersion).toBe("2.0");

    // 2. describe — direct manifest shape with `parameters` (never `input_schema`) and canonical GOOGLE_ACCESS_TOKEN
    const descResp = await harness.send({ jsonrpc: "2.0", id: 1, method: "describe" });
    const manifest = descResp.result as {
      name: string;
      credentials: { name: string; sensitive: boolean }[];
      tools: { name: string; multi_account?: boolean; parameters: unknown[]; input_schema?: unknown }[];
    };
    expect(manifest.name).toBe("scan2cal-calendar");
    expect(manifest.credentials[0].name).toBe("GOOGLE_ACCESS_TOKEN");
    expect(manifest.credentials[0].sensitive).toBe(true);
    for (const tool of manifest.tools) {
      expect(Array.isArray(tool.parameters)).toBe(true);
      expect(tool.input_schema).toBeUndefined();
    }
    expect(manifest.tools.find((t) => t.name === "list_calendars")?.multi_account).toBe(true);
    expect(manifest.tools.find((t) => t.name === "sync_events")?.multi_account).toBe(true);

    // 3. health
    const healthResp = await harness.send({ jsonrpc: "2.0", id: 2, method: "health" });
    expect((healthResp.result as { status: string }).status).toBe("ready");

    // 4. list_accounts (checks invoke_id correlation)
    const accResp = await harness.send({
      jsonrpc: "2.0",
      id: 3,
      method: "invoke",
      params: { tool: "list_accounts", arguments: {}, context: { invoke_id: "inv-accounts-1" } },
    });
    const accResult = accResp.result as { success: boolean; data: { accounts: { email: string }[] } };
    expect(accResult.success).toBe(true);
    expect(accResult.data.accounts.map((a) => a.email)).toEqual(["zaid@gmail.com", "zaid@uni.edu.my"]);
    expect(reverseCalls.find((c) => c.method === "credentials/listAccounts")?.params?.context).toEqual({
      invoke_id: "inv-accounts-1",
    });

    // 5. list_calendars resolving email -> account_id -> token -> Google Calendar v3
    const calResp = await harness.send({
      jsonrpc: "2.0",
      id: 4,
      method: "invoke",
      params: {
        tool: "list_calendars",
        arguments: { account: "zaid@uni.edu.my" },
        context: { invoke_id: "inv-cals-2" },
      },
    });
    const calResult = calResp.result as {
      success: boolean;
      data: { accountId: string; calendars: { id: string; summary: string }[] };
    };
    expect(calResult.success).toBe(true);
    expect(calResult.data.accountId).toBe("acc-work");
    expect(calResult.data.calendars[0].summary).toBe("Zaid Classes");

    // 6. sync_events (duplicate skipped, 400 colorId fallback retry succeeds, APS history saved)
    force400Once = true;
    const syncResp = await harness.send({
      jsonrpc: "2.0",
      id: 5,
      method: "invoke",
      params: {
        tool: "sync_events",
        arguments: {
          account: "acc-work",
          calendar_id: "primary",
          timezone: "Asia/Kuala_Lumpur",
          events: [
            {
              id: "dup-1",
              title: "Already Scheduled",
              date: "2026-09-07",
              startTime: "09:00",
              endTime: "10:00",
              category: "class",
              reminders: [],
              uncertainFields: [],
              selected: true,
            },
            {
              id: "new-1",
              title: "HCI Lecture",
              date: "2026-09-07",
              startTime: "14:00",
              endTime: "16:00",
              location: "FSTM Lab 3",
              colorId: "peacock",
              category: "class",
              reminders: [{ minutes: 30, method: "notification" }],
              recurrence: { freq: "weekly", byDay: [1], until: "2026-12-14", excludedDates: ["2026-10-19"] },
              uncertainFields: [],
              selected: true,
            },
          ],
        },
        context: { invoke_id: "inv-sync-3" },
      },
    });
    const syncResult = syncResp.result as {
      success: boolean;
      data: { results: { eventId: string; status: string; calendarLink?: string }[] };
    };
    expect(syncResult.success).toBe(true);
    expect(syncResult.data.results).toEqual([
      expect.objectContaining({ eventId: "dup-1", status: "duplicate" }),
      expect.objectContaining({ eventId: "new-1", status: "success", calendarLink: expect.stringContaining("calendar.google.com") }),
    ]);
    expect(createdPayloads).toHaveLength(1);
    expect(createdPayloads[0].recurrence).toEqual([
      "RRULE:FREQ=WEEKLY;UNTIL=20261214T235959Z;BYDAY=MO",
      "EXDATE;VALUE=DATE:20261019",
    ]);
    expect(apsKv.has("scan_history")).toBe(true);

    // 7. Missing Calendar scope surfaces clear Anna Authorizations hint
    force403Scope = true;
    const scopeResp = await harness.send({
      jsonrpc: "2.0",
      id: 6,
      method: "invoke",
      params: { tool: "list_calendars", arguments: {}, context: { invoke_id: "inv-scope-4" } },
    });
    force403Scope = false;
    expect((scopeResp.result as { success: boolean; error: string }).success).toBe(false);
    expect((scopeResp.result as { error: string }).error).toContain("Settings → Authorizations → Google");

    // 8. scan_schedule uses agent/complete with MCP image blocks & parses Malaysian timetable
    const scanResp = await harness.send({
      jsonrpc: "2.0",
      id: 7,
      method: "invoke",
      params: {
        tool: "scan_schedule",
        arguments: {
          image_urls: ["https://example.com/timetable.png"],
          language: "ms",
          timezone: "Asia/Kuala_Lumpur",
        },
        context: { invoke_id: "inv-scan-5" },
      },
    });
    const scanResult = scanResp.result as {
      success: boolean;
      data: { events: { title: string; startTime: string; endTime: string; recurrence: { byDay: number[] } }[] };
    };
    expect(scanResult.success).toBe(true);
    expect(scanResult.data.events[0]).toMatchObject({
      title: "Sistem Pangkalan Data",
      startTime: "08:30",
      endTime: "10:30",
      recurrence: { freq: "weekly", byDay: [1], until: null },
    });

    // 9. export_ics
    const icsResp = await harness.send({
      jsonrpc: "2.0",
      id: 8,
      method: "invoke",
      params: {
        tool: "export_ics",
        arguments: {
          timezone: "Asia/Kuala_Lumpur",
          events: [{ id: "e1", title: "Final Exam", date: "2026-12-20", startTime: "09:00", endTime: "11:00", selected: true }],
        },
      },
    });
    const icsData = (icsResp.result as { success: boolean; data: { ics: string; count: number } }).data;
    expect(icsData.count).toBe(1);
    expect(icsData.ics).toContain("BEGIN:VCALENDAR");
    expect(icsData.ics).toContain("SUMMARY:Final Exam");

    // 10. Clean exit on stdin EOF (long-running contract)
    const exitCode = await harness.close();
    expect(exitCode).toBe(0);
  });
});
