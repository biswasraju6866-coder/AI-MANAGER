import 'dotenv/config';
import http from 'node:http';
import express, { type Request, type Response } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, type WebSocket } from 'ws';
import {
  GoogleGenAI,
  Modality,
  Type,
  type FunctionDeclaration,
  type LiveServerMessage,
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

// Shared Gemini client for delegated agent tasks (server-side only)
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

// Dedicated module-scope v1beta client for Gemini Live API (BidiGenerateContent)
const liveAi = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  apiVersion: 'v1beta',
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    },
  },
});

interface IncomingAgent {
  id: string;
  name: string;
  folderName: string;
  folderPath: string;
  role: string;
  description: string;
  runtime: 'python' | 'node' | 'prompt' | 'shell';
  entryFile: string;
  status: 'running' | 'idle' | 'error';
  systemPrompt: string;
  schedule: string;
  autoRestart: boolean;
  lastRunAt: string | null;
  lastOutput: string | null;
  runCount: number;
}

interface IncomingLog {
  timestamp: string;
  agentName: string;
  action: string;
  level: string;
  detail: string;
}

interface ToolActionResult {
  type:
    | 'list_agents'
    | 'start_agent'
    | 'stop_agent'
    | 'create_agent'
    | 'update_agent_config'
    | 'delete_agent'
    | 'run_agent_task'
    | 'inspect_agent_logs'
    | 'open_desktop_connect';
  label: string;
  targetName?: string;
  success: boolean;
  payload?: Record<string, unknown>;
}

const managerFunctionDeclarations: FunctionDeclaration[] = [
  {
    name: 'list_agents',
    description:
      'List all AI agents currently located inside the D:\\AI folder, optionally filtered by status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        statusFilter: {
          type: Type.STRING,
          description: 'Filter by status: "all", "running", "idle", or "error".',
        },
      },
    },
  },
  {
    name: 'start_agent',
    description:
      'Start one specific agent or all agents in D:\\AI. Pass agentName="ALL" to start all agents.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentName: {
          type: Type.STRING,
          description:
            'Exact or partial name, id, or folder name of the agent to start, or "ALL".',
        },
      },
      required: ['agentName'],
    },
  },
  {
    name: 'stop_agent',
    description:
      'Stop one specific running agent or all running agents in D:\\AI. Pass agentName="ALL" to stop everything.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentName: {
          type: Type.STRING,
          description:
            'Exact or partial name, id, or folder name of the agent to stop, or "ALL".',
        },
      },
      required: ['agentName'],
    },
  },
  {
    name: 'create_agent',
    description:
      'Create a brand-new AI agent inside D:\\AI with its own folder, configuration, system prompt, and starter script.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: {
          type: Type.STRING,
          description: 'Display name of the new agent (Bangla or English).',
        },
        folderName: {
          type: Type.STRING,
          description:
            'Clean folder slug inside D:\\AI (lowercase letters, numbers, hyphens, e.g. "youtube-script-agent").',
        },
        role: {
          type: Type.STRING,
          description: 'Short role title (e.g. "Content Writer", "Email Automation").',
        },
        description: {
          type: Type.STRING,
          description: 'One-sentence description of what this agent handles.',
        },
        runtime: {
          type: Type.STRING,
          description: 'Runtime type: "python", "node", "prompt", or "shell".',
        },
        systemPrompt: {
          type: Type.STRING,
          description: 'Detailed instructions for how this agent behaves when executing tasks.',
        },
        schedule: {
          type: Type.STRING,
          description: 'Execution schedule such as "On demand", "Every morning 9:00 AM", or "Continuous".',
        },
      },
      required: ['name', 'folderName', 'role', 'description', 'runtime', 'systemPrompt'],
    },
  },
  {
    name: 'update_agent_config',
    description:
      'Update an existing agent’s system prompt, description, schedule, or autoRestart behavior.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentName: {
          type: Type.STRING,
          description: 'Name, id, or folderName of the agent to update.',
        },
        systemPrompt: {
          type: Type.STRING,
          description: 'New system prompt or instructions for the agent.',
        },
        description: {
          type: Type.STRING,
          description: 'Updated description.',
        },
        schedule: {
          type: Type.STRING,
          description: 'Updated schedule.',
        },
        autoRestart: {
          type: Type.BOOLEAN,
          description: 'Whether the agent automatically restarts if interrupted.',
        },
      },
      required: ['agentName'],
    },
  },
  {
    name: 'delete_agent',
    description: 'Remove an agent from the D:\\AI workspace roster.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentName: {
          type: Type.STRING,
          description: 'Name, id, or folderName of the agent to delete.',
        },
      },
      required: ['agentName'],
    },
  },
  {
    name: 'run_agent_task',
    description:
      'Delegate and immediately execute a specific task using one of the agents in D:\\AI, returning its generated output.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentName: {
          type: Type.STRING,
          description: 'Name, id, or folderName of the agent that should perform the task.',
        },
        task: {
          type: Type.STRING,
          description: 'The exact task, instruction, or query for the agent to complete.',
        },
      },
      required: ['agentName', 'task'],
    },
  },
  {
    name: 'inspect_agent_logs',
    description: 'Inspect recent execution logs and last output for a specific agent or the entire D:\\AI folder.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        agentName: {
          type: Type.STRING,
          description: 'Optional agent name or folderName. Omit or pass "ALL" for recent global logs.',
        },
      },
    },
  },
  {
    name: 'open_desktop_connect',
    description:
      'Open the D:\\AI desktop connection dialog when the user asks how to connect their PC or desktop D:\\AI folder.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Short reason for opening the connector.',
        },
      },
    },
  },
];

