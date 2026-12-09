import type { AgentFile, AgentRecord, AgentRuntime } from '../types/agent';

// Minimal File System Access API typings for Chromium browsers
export interface FSDirectoryHandle {
  kind: 'directory';
  name: string;
  entries(): AsyncIterableIterator<[string, FSFileHandle | FSDirectoryHandle]>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FSDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FSFileHandle>;
}

export interface FSFileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<{
    write(data: string): Promise<void>;
    close(): Promise<void>;
  }>;
}

declare global {
  interface Window {
    showDirectoryPicker?: (options?: {
      id?: string;
      mode?: 'read' | 'readwrite';
      startIn?: string;
    }) => Promise<FSDirectoryHandle>;
  }
}

export const BRIDGE_DEFAULT_URL = 'http://127.0.0.1:4319';
const BRIDGE_TOKEN_STORAGE_KEY = 'dai_bridge_token_v1';

export function getOrCreateBridgeToken(): string {
  try {
    const existing = localStorage.getItem(BRIDGE_TOKEN_STORAGE_KEY);
    if (existing && existing.length >= 12) return existing;
    const fresh =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `dai-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    localStorage.setItem(BRIDGE_TOKEN_STORAGE_KEY, fresh);
    return fresh;
  } catch {
    return `dai-${Date.now().toString(36)}-session`;
  }
}

export function isFileSystemAccessSupported(): boolean {
  return typeof window !== 'undefined' && typeof window.showDirectoryPicker === 'function';
}

export function isRunningInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function detectLanguage(fileName: string): AgentFile['language'] {
  const lower = fileName.toLowerCase();
  if (lower.endsWith('.py')) return 'python';
  if (lower.endsWith('.ts') || lower.endsWith('.tsx')) return 'typescript';
  if (lower.endsWith('.js') || lower.endsWith('.mjs') || lower.endsWith('.cjs') || lower.endsWith('.jsx')) return 'javascript';
  if (lower.endsWith('.json') || lower.endsWith('.ipynb')) return 'json';
  if (lower.endsWith('.md')) return 'markdown';
  if (lower.endsWith('.bat') || lower.endsWith('.cmd') || lower.endsWith('.ps1') || lower.endsWith('.sh')) {
    return 'batch';
  }
  return 'text';
}

function isReadableTextFile(fileName: string): boolean {
  const lower = fileName.toLowerCase();
  return [
    '.py',
    '.js',
    '.mjs',
    '.cjs',
    '.ts',
    '.tsx',
    '.jsx',
    '.json',
    '.md',
    '.txt',
    '.yaml',
    '.yml',
    '.toml',
    '.bat',
    '.cmd',
    '.ps1',
    '.sh',
    '.html',
    '.ipynb',
    '.env.example',
  ].some((ext) => lower.endsWith(ext));
}

function inferRuntime(files: AgentFile[]): { runtime: AgentRuntime; entryFile: string } {
  const py = files.find((f) => f.name.endsWith('.py'));
  if (py) return { runtime: 'python', entryFile: py.name };
  const node = files.find(
    (f) => f.name.endsWith('.mjs') || f.name.endsWith('.js') || f.name.endsWith('.ts')
  );
  if (node) return { runtime: 'node', entryFile: node.name };
  const shell = files.find(
    (f) => f.name.endsWith('.bat') || f.name.endsWith('.ps1') || f.name.endsWith('.sh')
  );
  if (shell) return { runtime: 'shell', entryFile: shell.name };
  const md = files.find((f) => f.name.endsWith('.md') || f.name.endsWith('.txt'));
  return { runtime: 'prompt', entryFile: md?.name || files[0]?.name || 'prompt.md' };
}

export async function pickAndScanDirectory(): Promise<{
  handle: FSDirectoryHandle;
  folderName: string;
  agents: AgentRecord[];
}> {
  if (!window.showDirectoryPicker) {
    throw new Error('IFRAME_OR_UNSUPPORTED');
  }

  const rootHandle = await window.showDirectoryPicker({
    id: 'd-drive-ai-agents',
    mode: 'readwrite',
  });

  const agents = await scanDirectoryHandle(rootHandle);
  return {
    handle: rootHandle,
    folderName: rootHandle.name || 'AI',
    agents,
  };
}

// Universal folder scanner via <input type="file" webkitdirectory> — works inside cross-origin iframes!
export async function scanFileList(fileList: FileList): Promise<{
  folderName: string;
  agents: AgentRecord[];
}> {
  const grouped = new Map<string, AgentFile[]>();
  const looseFiles: AgentFile[] = [];
  let rootName = 'AI';

  const filesArr = Array.from(fileList);
  for (const file of filesArr) {
    const rel = (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name;
    const parts = rel.split('/').filter(Boolean);
    if (parts.length > 0 && rootName === 'AI') {
      rootName = parts[0];
    }

    if (
      parts.some(
        (p) =>
          p.startsWith('.') ||
          p === 'node_modules' ||
          p === '__pycache__' ||
          p === 'venv' ||
          p === '.venv' ||
          p === 'dist'
      )
    ) {
      continue;
    }

    const fileName = parts[parts.length - 1];
    if (!isReadableTextFile(fileName) || file.size > 250_000) continue;

    let content = '';
    try {
      content = await file.text();
    } catch {
      continue;
    }

    const agentFile: AgentFile = {
      name: parts.length > 3 ? parts.slice(2).join('/') : fileName,
      relativePath: parts.slice(1).join('/') || fileName,
      content,
      language: detectLanguage(fileName),
      updatedAt: new Date(file.lastModified).toISOString(),
    };

    if (parts.length >= 3) {
      const subFolder = parts[1];
      const existing = grouped.get(subFolder) || [];
      if (existing.length < 30) {
        existing.push(agentFile);
        grouped.set(subFolder, existing);
      }
    } else if (parts.length === 2) {
      looseFiles.push(agentFile);
    }
  }

  const rootLabel = rootName.toUpperCase() === 'AI' ? 'D:\\AI' : `D:\\${rootName}`;
  const agents: AgentRecord[] = [];

  for (const [folderName, files] of grouped.entries()) {
    let configJson: Record<string, unknown> | null = null;
    const cfgFile = files.find((f) => f.name.toLowerCase() === 'agent.json');
    if (cfgFile) {
      try {
        configJson = JSON.parse(cfgFile.content) as Record<string, unknown>;
      } catch {
        configJson = null;
      }
    }

    const inferred = inferRuntime(files);
    const promptFile = files.find(
      (f) => f.name.toLowerCase().includes('prompt') || f.name.toLowerCase() === 'readme.md'
    );
    const runtime =
      configJson?.runtime === 'python' ||
      configJson?.runtime === 'node' ||
      configJson?.runtime === 'prompt' ||
      configJson?.runtime === 'shell'
        ? configJson.runtime
        : inferred.runtime;

    agents.push({
      id: `disk-${folderName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}`,
      name: typeof configJson?.name === 'string' ? configJson.name : folderName,
      folderName,
      folderPath: `${rootLabel}\\${folderName}`,
      role: typeof configJson?.role === 'string' ? configJson.role : `${runtime.toUpperCase()} Agent`,
      description:
        typeof configJson?.description === 'string'
          ? configJson.description
          : `${files.length}টি ফাইল পাওয়া গেছে (${inferred.entryFile})`,
      runtime,
      entryFile:
        typeof configJson?.entryFile === 'string' ? configJson.entryFile : inferred.entryFile,
      status: 'idle',
      systemPrompt:
        typeof configJson?.systemPrompt === 'string'
          ? configJson.systemPrompt
          : promptFile?.content?.slice(0, 1500) ||
            `You are the ${folderName} agent inside ${rootLabel}\\${folderName}.`,
      schedule: typeof configJson?.schedule === 'string' ? configJson.schedule : 'অন-ডিমান্ড',
      autoRestart: Boolean(configJson?.autoRestart),
      lastRunAt: null,
      lastOutput: null,
      runCount: 0,
      files,
      fromDisk: true,
    });
  }

  for (const loose of looseFiles) {
    if (
      loose.name.toLowerCase().includes('bridge') ||
      loose.name.toLowerCase().includes('connect-d-ai') ||
      loose.name.toLowerCase() === 'package.json'
    ) {
      continue;
    }
    const baseName = loose.name.replace(/\.[^.]+$/, '');
    const inferred = inferRuntime([loose]);
    agents.push({
      id: `disk-file-${baseName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}`,
      name: baseName,
      folderName: '.',
      folderPath: `${rootLabel}\\${loose.name}`,
      role: `${inferred.runtime.toUpperCase()} Script Agent`,
      description: `সরাসরি ${rootLabel} ফোল্ডারে থাকা স্ক্রিপ্ট এজেন্ট (${loose.name})`,
      runtime: inferred.runtime,
      entryFile: loose.name,
      status: 'idle',
      systemPrompt: `You represent the script agent "${loose.name}" inside ${rootLabel}.`,
      schedule: 'অন-ডিমান্ড',
      autoRestart: false,
      lastRunAt: null,
      lastOutput: null,
      runCount: 0,
      files: [loose],
      fromDisk: true,
    });
  }

  return { folderName: rootName, agents };
}

export async function scanDirectoryHandle(rootHandle: FSDirectoryHandle): Promise<AgentRecord[]> {
  const agents: AgentRecord[] = [];
  const rootLabel = rootHandle.name.toUpperCase() === 'AI' ? 'D:\\AI' : `D:\\${rootHandle.name}`;
  const looseRootFiles: AgentFile[] = [];

  for await (const [entryName, entry] of rootHandle.entries()) {
    if (entryName.startsWith('.') || entryName === 'node_modules' || entryName === '__pycache__' || entryName === 'venv') {
      continue;
    }

    if (entry.kind === 'directory') {
      const files: AgentFile[] = [];
      let configJson: Record<string, unknown> | null = null;

      for await (const [childName, child] of entry.entries()) {
        if (child.kind !== 'file' || !isReadableTextFile(childName)) continue;
        try {
          const fileObj = await child.getFile();
          if (fileObj.size > 250_000) continue;
          const content = await fileObj.text();
          const updatedAt = new Date(fileObj.lastModified).toISOString();
          files.push({
            name: childName,
            relativePath: `${entryName}/${childName}`,
            content,
            language: detectLanguage(childName),
            updatedAt,
          });
          if (childName.toLowerCase() === 'agent.json') {
            try {
              configJson = JSON.parse(content) as Record<string, unknown>;
            } catch {
              configJson = null;
            }
          }
        } catch {
          // ignore unreadable files
        }
      }

      const inferred = inferRuntime(files);
      const promptFile = files.find(
        (f) => f.name.toLowerCase().includes('prompt') || f.name.toLowerCase() === 'readme.md'
      );

      const runtime =
        configJson?.runtime === 'python' ||
        configJson?.runtime === 'node' ||
        configJson?.runtime === 'prompt' ||
        configJson?.runtime === 'shell'
          ? configJson.runtime
          : inferred.runtime;

      agents.push({
        id: `disk-${entryName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}`,
        name: typeof configJson?.name === 'string' ? configJson.name : entryName,
        folderName: entryName,
        folderPath: `${rootLabel}\\${entryName}`,
        role: typeof configJson?.role === 'string' ? configJson.role : `${runtime.toUpperCase()} Agent`,
        description:
          typeof configJson?.description === 'string'
            ? configJson.description
            : `${files.length}টি ফাইল পাওয়া গেছে (${inferred.entryFile})`,
        runtime,
        entryFile:
          typeof configJson?.entryFile === 'string' ? configJson.entryFile : inferred.entryFile,
        status: 'idle',
        systemPrompt:
          typeof configJson?.systemPrompt === 'string'
            ? configJson.systemPrompt
            : promptFile?.content?.slice(0, 1500) ||
              `You are the ${entryName} agent inside ${rootLabel}\\${entryName}. Assist the user based on your project files.`,
        schedule: typeof configJson?.schedule === 'string' ? configJson.schedule : 'অন-ডিমান্ড',
        autoRestart: Boolean(configJson?.autoRestart),
        lastRunAt: null,
        lastOutput: null,
        runCount: 0,
        files,
        fromDisk: true,
      });
    } else if (entry.kind === 'file' && isReadableTextFile(entryName)) {
      try {
        const fileObj = await entry.getFile();
        if (fileObj.size <= 250_000) {
          looseRootFiles.push({
            name: entryName,
            relativePath: entryName,
            content: await fileObj.text(),
            language: detectLanguage(entryName),
            updatedAt: new Date(fileObj.lastModified).toISOString(),
          });
        }
      } catch {
        // ignore unreadable root file
      }
    }
  }

  for (const loose of looseRootFiles) {
    if (
      loose.name.toLowerCase().includes('bridge') ||
      loose.name.toLowerCase().includes('connect-d-ai') ||
      loose.name.toLowerCase() === 'package.json'
    ) {
      continue;
    }
    const baseName = loose.name.replace(/\.[^.]+$/, '');
    const inferred = inferRuntime([loose]);
    agents.push({
      id: `disk-file-${baseName.toLowerCase().replace(/[^a-z0-9-_]+/g, '-')}`,
      name: baseName,
      folderName: '.',
      folderPath: `${rootLabel}\\${loose.name}`,
      role: `${inferred.runtime.toUpperCase()} Script Agent`,
      description: `সরাসরি ${rootLabel} ফোল্ডারে থাকা স্ক্রিপ্ট এজেন্ট (${loose.name})`,
      runtime: inferred.runtime,
      entryFile: loose.name,
      status: 'idle',
      systemPrompt: `You represent the script agent "${loose.name}" inside ${rootLabel}.`,
      schedule: 'অন-ডিমান্ড',
      autoRestart: false,
      lastRunAt: null,
      lastOutput: null,
      runCount: 0,
      files: [loose],
      fromDisk: true,
    });
  }

  return agents;
}

export async function writeAgentFileToDisk(
  rootHandle: FSDirectoryHandle,
  folderName: string,
  fileName: string,
  content: string
): Promise<void> {
  const dirHandle =
    folderName === '.'
      ? rootHandle
      : await rootHandle.getDirectoryHandle(folderName, { create: true });
  const fileHandle = await dirHandle.getFileHandle(fileName, { create: true });
  const writable = await fileHandle.createWritable();
  await writable.write(content);
  await writable.close();
}

export async function createAgentOnDisk(
  rootHandle: FSDirectoryHandle,
  agent: AgentRecord
): Promise<void> {
  const dirHandle = await rootHandle.getDirectoryHandle(agent.folderName, { create: true });
  for (const file of agent.files) {
    const fileHandle = await dirHandle.getFileHandle(file.name, { create: true });
    const writable = await fileHandle.createWritable();
    await writable.write(file.content);
    await writable.close();
  }
}

// Same-origin HTTPS Cloud Relay API (works 100% inside Chrome AI Studio iframes with ZERO CORS/PNA issues!)
export async function fetchRelayState(token: string): Promise<{
  ok: boolean;
  connected: boolean;
  rootPath?: string;
  agents?: AgentRecord[];
  lastSeen?: number;
}> {
  const res = await fetch(`/api/bridge/state?token=${encodeURIComponent(token)}`);
  if (!res.ok) throw new Error('Relay unavailable');
  return (await res.json()) as {
    ok: boolean;
    connected: boolean;
    rootPath?: string;
    agents?: AgentRecord[];
    lastSeen?: number;
  };
}

export async function sendRelayCommand(
  token: string,
  command: {
    type: 'start' | 'stop' | 'write-file' | 'rescan' | 'set-root';
    folderName?: string;
    entryFile?: string;
    runtime?: AgentRuntime;
    fileName?: string;
    content?: string;
    rootPath?: string;
  }
): Promise<{ ok: boolean }> {
  const res = await fetch('/api/bridge/command', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token, command }),
  });
  return (await res.json()) as { ok: boolean };
}

// Direct localhost bridge helpers (used as fallback when opened outside iframe)
export async function checkLocalBridge(bridgeUrl = BRIDGE_DEFAULT_URL): Promise<{
  ok: boolean;
  rootPath?: string;
  agents?: AgentRecord[];
}> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 1800);
  try {
    const res = await fetch(`${bridgeUrl}/agents`, {
      method: 'GET',
      signal: controller.signal,
    });
    if (!res.ok) throw new Error('Bridge unreachable');
    return (await res.json()) as { ok: boolean; rootPath?: string; agents?: AgentRecord[] };
  } finally {
    window.clearTimeout(timer);
  }
}

export async function bridgeStartAgent(
  folderName: string,
  entryFile: string,
  runtime: AgentRuntime,
  bridgeUrl = BRIDGE_DEFAULT_URL,
  relayToken?: string
): Promise<{ ok: boolean; message?: string }> {
  if (relayToken) {
    try {
      const r = await sendRelayCommand(relayToken, {
        type: 'start',
        folderName,
        entryFile,
        runtime,
      });
      if (r.ok) return r;
    } catch {
      // fallback to direct localhost
    }
  }
  const res = await fetch(`${bridgeUrl}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderName, entryFile, runtime }),
  });
  return (await res.json()) as { ok: boolean; message?: string };
}

