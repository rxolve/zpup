import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { basename, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// The agent skill in skills/zpup is installed by copying its folder, so nothing
// compiles it. These tests keep it to the rules of the Agent Skills format
// (https://agentskills.io/specification) and keep its words and its script in step.
// What the script does when it runs is tested in skill-script.test.ts.
const skillFile = fileURLToPath(new URL('../skills/zpup/SKILL.md', import.meta.url));
const scriptFile = fileURLToPath(new URL('../skills/zpup/scripts/zpup.mjs', import.meta.url));
const skill = readFileSync(skillFile, 'utf8');
const script = readFileSync(scriptFile, 'utf8');

const [, front = '', body = ''] = skill.match(/^---\n([\s\S]*?)\n---\n([\s\S]*)$/) ?? [];
const field = (name: string) => front.match(new RegExp(`^${name}: (.*)$`, 'm'))?.[1] ?? '';

describe('the agent skill', () => {
  it('has the name of its folder, written as the format asks', () => {
    const name = field('name');
    expect(name).toBe(basename(dirname(skillFile)));
    expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(name.length).toBeLessThanOrEqual(64);
  });

  it('has a description and a compatibility note within their limits', () => {
    const description = field('description');
    expect(description.length).toBeGreaterThan(0);
    expect(description.length).toBeLessThanOrEqual(1024);
    // Claude Code asks for no angle brackets in a description.
    expect(description).not.toMatch(/[<>]/);
    expect(field('compatibility').length).toBeGreaterThan(0);
    expect(field('compatibility').length).toBeLessThanOrEqual(500);
  });

  it('is short enough to be read whole', () => {
    expect(skill.split('\n').length).toBeLessThan(500);
  });

  it('names only commands and options the script has', () => {
    const usage = script.match(/const USAGE = `([\s\S]*?)`;/)?.[1] ?? '';
    const commands = new Set([...usage.matchAll(/zpup\.mjs (\w+)/g)].map((m) => m[1]));
    const options = new Set([...usage.matchAll(/--[a-z]+/g)].map((m) => m[0]));
    expect([...commands].sort()).toEqual(['check', 'reference', 'render', 'spin']);

    const used = [...body.matchAll(/node zpup\.mjs (\w+)/g)].map((m) => m[1]);
    expect(used.length).toBeGreaterThan(0);
    for (const command of used) expect(commands, command).toContain(command);
    for (const [option] of body.matchAll(/--[a-z]+/g)) expect(options, option).toContain(option);
  });

  it('has a script that Node can read', () => {
    expect(() => execFileSync(process.execPath, ['--check', scriptFile])).not.toThrow();
  });
});
