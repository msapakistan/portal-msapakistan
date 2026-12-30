import { describe, expect, it } from "vitest";
import { parseTable, planMemberImport } from "./memberImport";

const none = () => undefined;

describe("member list import", () => {
  it("reads quotes, line breaks in cells, tabs, semicolons and a byte order mark", () => {
    expect(parseTable('\uFEFFa,b\r\n"x, ""y""","1\n2"\r\n')).toEqual([["a", "b"], ['x, "y"', "1\n2"]]);
    expect(parseTable("a\tb\n1,5\t2")).toEqual([["a", "b"], ["1,5", "2"]]);
    expect(parseTable("a;b\n1;2")).toEqual([["a", "b"], ["1", "2"]]);
  });

  it("maps common headings and cleans the values", () => {
    const plan = planMemberImport(
      "Membership No.\tFull Name\tEmail Address\tContact Number\tCollege\tGraduation Date\tDate of Joining\tCNIC\n" +
        "MSAP-1\tA Member\tA@Example.com\t3001234567\tX College\t30/06/2028\t31/03/2025\t123", none);
    expect(plan.error).toBeNull();
    expect(plan.columns.at(-1)).toEqual({ heading: "CNIC", field: null });
    expect(plan.rows[0]).toMatchObject({
      row: 2, outcome: "create", notes: [],
      member: { membershipId: "MSAP-1", email: "a@example.com", phone: "03001234567", graduationYear: 2028, joinDate: new Date("2025-03-31") },
    });
  });

  it("explains every row it can't import", () => {
    const plan = planMemberImport(
      ["id,name,email,phone,status", "1,A,a@x.org,9.23E+11,Active", "1,B,b@x.org,,", "2,C,a@x.org,,", ",D,bad,,", "3,E,e@x.org,,Terminated", "OLD,F,f@x.org,,", "4,G,used@x.org,,"].join("\n"),
      id => (id === "OLD" || id === "used@x.org" ? { membershipId: "OLD", email: "used@x.org" } : undefined));
    expect(plan.rows.map(r => r.outcome)).toEqual(["create", "problem", "problem", "problem", "problem", "exists", "problem"]);
    expect(plan.rows[0].notes[0]).toMatch(/Excel shortened/);
    expect(plan.rows[1].notes).toEqual(["Same membership ID as row 2"]);
    expect(plan.rows[2].notes).toEqual(["Same email as row 2"]);
    expect(plan.rows[3].notes).toEqual(["Membership ID is missing", "Email is not valid"]);
  });

  it("asks for headings when they are missing", () => {
    expect(planMemberImport("MSAP-1,A Member,a@x.org", none).error).toMatch(/Missing: Membership ID, Name, Email/);
    expect(planMemberImport("  \n", none).error).toBe("The list is empty.");
  });
});
