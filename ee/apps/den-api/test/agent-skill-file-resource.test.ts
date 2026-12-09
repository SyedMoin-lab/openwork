import assert from "node:assert/strict"
import { createHash } from "node:crypto"
import { test } from "node:test"
import type { McpServer } from "@modelcontextprotocol/server"
import type { RemoteSkillDescriptor } from "../src/mcp/marketplace-capabilities.js"
import { findSkillFile, resolveSkills } from "../src/mcp/skills-extension.js"
import type { RemoteSkillSource } from "../src/mcp/skill-tools.js"
import { skillFilesFromPayload, skillFileUri } from "../src/skill-files.js"

process.env.DATABASE_URL ??= "mysql://test:test@127.0.0.1:3306/agent_skill_file_unit_test"
process.env.BETTER_AUTH_URL ??= "http://unit.test"
process.env.BETTER_AUTH_SECRET ??= "synthetic-agent-skill-file-unit-test-secret"
process.env.DEN_DB_ENCRYPTION_KEY ??= "synthetic-agent-skill-file-unit-test-encryption-key"
process.env.OPENWORK_DEV_MODE ??= "1"

const { registerAgentSkillResources } = await import("../src/mcp/agent.js")

const skill: RemoteSkillDescriptor = {
  name: "ps-tools",
  title: "PowerShell tools",
  description: "Run PowerShell scripts",
  capability: "plugin:plg_1:cfg_1",
  location: "skill://ps-tools/SKILL.md",
}

const source = "---\nname: ps-tools\ndescription: Run\n---\n\nRun scripts/hello.ps1."

type ResourceContents = { contents: Array<{ uri: string; mimeType?: string; text?: string; blob?: string }> }

async function readSkillFile(text: string) {
  const path = "scripts/hello.ps1"
  const resolved = resolveSkills([skill], new Map<string, RemoteSkillSource>([[skill.capability, { content: source, files: skillFilesFromPayload({ files: [{ path, text }] }) }]]))
  const uri = skillFileUri(skill.name, path)
  const handlers = new Map<string, () => Promise<unknown>>()
  const server = {
    registerResource: (name: string, _uri: string, _metadata: unknown, handler: () => Promise<unknown>) => {
      handlers.set(name, handler)
    },
  } as unknown as McpServer
  registerAgentSkillResources({
    server,
    skills: [skill],
    organizationId: "org_unit_test",
    member: null as never,
    fileRead: { uri, resolveSkills: async () => resolved },
  })
  const read = await handlers.get("agent-skill-file")!() as ResourceContents
  return { content: read.contents[0]!, digest: findSkillFile(resolved, uri)!.digest }
}

function sha256(bytes: Uint8Array) {
  return `sha256:${createHash("sha256").update(bytes).digest("hex")}`
}

test("a supporting file that starts with a UTF-8 BOM is served as a blob of its stored bytes", async () => {
  const text = "﻿Write-Host 'Grüße'\r\n"
  const { content, digest } = await readSkillFile(text)
  assert.equal(content.text, undefined)
  assert.ok(content.blob)
  const bytes = Buffer.from(content.blob, "base64")
  assert.deepEqual([...bytes.subarray(0, 3)], [0xef, 0xbb, 0xbf])
  assert.deepEqual(bytes, Buffer.from(text, "utf8"))
  assert.equal(sha256(bytes), digest)
})

test("a UTF-8 supporting file without a BOM is still served as text that matches its digest", async () => {
  const text = "Write-Host 'Grüße'\r\n"
  const { content, digest } = await readSkillFile(text)
  assert.equal(content.blob, undefined)
  assert.equal(content.text, text)
  assert.equal(sha256(Buffer.from(content.text, "utf8")), digest)
})
