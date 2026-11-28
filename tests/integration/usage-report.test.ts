// The officer's usage dashboard (PR 7.2, D22) against a database built from the real migrations.
// Events belong to no demo world, so the report counts the whole site and never joins to profiles.
// Each test uses its own year as "now" so the counts of one test never reach another; events are
// written straight into the table with a chosen time. All data is synthetic.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@/generated/prisma/client";
import type { Role } from "@/generated/prisma/enums";
import { createPrismaClient } from "@/lib/db";
import { hashSession, recordUsage } from "@/lib/usage";
import { usageReport } from "@/lib/usage-report";
import type { ThrowawayDatabase } from "../../scripts/lib/throwaway-db";
import { migratedDatabase } from "./helpers/db";
import { visitor as makeVisitor } from "./helpers/demo-world";

let db: ThrowawayDatabase;
let prisma: PrismaClient;

beforeAll(async () => {
  db = await migratedDatabase();
  prisma = createPrismaClient(db.url);
});

afterAll(async () => {
  await prisma?.$disconnect();
  await db?.drop();
});

/** Writes one event at an exact moment. */
async function event(at: string, route: string, role: Role | null = "STUDENT", name = "page_view"): Promise<void> {
  await db.client.query(
    "insert into usage_event (at, event_name, role, route, session_hash) values ($1, $2, $3, $4, $5)",
    [at, name, role, route, hashSession("synthetic-session")],
  );
}

describe("the usage report", () => {
  it("is for officers only", async () => {
    const v = await makeVisitor(prisma);
    expect(await usageReport(prisma, v.OFFICER)).not.toBeNull();
    expect(await usageReport(prisma, v.STUDENT)).toBeNull();
    expect(await usageReport(prisma, v.RECRUITER)).toBeNull();
  });

  it("counts the whole site: any officer sees the same numbers, whatever world the events came from", async () => {
    const now = new Date("2031-06-15T10:00:00Z");
    const a = await makeVisitor(prisma);
    const b = await makeVisitor(prisma);
    await event("2031-06-15T05:00:00Z", "/student", "STUDENT");
    await event("2031-06-14T05:00:00Z", "/officer", "OFFICER");
    await event("2031-06-14T06:00:00Z", "/", null);
    const forA = await usageReport(prisma, a.OFFICER, now);
    const forB = await usageReport(prisma, b.OFFICER, now);
    expect(forA?.total).toBe(3);
    expect(forB).toEqual(forA);
  });

  it("does not depend on any profile: events of visitors who made no profile still count", async () => {
    const now = new Date("2032-06-15T10:00:00Z");
    const v = await makeVisitor(prisma);
    await event("2032-06-15T05:00:00Z", "/benchmarks", null);
    const report = await usageReport(prisma, v.OFFICER, now);
    expect(report?.byRole.find((r) => r.role === null)?.events).toBe(1);
  });

  it("covers the last 30 India days: the first day's midnight is in, the moment before it is out", async () => {
    const now = new Date("2033-06-15T10:00:00Z"); // 15:30 in India, 15 June
    const v = await makeVisitor(prisma);
    // 30 days ending 15 June start on 17 May; its midnight in India is 16 May 18:30 UTC.
    await event("2033-05-16T18:29:59.999Z", "/student"); // last moment of 16 May: outside
    await event("2033-05-16T18:30:00.000Z", "/student"); // first moment of 17 May: inside
    await event("2033-06-15T18:29:59.999Z", "/student"); // last moment of 15 June: inside
    await event("2033-06-15T18:30:00.000Z", "/student"); // 16 June: outside
    const report = await usageReport(prisma, v.OFFICER, now);
    expect(report?.total).toBe(2);
    expect(report?.byDay.at(-1)).toEqual({ day: "2033-05-17", events: 1 });
    expect(report?.byDay[0]).toEqual({ day: "2033-06-15", events: 1 });
  });

  it("puts an event in the India day it happened in, not the UTC day", async () => {
    const now = new Date("2034-06-15T10:00:00Z");
    const v = await makeVisitor(prisma);
    await event("2034-06-13T19:00:00Z", "/student"); // 00:30 on 14 June in India
    await event("2034-06-14T17:00:00Z", "/student"); // 22:30 on 14 June in India
    const report = await usageReport(prisma, v.OFFICER, now);
    expect(report?.byDay.find((d) => d.day === "2034-06-14")?.events).toBe(2);
    expect(report?.byDay.find((d) => d.day === "2034-06-13")?.events).toBe(0);
    expect(report?.byDay.find((d) => d.day === "2034-06-15")?.events).toBe(0);
  });

  it("shows 30 days with 0 on quiet ones, and the days, roles and routes all add up to the total", async () => {
    const now = new Date("2035-06-15T10:00:00Z");
    const v = await makeVisitor(prisma);
    await event("2035-06-15T05:00:00Z", "/student", "STUDENT");
    await event("2035-06-15T05:01:00Z", "/student", "STUDENT", "apply");
    await event("2035-06-10T05:00:00Z", "/officer/reports", "OFFICER");
    await event("2035-06-01T05:00:00Z", "/", null);
    const report = await usageReport(prisma, v.OFFICER, now);
    expect(report?.byDay).toHaveLength(30);
    expect(report?.byDay.filter((d) => d.events === 0)).toHaveLength(27);
    expect(report?.total).toBe(4);
    expect(report?.byDay.reduce((s, d) => s + d.events, 0)).toBe(4);
    expect(report?.byRole.reduce((s, r) => s + r.events, 0)).toBe(4);
    expect(report?.byRole.find((r) => r.role === "STUDENT")?.events).toBe(2);
    expect(report?.topRoutes[0]).toEqual({ route: "/student", events: 2 });
  });

  it("keeps ten routes, most events first, with ties in route order", async () => {
    const now = new Date("2036-06-15T10:00:00Z");
    const v = await makeVisitor(prisma);
    for (let i = 0; i < 12; i++) await event("2036-06-15T05:00:00Z", `/route-${String(i).padStart(2, "0")}`);
    await event("2036-06-14T05:00:00Z", "/student");
    await event("2036-06-14T05:00:00Z", "/student");
    const report = await usageReport(prisma, v.OFFICER, now);
    expect(report?.topRoutes).toHaveLength(10);
    expect(report?.topRoutes[0]).toEqual({ route: "/student", events: 2 });
    expect(report?.topRoutes[1]).toEqual({ route: "/route-00", events: 1 });
    expect(report?.topRoutes.at(-1)).toEqual({ route: "/route-08", events: 1 });
  });

  it("holds nothing but counts: no session hash, id or name in what it returns", async () => {
    const now = new Date("2037-06-15T10:00:00Z");
    const v = await makeVisitor(prisma);
    await event("2037-06-15T05:00:00Z", "/student");
    const text = JSON.stringify(await usageReport(prisma, v.OFFICER, now));
    expect(text).not.toContain(hashSession("synthetic-session"));
    expect(text).not.toContain(v.OFFICER.authUserId);
    expect(text).not.toContain(v.OFFICER.profileId);
    expect(text).not.toContain("Test Officer");
  });

  it("counts an event recorded the real way, from now", async () => {
    const v = await makeVisitor(prisma);
    const before = (await usageReport(prisma, v.OFFICER))!.total;
    await recordUsage(prisma, { eventName: "apply", role: "STUDENT", route: "/student/drives", sessionValue: "x" });
    expect((await usageReport(prisma, v.OFFICER))!.total).toBe(before + 1);
  });
});
