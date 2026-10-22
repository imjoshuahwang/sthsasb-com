import { describe, expect, it } from "vitest";
import { applyMapping, guessMapping, mappingKey, missingFields, parseCsv } from "../csv-roster";

const HEAD = "Email,Student ID,First Name,Last Name,Grade";

function run(text: string) {
  const parsed = parseCsv(text);
  return applyMapping(parsed, guessMapping(parsed.headers));
}

describe("parseCsv", () => {
  it("strips a UTF-8 BOM from the first header", () => {
    expect(parseCsv("﻿a,b\n1,2\n").headers).toEqual(["a", "b"]);
  });
  it("handles quoted commas, escaped quotes and newlines in quotes", () => {
    const p = parseCsv('a,b\n"x, y","say ""hi"""\n"two\nlines",z\n');
    expect(p.rows).toEqual([
      ["x, y", 'say "hi"'],
      ["two\nlines", "z"],
    ]);
  });
  it("handles CRLF, trailing blank lines and ragged rows", () => {
    const p = parseCsv("a,b,c\r\n1,2\r\n3,4,5,6\r\n\r\n\r\n");
    expect(p.rows).toEqual([
      ["1", "2"],
      ["3", "4", "5", "6"],
    ]);
  });
  it("tracks 1-based file lines per row, counting quoted newlines", () => {
    const p = parseCsv('a,b\n"x\ny",1\n\n2,3\n');
    expect(p.lines).toEqual([2, 5]);
  });
  it("returns empty for empty input", () => {
    expect(parseCsv("")).toEqual({ headers: [], rows: [], lines: [] });
  });
});

describe("guessMapping", () => {
  it("matches synonyms case and space insensitively", () => {
    const m = guessMapping(["Email Address", "Perm ID", " first ", "LAST NAME", "Grade", "Preferred Name"]);
    expect(m).toEqual({ email: 0, studentId: 1, firstName: 2, lastName: 3, gradeLevel: 4, preferredName: 5 });
  });
  it("maps Name and ID", () => {
    expect(guessMapping(["Name", "ID", "e-mail", "Grade Level"])).toEqual({
      fullName: 0,
      studentId: 1,
      email: 2,
      gradeLevel: 3,
    });
  });
  it("uses each column once", () => {
    expect(guessMapping(["Student ID", "ID"]).studentId).toBe(0);
  });
  it("mappingKey is stable for the same header set", () => {
    expect(mappingKey(["A", " b "])).toBe(mappingKey(["a", "B"]));
    expect(mappingKey(["a", "b"])).not.toBe(mappingKey(["a", "c"]));
  });
  it("missingFields reports required gaps", () => {
    expect(missingFields({ email: 0 })).toEqual(["studentId", "gradeLevel", "name"]);
    expect(missingFields({ email: 0, studentId: 1, gradeLevel: 2, fullName: 3 })).toEqual([]);
  });
});

describe("review fixes", () => {
  it("rejects grades with extra digits", () => {
    const r = run(`${HEAD}\na@example.org,100001,A,A,112\nb@example.org,100002,B,B,2025\n`);
    expect(r.rows).toEqual([]);
    expect(r.bad).toHaveLength(2);
  });
  it("treats a mid-field quote as literal", () => {
    const p = parseCsv('a,b\n5" tall,x\nnext,y\n');
    expect(p.rows).toEqual([
      ['5" tall', "x"],
      ["next", "y"],
    ]);
  });
});

describe("applyMapping", () => {
  it("builds rows, ignores extra columns, lowercases email", () => {
    const r = run(`${HEAD},Homeroom\n  Ann.Lee@Example.org ,123456,Ann,Lee,10,Rm 4\n`);
    expect(r.bad).toEqual([]);
    expect(r.rows).toEqual([
      { email: "ann.lee@example.org", studentId: "123456", firstName: "Ann", lastName: "Lee", gradeLevel: 10 },
    ]);
  });
  it("normalizes dirty student IDs and keeps leading zeros", () => {
    const text = [
      HEAD,
      "a@example.org,'001234,A,A,9",
      "b@example.org,123 456,B,B,9",
      "c@example.org,234567.0,C,C,9",
      "d@example.org,00345678,D,D,9",
    ].join("\n");
    expect(run(text).rows.map((x) => x.studentId)).toEqual(["001234", "123456", "234567", "00345678"]);
  });
  it("rejects bad IDs, emails and grades with file line numbers", () => {
    const text = [
      HEAD,
      "a@example.org,1234,A,A,9",
      "not-an-email,123456,B,B,9",
      "c@example.org,123457,C,C,13",
      "d@example.org,1234567890,D,D,9",
      "e@example.org,654321,E,E,",
    ].join("\n");
    const r = run(text);
    expect(r.rows).toEqual([]);
    expect(r.bad.map((b) => b.row)).toEqual([2, 3, 4, 5, 6]);
    expect(r.bad[0].reason).toMatch(/student id/i);
    expect(r.bad[1].reason).toMatch(/email/i);
    expect(r.bad[2].reason).toMatch(/grade/i);
  });
  it("parses grade forms", () => {
    const text = [
      HEAD,
      "a@example.org,100001,A,A,9",
      "b@example.org,100002,B,B,09",
      "c@example.org,100003,C,C,10th",
      "d@example.org,100004,D,D,Grade 11",
      "e@example.org,100005,E,E,12",
    ].join("\n");
    expect(run(text).rows.map((x) => x.gradeLevel)).toEqual([9, 9, 10, 11, 12]);
  });
  it("splits full names both ways when first/last are unmapped", () => {
    const text = [
      "Name,Email,ID,Grade",
      '"Lee, Ann Marie",a@example.org,100001,9',
      "Bo Kim Park,b@example.org,100002,10",
    ].join("\n");
    const r = run(text);
    expect(r.rows.map((x) => [x.firstName, x.lastName])).toEqual([
      ["Ann Marie", "Lee"],
      ["Bo Kim", "Park"],
    ]);
  });
  it("flags duplicate email and student ID within the file", () => {
    const text = [HEAD, "a@example.org,100001,A,A,9", "A@example.org,100002,B,B,9", "c@example.org,100001,C,C,9"].join("\n");
    const r = run(text);
    expect(r.rows).toHaveLength(1);
    expect(r.bad).toEqual([
      { row: 3, reason: expect.stringMatching(/duplicate email/i) },
      { row: 4, reason: expect.stringMatching(/duplicate student id/i) },
    ]);
  });
  it("reports ragged short rows as bad, not as a crash", () => {
    const r = run(`${HEAD}\na@example.org,100001\n`);
    expect(r.bad).toHaveLength(1);
    expect(r.bad[0].row).toBe(2);
  });
  it("counts lines past a quoted newline", () => {
    const r = run(`${HEAD}\n"a@example.org",100001,"A\nB",A,9\nbad,100002,C,C,9\n`);
    expect(r.rows).toHaveLength(1);
    expect(r.bad[0].row).toBe(4);
  });
  it("carries preferred name when mapped", () => {
    const r = run(`${HEAD},Preferred\na@example.org,100001,Ann,Lee,9,Annie\n`);
    expect(r.rows[0].preferredName).toBe("Annie");
  });
  it("marks every row bad when a required field is unmapped", () => {
    const r = run("Email,Grade\na@example.org,9\n");
    expect(r.rows).toEqual([]);
    expect(r.bad[0].reason).toMatch(/not mapped/i);
  });
});