export async function bridgeStopAgent(
  folderName: string,
  bridgeUrl = BRIDGE_DEFAULT_URL,
  relayToken?: string
): Promise<{ ok: boolean }> {
  if (relayToken) {
    try {
      const r = await sendRelayCommand(relayToken, { type: 'stop', folderName });
      if (r.ok) return r;
    } catch {
      // fallback
    }
  }
  const res = await fetch(`${bridgeUrl}/stop`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderName }),
  });
  return (await res.json()) as { ok: boolean };
}

export async function bridgeWriteFile(
  folderName: string,
  fileName: string,
  content: string,
  bridgeUrl = BRIDGE_DEFAULT_URL,
  relayToken?: string
): Promise<{ ok: boolean }> {
  if (relayToken) {
    try {
      const r = await sendRelayCommand(relayToken, {
        type: 'write-file',
        folderName,
        fileName,
        content,
      });
      if (r.ok) return r;
    } catch {
      // fallback
    }
  }
  const res = await fetch(`${bridgeUrl}/write-file`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ folderName, fileName, content }),
  });
  return (await res.json()) as { ok: boolean };
}

export function generateBridgeScript(
  appOrigin: string,
  token: string,
  initialRootPath = 'D:\\AI'
): string {
  const escapedRoot = initialRootPath.replace(/\\/g, '\\\\');
  return `// D:\\AI Desktop Live Bridge — Deep Recursive Scanner + Outbound HTTPS Sync (Zero Dependencies)
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

const PORT = 4319;
const APP_ORIGIN = ${JSON.stringify(appOrigin)};
const BRIDGE_TOKEN = ${JSON.stringify(token)};
let ROOT_DIR = process.env.AI_ROOT_DIR || '${escapedRoot}';
const runningProcesses = new Map();
const SKIP_DIRS = new Set(['node_modules', '.git', '__pycache__', 'venv', '.venv', 'dist', 'build', '.next', '.cache']);

function setCors(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
}

function collectFilesRecursive(dir, baseDir, depth, out) {
  if (depth > 3 || out.length >= 25) return;
  let items = [];
  try { items = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const item of items) {
    if (out.length >= 25) break;
    if (item.name.startsWith('.') || SKIP_DIRS.has(item.name)) continue;
    const full = path.join(dir, item.name);
    if (item.isDirectory()) {
      collectFilesRecursive(full, baseDir, depth + 1, out);
    } else if (item.isFile()) {
      const rel = path.relative(baseDir, full).replace(/\\\\/g, '/');
      if (!/\\.(py|js|mjs|cjs|ts|tsx|jsx|json|md|txt|bat|cmd|ps1|sh|yaml|yml|toml|html|ipynb)$/i.test(item.name)) {
        // Still record .exe/.lnk entrypoints by filename without reading binary bytes
        if (/\\.(exe|lnk)$/i.test(item.name)) {
          out.push({ name: rel, relativePath: rel, content: '// Binary launcher: ' + rel, language: 'batch', updatedAt: new Date().toISOString() });
        }
        continue;
      }
      try {
        const stat = fs.statSync(full);
        if (stat.size > 200000) continue;
        const content = fs.readFileSync(full, 'utf8');
        const lang = item.name.endsWith('.py') ? 'python'
          : item.name.endsWith('.ts') || item.name.endsWith('.tsx') ? 'typescript'
          : item.name.endsWith('.json') || item.name.endsWith('.ipynb') ? 'json'
          : item.name.endsWith('.md') ? 'markdown'
          : item.name.endsWith('.bat') || item.name.endsWith('.cmd') || item.name.endsWith('.ps1') || item.name.endsWith('.sh') ? 'batch'
          : 'javascript';
        out.push({ name: rel, relativePath: rel, content, language: lang, updatedAt: stat.mtime.toISOString() });
      } catch {}
    }
  }
}

function scanAgents() {
  if (!fs.existsSync(ROOT_DIR)) {
    fs.mkdirSync(ROOT_DIR, { recursive: true });
  }
  const entries = fs.readdirSync(ROOT_DIR, { withFileTypes: true });
  const agents = [];

  for (const entry of entries) {
    if (entry.name.startsWith('.') || SKIP_DIRS.has(entry.name)) continue;

    if (entry.isDirectory()) {
      const folderPath = path.join(ROOT_DIR, entry.name);
      const files = [];
      collectFilesRecursive(folderPath, folderPath, 0, files);

      let cfg = {};
      const cfgFile = files.find((f) => f.name.toLowerCase() === 'agent.json' || f.name.toLowerCase().endsWith('/agent.json'));
      if (cfgFile) {
        try { cfg = JSON.parse(cfgFile.content); } catch {}
      }

      const preferredEntry =
        cfg.entryFile ||
        files.find((f) => /^(main|app|agent|bot|run|index)\\.(py|mjs|js|ts|bat|ps1)$/i.test(path.basename(f.name)))?.name ||
        files.find((f) => /\\.(py|mjs|js|ts|bat|cmd|ps1|exe)$/i.test(f.name))?.name ||
        files[0]?.name ||
        'README.md';

      const lowerEntry = preferredEntry.toLowerCase();
      const runtime =
        cfg.runtime ||
        (lowerEntry.endsWith('.py') ? 'python'
          : lowerEntry.endsWith('.bat') || lowerEntry.endsWith('.cmd') || lowerEntry.endsWith('.ps1') || lowerEntry.endsWith('.exe') ? 'shell'
          : lowerEntry.endsWith('.md') || lowerEntry.endsWith('.txt') ? 'prompt'
          : 'node');

      const promptFile = files.find((f) => /prompt|readme|instructions/i.test(path.basename(f.name)));

      agents.push({
        id: 'bridge-' + entry.name.toLowerCase().replace(/[^a-z0-9-_]+/g, '-'),
        name: cfg.name || entry.name,
        folderName: entry.name,
        folderPath,
        role: cfg.role || runtime.toUpperCase() + ' Desktop Agent',
        description: cfg.description || (files.length + ' files inside ' + folderPath),
        runtime,
        entryFile: preferredEntry,
        status: runningProcesses.has(entry.name) ? 'running' : 'idle',
        systemPrompt: cfg.systemPrompt || (promptFile?.content?.slice(0, 1500) || ('Desktop AI agent located at ' + folderPath)),
        schedule: cfg.schedule || 'On demand',
        autoRestart: Boolean(cfg.autoRestart),
        lastRunAt: null,
        lastOutput: null,
        runCount: 0,
        files,
        fromDisk: true,
      });
    } else if (entry.isFile() && /\\.(py|js|mjs|ts|bat|cmd|ps1|md|json|exe|html)$/i.test(entry.name)) {
      if (entry.name.toLowerCase().includes('ai-manager-bridge') || entry.name.toLowerCase().includes('connect-d-ai')) continue;
      const full = path.join(ROOT_DIR, entry.name);
      let content = '';
      let mtime = new Date().toISOString();
      try {
        const stat = fs.statSync(full);
        mtime = stat.mtime.toISOString();
        if (stat.size <= 200000 && !entry.name.toLowerCase().endsWith('.exe')) {
          content = fs.readFileSync(full, 'utf8');
        }
      } catch {}
      const lower = entry.name.toLowerCase();
      const runtime = lower.endsWith('.py') ? 'python'
        : lower.endsWith('.bat') || lower.endsWith('.cmd') || lower.endsWith('.ps1') || lower.endsWith('.exe') ? 'shell'
        : lower.endsWith('.md') ? 'prompt'
        : 'node';
      const base = entry.name.replace(/\\.[^.]+$/, '');
      agents.push({
        id: 'bridge-file-' + base.toLowerCase().replace(/[^a-z0-9-_]+/g, '-'),
        name: base,
        folderName: '.',
        folderPath: full,
        role: runtime.toUpperCase() + ' Script',
        description: 'Direct file in ' + ROOT_DIR,
        runtime,
        entryFile: entry.name,
        status: runningProcesses.has(entry.name) ? 'running' : 'idle',
        systemPrompt: 'Local desktop agent file: ' + full,
        schedule: 'On demand',
        autoRestart: false,
        lastRunAt: null,
        lastOutput: null,
        runCount: 0,
        files: [{ name: entry.name, relativePath: entry.name, content, language: runtime === 'python' ? 'python' : runtime === 'shell' ? 'batch' : runtime === 'prompt' ? 'markdown' : 'javascript', updatedAt: mtime }],
        fromDisk: true,
      });
    }
  }
  return agents;
}

function runCommand(cmd) {
  if (cmd.type === 'set-root' && cmd.rootPath) {
    if (fs.existsSync(cmd.rootPath)) {
      ROOT_DIR = cmd.rootPath;
      console.log('[Bridge] Switched folder to:', ROOT_DIR);
    }
    return;
  }
  if (cmd.type === 'start') {
    const key = cmd.folderName === '.' ? cmd.entryFile : cmd.folderName;
    const cwd = cmd.folderName === '.' ? ROOT_DIR : path.join(ROOT_DIR, cmd.folderName || '');
    if (runningProcesses.has(key)) return;
    const exe = cmd.runtime === 'python' ? 'python' : cmd.runtime === 'node' ? 'node' : 'cmd';
    const args = cmd.runtime === 'shell' ? ['/c', cmd.entryFile] : [cmd.entryFile];
    console.log('[Bridge] Starting:', key, '->', exe, args.join(' '));
    const proc = spawn(exe, args, { cwd, shell: true });
    runningProcesses.set(key, proc);
    proc.on('exit', () => runningProcesses.delete(key));
    return;
  }
  if (cmd.type === 'stop') {
    const key = cmd.folderName;
    const proc = runningProcesses.get(key);
    if (proc) {
      proc.kill();
      runningProcesses.delete(key);
      console.log('[Bridge] Stopped:', key);
    }
    return;
  }
  if (cmd.type === 'write-file' && cmd.fileName) {
    const targetDir = cmd.folderName === '.' ? ROOT_DIR : path.join(ROOT_DIR, cmd.folderName || '');
    const targetFile = path.join(targetDir, cmd.fileName);
    fs.mkdirSync(path.dirname(targetFile), { recursive: true });
    fs.writeFileSync(targetFile, cmd.content || '', 'utf8');
    console.log('[Bridge] Saved file:', targetFile);
  }
}

let syncedOnce = false;
async function pushSyncToApp() {
  try {
    const agents = scanAgents();
    const res = await fetch(APP_ORIGIN + '/api/bridge/sync', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: BRIDGE_TOKEN, rootPath: ROOT_DIR, agents }),
    });
    if (res.ok) {
      const data = await res.json();
      if (!syncedOnce) {
        syncedOnce = true;
        console.log('[OK] Synced ' + agents.length + ' agents from ' + ROOT_DIR + ' to AI Manager!');
        agents.forEach((a, i) => console.log('  ' + (i + 1) + '. ' + a.name + ' (' + a.folderPath + ')'));
      }
      if (Array.isArray(data.commands)) {
        for (const cmd of data.commands) {
          runCommand(cmd);
        }
      }
    }
  } catch (err) {
    // Retry silently on transient network blip
  }
}

// Local HTTP endpoint (bonus direct access)
const server = http.createServer((req, res) => {
  setCors(res);
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return; }
  if (req.method === 'GET' && req.url === '/agents') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rootPath: ROOT_DIR, agents: scanAgents() }));
    return;
  }
  let body = '';
  req.on('data', (chunk) => (body += chunk));
  req.on('end', () => {
    try {
      const data = body ? JSON.parse(body) : {};
      if (req.method === 'POST' && req.url === '/start') { runCommand({ type: 'start', ...data }); res.writeHead(200); res.end('{"ok":true}'); return; }
      if (req.method === 'POST' && req.url === '/stop') { runCommand({ type: 'stop', ...data }); res.writeHead(200); res.end('{"ok":true}'); return; }
      if (req.method === 'POST' && req.url === '/write-file') { runCommand({ type: 'write-file', ...data }); res.writeHead(200); res.end('{"ok":true}'); return; }
      res.writeHead(404); res.end('{"ok":false}');
    } catch (err) {
      res.writeHead(500); res.end(JSON.stringify({ ok: false, error: String(err) }));
    }
  });
});

server.on('error', (err) => {
  console.log('[Info] Local port 4319 note:', err.code, '— continuing via live sync.');
});

console.log('=======================================================');
console.log(' D:\\\\AI Desktop Live Bridge ACTIVE!');
console.log(' Folder : ' + ROOT_DIR);
console.log(' App    : ' + APP_ORIGIN);
const initialAgents = scanAgents();
console.log(' Found  : ' + initialAgents.length + ' agent(s) in ' + ROOT_DIR);
initialAgents.forEach((a, i) => console.log('   ' + (i + 1) + '. ' + a.name + ' [' + a.runtime + '] -> ' + a.entryFile));
console.log('=======================================================');

// Start outbound sync immediately (independent of local port)
void pushSyncToApp();
setInterval(() => void pushSyncToApp(), 2000);

// Optional local HTTP listener
server.listen(PORT, '127.0.0.1');
`;
}