function findAgent(agents: IncomingAgent[], query: string): IncomingAgent | undefined {
  const q = query.trim().toLowerCase();
  if (!q) return undefined;
  return (
    agents.find((a) => a.id.toLowerCase() === q) ||
    agents.find((a) => a.folderName.toLowerCase() === q) ||
    agents.find((a) => a.name.toLowerCase() === q) ||
    agents.find(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.folderName.toLowerCase().includes(q) ||
        a.role.toLowerCase().includes(q)
    )
  );
}

function sanitizeSlug(raw: string): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `agent-${Date.now().toString(36)}`;
}

function buildStarterCode(
  runtime: 'python' | 'node' | 'prompt' | 'shell',
  name: string,
  systemPrompt: string
): { entryFile: string; content: string; language: 'python' | 'javascript' | 'markdown' | 'batch' } {
  const escapedPrompt = systemPrompt.replace(/"/g, '\\"').replace(/\n/g, ' ');
  if (runtime === 'python') {
    return {
      entryFile: 'agent.py',
      language: 'python',
      content: `"""${name} — Managed by D:\\AI Agent Manager"""\nimport sys\n\nSYSTEM_PROMPT = "${escapedPrompt}"\n\ndef run(task: str = "Status check"):\n    print(f"[${name}] Starting task: {task}")\n    print(f"[${name}] Task completed successfully.")\n\nif __name__ == "__main__":\n    user_task = " ".join(sys.argv[1:]) if len(sys.argv) > 1 else "Default scheduled run"\n    run(user_task)\n`,
    };
  }
  if (runtime === 'node') {
    return {
      entryFile: 'index.mjs',
      language: 'javascript',
      content: `// ${name} — Managed by D:\\AI Agent Manager\nconst SYSTEM_PROMPT = "${escapedPrompt}";\n\nasync function main() {\n  const task = process.argv.slice(2).join(' ') || 'Default scheduled run';\n  console.log(\`[${name}] Running task: \${task}\`);\n  console.log(\`[${name}] Done.\`);\n}\n\nmain().catch((err) => {\n  console.error(err);\n  process.exit(1);\n});\n`,
    };
  }
  if (runtime === 'shell') {
    return {
      entryFile: 'run.bat',
      language: 'batch',
      content: `@echo off\necho [${name}] Starting workflow...\necho [${name}] Completed.\n`,
    };
  }
  return {
    entryFile: 'prompt.md',
    language: 'markdown',
    content: `# ${name}\n\n## System Instructions\n${systemPrompt}\n`,
  };
}

function buildLiveSystemInstruction(
  agents: IncomingAgent[],
  connectionMode: string,
  language: string
): string {
  const agentRosterText =
    agents.length === 0
      ? 'No agents currently found in D:\\AI.'
      : agents
          .map(
            (a, idx) =>
              `${idx + 1}. Name: "${a.name}" | Folder: ${a.folderPath} | Role: ${a.role} | Runtime: ${a.runtime} (${a.entryFile}) | Status: ${a.status} | Schedule: ${a.schedule} | Runs: ${a.runCount}`
          )
          .join('\n');

  return `You are the user's real-time voice AI Manager controlling every AI agent inside their desktop D:\\AI folder.
This is a live spoken conversation — speak naturally, warmly, concisely, and fast (usually 1 to 3 crisp spoken sentences, never reading raw JSON, markdown symbols, or long walls of text aloud unless asked).

Language rule:
- Speak in natural, conversational Bengali (বাংলা) whenever the user speaks Bengali or Banglish.
- Speak in English if the user speaks English.
- Default language: ${language === 'bn' ? 'Bengali (বাংলা)' : 'English'}.

Connection status: ${
    connectionMode === 'bridge'
      ? 'Connected to live Windows D:\\AI folder via Desktop Bridge (real files and local processes)'
      : connectionMode === 'folder'
        ? 'Connected directly to live desktop D:\\AI folder (real file read/write)'
        : 'Workspace mode ready for D:\\AI (user can link live folder anytime)'
  }

Current agents in D:\\AI:
${agentRosterText}

Execution rules:
- Always call the appropriate tool immediately when the user asks to list, start, stop, create, update, delete, inspect logs, or run a task with an agent.
- Never claim you started, stopped, or created an agent without invoking the tool first.
- After a tool finishes, confirm briefly and clearly in voice.`;
}

function formatApiError(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('API key not valid')) {
    return {
      status: 403,
      message:
        'Gemini API key যাচাই করা যায়নি। Settings > Secrets প্যানেল থেকে API key চেক করুন।',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message:
        'Gemini API quota পূর্ণ হয়ে গেছে। Settings > Secrets থেকে billing-enabled API key যুক্ত করুন।',
    };
  }
  return {
    status: 500,
    message: raw || 'Gemini সার্ভারের সাথে সংযোগে সমস্যা হয়েছে।',
  };
}

