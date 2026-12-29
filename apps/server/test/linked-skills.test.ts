import { afterEach, beforeEach, expect, test } from "bun:test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deleteSkill, listSkills } from "../src/skills.js";

let base = "";
let workspace = "";
let shared = "";

async function writeSkill(directory: string, name: string) {
  await mkdir(join(directory, name), { recursive: true });
  await writeFile(join(directory, name, "SKILL.md"), `---\nname: ${name}\ndescription: ${name} skill\n---\n\nBody\n`);
}

async function link(target: string, path: string) {
  await mkdir(join(path, ".."), { recursive: true });
  await symlink(target, path, "junction");
}

beforeEach(async () => {
  base = await mkdtemp(join(tmpdir(), "openwork-linked-skills-"));
  workspace = join(base, "workspace");
  shared = join(base, "shared");
  await mkdir(join(workspace, ".git"), { recursive: true });
  await writeSkill(shared, "release-notes");
  await writeSkill(shared, "code-review");
});

afterEach(async () => {
  await rm(base, { recursive: true, force: true });
});

test("lists skills that were linked into the skills folder", async () => {
  await writeSkill(join(workspace, ".claude", "skills"), "plain");
  await link(join(shared, "release-notes"), join(workspace, ".claude", "skills", "release-notes"));
  await link(join(base, "missing"), join(workspace, ".claude", "skills", "broken"));
  expect((await listSkills(workspace, false)).map((skill) => skill.name).sort()).toEqual(["plain", "release-notes"]);
});

test("lists the skills of a linked group folder", async () => {
  await link(shared, join(workspace, ".opencode", "skills", "team"));
  expect((await listSkills(workspace, false)).map((skill) => skill.name).sort()).toEqual(["code-review", "release-notes"]);
});

test("removing a linked skill never deletes the original", async () => {
  await link(join(shared, "release-notes"), join(workspace, ".claude", "skills", "release-notes"));
  await deleteSkill(workspace, "release-notes");
  expect(await listSkills(workspace, false)).toEqual([]);

  await link(shared, join(workspace, ".opencode", "skills", "team"));
  await expect(deleteSkill(workspace, "code-review")).rejects.toMatchObject({ code: "skill_in_linked_folder" });
  await rm(join(workspace, ".opencode"), { recursive: true });
  await link(shared, join(workspace, ".claude", "skills", "skills"));
  await expect(deleteSkill(workspace, "code-review")).rejects.toMatchObject({ code: "skill_in_linked_folder" });
  expect(existsSync(join(shared, "release-notes", "SKILL.md"))).toBe(true);
  expect(existsSync(join(shared, "code-review", "SKILL.md"))).toBe(true);
});