// Single 1-click Windows batch file: cleans any old port 4319 listener, installs bridge into folder, and starts live sync!
export function generateOneClickWindowsConnectorBat(
  appOrigin: string,
  token: string,
  targetFolderPath = 'D:\\AI'
): string {
  const cleanFolder = targetFolderPath.trim() || 'D:\\AI';
  const bridgeSourceBase64 = btoa(
    unescape(encodeURIComponent(generateBridgeScript(appOrigin, token, cleanFolder)))
  );
  return `@echo off
title D:\\AI Desktop Connector
color 0B
echo.
echo =========================================================
echo   Connecting ${cleanFolder} to your AI Manager...
echo =========================================================
echo.

rem Stop any older bridge holding port 4319 so the new connector starts cleanly
for /f "tokens=5" %%a in ('netstat -aon ^| findstr :4319 ^| findstr LISTENING') do (
  taskkill /F /PID %%a >nul 2>nul
)

if not exist "${cleanFolder}" (
  echo Creating ${cleanFolder} ...
  mkdir "${cleanFolder}"
)

powershell -NoProfile -Command "[IO.File]::WriteAllBytes('${cleanFolder}\\ai-manager-bridge.mjs', [Convert]::FromBase64String('${bridgeSourceBase64}'))"

where node >nul 2>nul
if %errorlevel% neq 0 (
  echo.
  echo [!] Node.js not found. Please install Node.js LTS from https://nodejs.org
  echo     and double-click this file again.
  pause
  exit /b 1
)

echo Syncing all agents from ${cleanFolder} ...
echo.
cd /d "${cleanFolder}"
node ai-manager-bridge.mjs
pause
`;
}

export function downloadTextFile(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