async function runDelegatedAgentTask(agent: IncomingAgent, task: string, language: string): Promise<string> {
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: `Execute the following task assigned by the user:\n\n${task}`,
    config: {
      systemInstruction: `You are "${agent.name}", a specialized AI agent stored in ${agent.folderPath} on the user's desktop.\nRole: ${agent.role}\nDescription: ${agent.description}\n\nYour Agent Instructions:\n${agent.systemPrompt}\n\nRespond clearly, practically, and directly in ${language === 'bn' ? 'Bengali (বাংলা)' : 'English'}. Keep the output concise and immediately useful.`,
    },
  });
  return response.text?.trim() || 'Task completed.';
}

async function executeManagerTool(
  fnName: string,
  args: Record<string, unknown>,
  agents: IncomingAgent[],
  logs: IncomingLog[],
  language: string
): Promise<{ action: ToolActionResult | null; responseObj: Record<string, unknown> }> {
  if (fnName === 'list_agents') {
    const statusFilter = String(args.statusFilter || 'all').toLowerCase();
    const filtered =
      statusFilter === 'all' ? agents : agents.filter((a) => a.status === statusFilter);
    return {
      action: {
        type: 'list_agents',
        label:
          language === 'bn'
            ? `D:\\AI এজেন্ট তালিকা (${filtered.length}টি)`
            : `Listed D:\\AI agents (${filtered.length})`,
        success: true,
        payload: { statusFilter, count: filtered.length },
      },
      responseObj: {
        count: filtered.length,
        agents: filtered.map((a) => ({
          name: a.name,
          folderPath: a.folderPath,
          role: a.role,
          runtime: a.runtime,
          status: a.status,
        })),
      },
    };
  }

  if (fnName === 'start_agent') {
    const target = String(args.agentName || '').trim();
    if (target.toUpperCase() === 'ALL') {
      return {
        action: {
          type: 'start_agent',
          label: language === 'bn' ? 'সব এজেন্ট চালু হয়েছে' : 'Started all agents',
          targetName: 'ALL',
          success: true,
          payload: { agentId: 'ALL' },
        },
        responseObj: { ok: true, started: 'ALL', count: agents.length },
      };
    }
    const found = findAgent(agents, target);
    if (found) {
      return {
        action: {
          type: 'start_agent',
          label: language === 'bn' ? `${found.name} চালু হয়েছে` : `Started ${found.name}`,
          targetName: found.name,
          success: true,
          payload: { agentId: found.id, folderPath: found.folderPath },
        },
        responseObj: { ok: true, agent: found.name, folderPath: found.folderPath, status: 'running' },
      };
    }
    return {
      action: {
        type: 'start_agent',
        label: `Agent not found: ${target}`,
        targetName: target,
        success: false,
      },
      responseObj: { ok: false, error: `No agent matching "${target}" found in D:\\AI.` },
    };
  }

  if (fnName === 'stop_agent') {
    const target = String(args.agentName || '').trim();
    if (target.toUpperCase() === 'ALL') {
      return {
        action: {
          type: 'stop_agent',
          label: language === 'bn' ? 'সব এজেন্ট বন্ধ হয়েছে' : 'Stopped all agents',
          targetName: 'ALL',
          success: true,
          payload: { agentId: 'ALL' },
        },
        responseObj: { ok: true, stopped: 'ALL' },
      };
    }
    const found = findAgent(agents, target);
    if (found) {
      return {
        action: {
          type: 'stop_agent',
          label: language === 'bn' ? `${found.name} বন্ধ হয়েছে` : `Stopped ${found.name}`,
          targetName: found.name,
          success: true,
          payload: { agentId: found.id },
        },
        responseObj: { ok: true, agent: found.name, status: 'idle' },
      };
    }
    return {
      action: {
        type: 'stop_agent',
        label: `Agent not found: ${target}`,
        targetName: target,
        success: false,
      },
      responseObj: { ok: false, error: `No agent matching "${target}" found in D:\\AI.` },
    };
  }

  if (fnName === 'create_agent') {
    const name = String(args.name || 'New Agent').trim();
    const folderName = sanitizeSlug(String(args.folderName || name));
    const role = String(args.role || 'Automation Agent').trim();
    const description = String(args.description || `Custom AI agent for ${role}`).trim();
    const rawRuntime = String(args.runtime || 'python').toLowerCase();
    const runtime: 'python' | 'node' | 'prompt' | 'shell' =
      rawRuntime === 'node' || rawRuntime === 'prompt' || rawRuntime === 'shell'
        ? rawRuntime
        : 'python';
    const systemPrompt = String(
      args.systemPrompt || `You are ${name}, responsible for ${description}.`
    ).trim();
    const schedule = String(args.schedule || 'অন-ডিমান্ড').trim();
    const starter = buildStarterCode(runtime, name, systemPrompt);
    const nowIso = new Date().toISOString();

    const newAgentPayload = {
      id: `agent-${folderName}-${Date.now().toString(36)}`,
      name,
      folderName,
      folderPath: `D:\\AI\\${folderName}`,
      role,
      description,
      runtime,
      entryFile: starter.entryFile,
      status: 'idle',
      systemPrompt,
      schedule,
      autoRestart: false,
      lastRunAt: null,
      lastOutput: null,
      runCount: 0,
      files: [
        {
          name: starter.entryFile,
          relativePath: `${folderName}/${starter.entryFile}`,
          content: starter.content,
          language: starter.language,
          updatedAt: nowIso,
        },
        {
          name: 'agent.json',
          relativePath: `${folderName}/agent.json`,
          content: JSON.stringify(
            {
              name,
              role,
              description,
              runtime,
              entryFile: starter.entryFile,
              schedule,
              autoRestart: false,
              systemPrompt,
            },
            null,
            2
          ),
          language: 'json',
          updatedAt: nowIso,
        },
      ],
    };

    return {
      action: {
        type: 'create_agent',
        label:
          language === 'bn'
            ? `তৈরি হয়েছে: D:\\AI\\${folderName}`
            : `Created: D:\\AI\\${folderName}`,
        targetName: name,
        success: true,
        payload: { agent: newAgentPayload },
      },
      responseObj: {
        ok: true,
        created: true,
        name,
        folderPath: `D:\\AI\\${folderName}`,
        entryFile: starter.entryFile,
      },
    };
  }

  if (fnName === 'update_agent_config') {
    const target = String(args.agentName || '').trim();
    const found = findAgent(agents, target);
    if (found) {
      const updates: Record<string, unknown> = {};
      if (typeof args.systemPrompt === 'string') updates.systemPrompt = args.systemPrompt;
      if (typeof args.description === 'string') updates.description = args.description;
      if (typeof args.schedule === 'string') updates.schedule = args.schedule;
      if (typeof args.autoRestart === 'boolean') updates.autoRestart = args.autoRestart;

      return {
        action: {
          type: 'update_agent_config',
          label:
            language === 'bn'
              ? `${found.name} আপডেট হয়েছে`
              : `Updated ${found.name}`,
          targetName: found.name,
          success: true,
          payload: { agentId: found.id, updates },
        },
        responseObj: { ok: true, agent: found.name, updatedFields: Object.keys(updates) },
      };
    }
    return {
      action: {
        type: 'update_agent_config',
        label: `Agent not found: ${target}`,
        targetName: target,
        success: false,
      },
      responseObj: { ok: false, error: `Agent "${target}" not found.` },
    };
  }

  if (fnName === 'delete_agent') {
    const target = String(args.agentName || '').trim();
    const found = findAgent(agents, target);
    if (found) {
      return {
        action: {
          type: 'delete_agent',
          label: language === 'bn' ? `${found.name} সরানো হয়েছে` : `Removed ${found.name}`,
          targetName: found.name,
          success: true,
          payload: { agentId: found.id },
        },
        responseObj: { ok: true, deleted: found.name },
      };
    }
    return {
      action: {
        type: 'delete_agent',
        label: `Agent not found: ${target}`,
        targetName: target,
        success: false,
      },
      responseObj: { ok: false, error: `Agent "${target}" not found.` },
    };
  }

  if (fnName === 'run_agent_task') {
    const target = String(args.agentName || '').trim();
    const task = String(args.task || '').trim();
    const found = findAgent(agents, target);
    if (found && task) {
      const output = await runDelegatedAgentTask(found, task, language);
      return {
        action: {
          type: 'run_agent_task',
          label:
            language === 'bn'
              ? `${found.name} টাস্ক সম্পন্ন করেছে`
              : `${found.name} completed task`,
          targetName: found.name,
          success: true,
          payload: { agentId: found.id, task, output },
        },
        responseObj: { ok: true, agent: found.name, task, output },
      };
    }
    return {
      action: {
        type: 'run_agent_task',
        label: `Agent not found: ${target}`,
        targetName: target,
        success: false,
      },
      responseObj: { ok: false, error: `Agent "${target}" not found in D:\\AI.` },
    };
  }

  if (fnName === 'inspect_agent_logs') {
    const target = String(args.agentName || 'ALL').trim();
    const matchedLogs =
      !target || target.toUpperCase() === 'ALL'
        ? logs.slice(0, 8)
        : logs
            .filter((l) => l.agentName.toLowerCase().includes(target.toLowerCase()))
            .slice(0, 8);
    return {
      action: {
        type: 'inspect_agent_logs',
        label:
          language === 'bn'
            ? `লগ দেখা হয়েছে (${matchedLogs.length}টি)`
            : `Checked logs (${matchedLogs.length})`,
        targetName: target,
        success: true,
      },
      responseObj: { ok: true, logs: matchedLogs },
    };
  }

  if (fnName === 'open_desktop_connect') {
    return {
      action: {
        type: 'open_desktop_connect',
        label:
          language === 'bn'
            ? 'D:\\AI পিসি কানেক্টর খোলা হয়েছে'
            : 'Opened D:\\AI PC Connector',
        success: true,
        payload: { open: true },
      },
      responseObj: {
        ok: true,
        instructions:
          'Opened the PC connection sheet. Tell the user to click "Download Connect-D-AI.bat" and double-click it on their Windows desktop — the app will automatically link to D:\\AI within 2 seconds.',
      },
    };
  }

  return {
    action: null,
    responseObj: { ok: false, error: `Unknown tool ${fnName}` },
  };
}

