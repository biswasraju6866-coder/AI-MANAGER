export type AgentStatus = 'running' | 'idle' | 'error';

export type AgentRuntime = 'python' | 'node' | 'prompt' | 'shell';

export type ConnectionMode = 'workspace' | 'folder' | 'bridge';

export type AppLanguage = 'bn' | 'en';

export interface AgentFile {
  name: string;
  relativePath: string;
  content: string;
  language: 'python' | 'javascript' | 'typescript' | 'json' | 'markdown' | 'batch' | 'text';
  updatedAt: string;
}

export interface AgentRecord {
  id: string;
  name: string;
  folderName: string;
  folderPath: string;
  role: string;
  description: string;
  runtime: AgentRuntime;
  entryFile: string;
  status: AgentStatus;
  systemPrompt: string;
  schedule: string;
  autoRestart: boolean;
  lastRunAt: string | null;
  lastOutput: string | null;
  runCount: number;
  files: AgentFile[];
  fromDisk?: boolean;
}

export interface ActivityLog {
  id: string;
  timestamp: string;
  agentId: string | null;
  agentName: string;
  action: string;
  level: 'info' | 'success' | 'warning' | 'error';
  detail: string;
  output?: string;
}

export interface ToolActionSummary {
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

export interface ChatMessage {
  id: string;
  role: 'user' | 'manager';
  text: string;
  timestamp: string;
  actions?: ToolActionSummary[];
  viaVoice?: boolean;
  isError?: boolean;
}

export interface ManagerChatResponse {
  reply: string;
  actions: ToolActionSummary[];
}
