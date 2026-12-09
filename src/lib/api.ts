import type { AgentRecord, AppLanguage } from '../types/agent';

export async function executeAgentTask(params: {
  agent: AgentRecord;
  task: string;
  language: AppLanguage;
}): Promise<{ output: string; completedAt: string }> {
  const res = await fetch('/api/agent/run', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(params),
  });
  const data = (await res.json()) as {
    output?: string;
    completedAt?: string;
    error?: string;
  };
  if (!res.ok || !data.output) {
    throw new Error(data.error || 'এজেন্ট টাস্ক চালানো যায়নি।');
  }
  return {
    output: data.output,
    completedAt: data.completedAt || new Date().toISOString(),
  };
}