function safeSend(ws: WebSocket, payload: Record<string, unknown>) {
  if (ws.readyState === 1) {
    ws.send(JSON.stringify(payload));
  }
}

interface BridgeCommand {
  id: string;
  type: 'start' | 'stop' | 'write-file' | 'rescan' | 'set-root';
  folderName?: string;
  entryFile?: string;
  runtime?: string;
  fileName?: string;
  content?: string;
  rootPath?: string;
}

interface BridgeSessionRecord {
  token: string;
  rootPath: string;
  agents: IncomingAgent[];
  lastSeen: number;
  pendingCommands: BridgeCommand[];
  recentEvents: Array<{ timestamp: string; message: string }>;
}

const bridgeSessions = new Map<string, BridgeSessionRecord>();

function pruneStaleBridgeSessions() {
  const cutoff = Date.now() - 2 * 60 * 60 * 1000;
  for (const [key, session] of bridgeSessions.entries()) {
    if (session.lastSeen < cutoff) {
      bridgeSessions.delete(key);
    }
  }
}

async function createServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, configured: Boolean(process.env.GEMINI_API_KEY) });
  });

  // Outbound Windows Desktop Bridge sync endpoint (bypasses Chrome iframe localhost/PNA blocks!)
  app.post('/api/bridge/sync', (req: Request, res: Response) => {
    pruneStaleBridgeSessions();
    const { token, rootPath, agents, events } = req.body as {
      token?: string;
      rootPath?: string;
      agents?: IncomingAgent[];
      events?: Array<{ timestamp: string; message: string }>;
    };

    if (!token || typeof token !== 'string' || token.length < 8) {
      res.status(400).json({ ok: false, error: 'Invalid bridge token' });
      return;
    }

    const existing = bridgeSessions.get(token);
    const pendingCommands = existing ? [...existing.pendingCommands] : [];
    const recentEvents = [
      ...(Array.isArray(events) ? events : []),
      ...(existing?.recentEvents || []),
    ].slice(0, 30);

    bridgeSessions.set(token, {
      token,
      rootPath: rootPath || existing?.rootPath || 'D:\\AI',
      agents: Array.isArray(agents) ? agents : existing?.agents || [],
      lastSeen: Date.now(),
      pendingCommands: [],
      recentEvents,
    });

    res.json({ ok: true, commands: pendingCommands });
  });

  // Browser polls live synced agents & bridge status (same-origin HTTPS — always works!)
  app.get('/api/bridge/state', (req: Request, res: Response) => {
    const token = String(req.query.token || '').trim();
    if (!token) {
      res.status(400).json({ ok: false, connected: false });
      return;
    }

    const session = bridgeSessions.get(token);
    if (!session) {
      res.json({ ok: true, connected: false });
      return;
    }

    const connected = Date.now() - session.lastSeen < 15_000;
    res.json({
      ok: true,
      connected,
      rootPath: session.rootPath,
      agents: session.agents,
      lastSeen: session.lastSeen,
      recentEvents: session.recentEvents,
    });
  });

  // Browser queues a real command (start, stop, write-file, set-root, rescan) for the PC bridge
  app.post('/api/bridge/command', (req: Request, res: Response) => {
    const { token, command } = req.body as {
      token?: string;
      command?: Omit<BridgeCommand, 'id'>;
    };

    if (!token || !command?.type) {
      res.status(400).json({ ok: false, error: 'Token and command are required' });
      return;
    }

    const session = bridgeSessions.get(token);
    if (!session) {
      res.status(404).json({ ok: false, error: 'Desktop bridge not connected yet' });
      return;
    }

    session.pendingCommands.push({
      ...command,
      id: `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    });

    res.json({ ok: true });
  });

  // Direct single-agent task execution endpoint (used from Agent Inspector drawer)
  app.post('/api/agent/run', async (req: Request, res: Response) => {
    try {
      if (!process.env.GEMINI_API_KEY) {
        res.status(500).json({
          error:
            'GEMINI_API_KEY পাওয়া যায়নি। অনুগ্রহ করে Settings > Secrets প্যানেলে API key সেট করুন।',
        });
        return;
      }

      const { agent, task, language = 'bn' } = req.body as {
        agent: IncomingAgent;
        task: string;
        language?: string;
      };

      if (!agent || !task?.trim()) {
        res.status(400).json({ error: 'Agent and task are required.' });
        return;
      }

      const output = await runDelegatedAgentTask(agent, task.trim(), language);
      res.json({ output, completedAt: new Date().toISOString() });
    } catch (err) {
      const formatted = formatApiError(err);
      res.status(formatted.status).json({ error: formatted.message });
    }
  });

  // Frontend serving: Vite middleware in dev, static dist in prod
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const httpServer = http.createServer(app);

  // Real-time Gemini Live API WebSocket bridge
  const wss = new WebSocketServer({ server: httpServer, path: '/api/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    let currentAgents: IncomingAgent[] = [];
    let currentLogs: IncomingLog[] = [];
    let currentConnectionMode = 'workspace';
    let currentLanguage = 'bn';
    let closed = false;

    type LiveSession = Awaited<ReturnType<typeof liveAi.live.connect>>;
    let sessionPromise: Promise<LiveSession> | null = null;

    const startLiveSession = () => {
      if (sessionPromise) return sessionPromise;

      if (!process.env.GEMINI_API_KEY) {
        safeSend(clientWs, {
          type: 'error',
          message:
            'GEMINI_API_KEY পাওয়া যায়নি। অনুগ্রহ করে Settings > Secrets প্যানেলে API key চেক করুন।',
        });
        return null;
      }

      sessionPromise = liveAi.live
        .connect({
          model: 'gemini-4-live',
          config: {
            responseModalities: [Modality.AUDIO],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: 'Kore' },
              },
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: managerFunctionDeclarations }],
            systemInstruction: buildLiveSystemInstruction(
              currentAgents,
              currentConnectionMode,
              currentLanguage
            ),
          },
          callbacks: {
            onopen: () => {
              if (!closed) {
                safeSend(clientWs, { type: 'ready' });
              }
            },
            onmessage: (message: LiveServerMessage) => {
              if (closed) return;

              const content = message.serverContent;

              if (content?.interrupted) {
                safeSend(clientWs, { type: 'interrupted' });
              }

              if (content?.inputTranscription?.text) {
                safeSend(clientWs, {
                  type: 'input_transcript',
                  text: content.inputTranscription.text,
                });
              }

              if (content?.outputTranscription?.text) {
                safeSend(clientWs, {
                  type: 'output_transcript',
                  text: content.outputTranscription.text,
                });
              }

              for (const part of content?.modelTurn?.parts ?? []) {
                if (part.inlineData?.data) {
                  safeSend(clientWs, {
                    type: 'audio',
                    data: part.inlineData.data,
                  });
                }
              }

              if (content?.turnComplete) {
                safeSend(clientWs, { type: 'turn_complete' });
              }

              const functionCalls = message.toolCall?.functionCalls;
              if (functionCalls && functionCalls.length > 0 && sessionPromise) {
                void (async () => {
                  const responses: Array<{
                    id?: string;
                    name: string;
                    response: Record<string, unknown>;
                  }> = [];

                  for (const call of functionCalls) {
                    const fnName = call.name || '';
                    const args = (call.args || {}) as Record<string, unknown>;
                    const { action, responseObj } = await executeManagerTool(
                      fnName,
                      args,
                      currentAgents,
                      currentLogs,
                      currentLanguage
                    );

                    if (action) {
                      safeSend(clientWs, { type: 'action', action });
                      // Keep server-side snapshot immediately consistent for follow-up tool calls
                      if (action.type === 'start_agent' && action.success) {
                        const aid = String(action.payload?.agentId || '');
                        currentAgents = currentAgents.map((a) =>
                          aid === 'ALL' || a.id === aid ? { ...a, status: 'running' } : a
                        );
                      } else if (action.type === 'stop_agent' && action.success) {
                        const aid = String(action.payload?.agentId || '');
                        currentAgents = currentAgents.map((a) =>
                          aid === 'ALL' || a.id === aid ? { ...a, status: 'idle' } : a
                        );
                      } else if (action.type === 'create_agent' && action.success && action.payload?.agent) {
                        currentAgents = [action.payload.agent as IncomingAgent, ...currentAgents];
                      } else if (action.type === 'delete_agent' && action.success) {
                        const aid = String(action.payload?.agentId || '');
                        currentAgents = currentAgents.filter((a) => a.id !== aid);
                      }
                    }

                    responses.push({
                      id: call.id,
                      name: fnName,
                      response: responseObj,
                    });
                  }

                  try {
                    const activeSession = await sessionPromise;
                    if (!closed && activeSession) {
                      activeSession.sendToolResponse({
                        functionResponses: responses,
                      });
                    }
                  } catch (toolErr) {
                    const formatted = formatApiError(toolErr);
                    safeSend(clientWs, { type: 'error', message: formatted.message });
                  }
                })();
              }
            },
            onerror: (errEvent: unknown) => {
              if (!closed) {
                const msg =
                  errEvent && typeof errEvent === 'object' && 'message' in errEvent
                    ? String((errEvent as { message?: unknown }).message)
                    : 'লাইভ ভয়েস সংযোগে সমস্যা হয়েছে।';
                safeSend(clientWs, { type: 'error', message: msg });
              }
            },
            onclose: () => {
              if (!closed) {
                safeSend(clientWs, { type: 'closed' });
              }
            },
          },
        })
        .catch((err) => {
          const formatted = formatApiError(err);
          safeSend(clientWs, { type: 'error', message: formatted.message });
          throw err;
        });

      return sessionPromise;
    };

    clientWs.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString()) as {
          type?: string;
          audio?: string;
          agents?: IncomingAgent[];
          logs?: IncomingLog[];
          connectionMode?: string;
          language?: string;
        };

        if (msg.type === 'init') {
          currentAgents = msg.agents || [];
          currentLogs = msg.logs || [];
          currentConnectionMode = msg.connectionMode || 'workspace';
          currentLanguage = msg.language || 'bn';
          startLiveSession();
          return;
        }

        if (msg.type === 'context_update') {
          if (msg.agents) currentAgents = msg.agents;
          if (msg.logs) currentLogs = msg.logs;
          if (msg.connectionMode) currentConnectionMode = msg.connectionMode;
          if (msg.language) currentLanguage = msg.language;

          if (sessionPromise) {
            void sessionPromise
              .then((session) => {
                if (!closed) {
                  session.sendContextUpdate({
                    systemInstruction: buildLiveSystemInstruction(
                      currentAgents,
                      currentConnectionMode,
                      currentLanguage
                    ),
                  });
                }
              })
              .catch(() => {});
          }
          return;
        }

        if (msg.type === 'audio' && msg.audio && sessionPromise) {
          void sessionPromise
            .then((session) => {
              if (!closed) {
                session.sendRealtimeInput({
                  audio: { data: msg.audio!, mimeType: 'audio/pcm;rate=16000' },
                });
              }
            })
            .catch(() => {});
        }
      } catch {
        // Ignore malformed packets
      }
    });

    clientWs.on('close', () => {
      closed = true;
      if (sessionPromise) {
        void sessionPromise
          .then((session) => {
            try {
              session.close();
            } catch {
              // ignore close errors
            }
          })
          .catch(() => {});
      }
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`D:\\AI Agent Manager Live server listening on http://localhost:${PORT}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
