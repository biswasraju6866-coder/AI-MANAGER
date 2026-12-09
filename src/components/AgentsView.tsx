import { useState } from 'react';
import {
  FileCode2,
  Play,
  Plus,
  Search,
  Send,
  Square,
  Trash2,
  X,
} from 'lucide-react';
import type { AgentRecord, AgentStatus, AppLanguage } from '../types/agent';

interface AgentsViewProps {
  agents: AgentRecord[];
  selectedAgentId: string | null;
  language: AppLanguage;
  onSelectAgent: (agent: AgentRecord | null) => void;
  onToggleStatus: (agent: AgentRecord) => void;
  onUpdateAgent: (agentId: string, updates: Partial<AgentRecord>) => void;
  onDeleteAgent: (agentId: string) => void;
  onRunTask: (agent: AgentRecord, task: string) => Promise<void>;
  onOpenFilesForAgent: (agent: AgentRecord) => void;
  onOpenNewAgent: () => void;
}

export function AgentsView({
  agents,
  selectedAgentId,
  language,
  onSelectAgent,
  onToggleStatus,
  onUpdateAgent,
  onDeleteAgent,
  onRunTask,
  onOpenFilesForAgent,
  onOpenNewAgent,
}: AgentsViewProps) {
  const [filter, setFilter] = useState<'all' | AgentStatus>('all');
  const [search, setSearch] = useState('');
  const [taskInput, setTaskInput] = useState('');
  const [runningTask, setRunningTask] = useState(false);

  const selectedAgent = agents.find((a) => a.id === selectedAgentId) || null;

  const filteredAgents = agents.filter((a) => {
    if (filter !== 'all' && a.status !== filter) return false;
    if (!search.trim()) return true;
    const q = search.toLowerCase();
    return (
      a.name.toLowerCase().includes(q) ||
      a.folderPath.toLowerCase().includes(q) ||
      a.role.toLowerCase().includes(q) ||
      a.runtime.toLowerCase().includes(q)
    );
  });

  const handleRunTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedAgent || !taskInput.trim() || runningTask) return;
    setRunningTask(true);
    try {
      await onRunTask(selectedAgent, taskInput.trim());
      setTaskInput('');
    } finally {
      setRunningTask(false);
    }
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col lg:flex-row">
      {/* Main Agent Table */}
      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        {/* Filter & Search Toolbar */}
        <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 p-1 rounded-lg bg-[#0E1117] border border-white/[0.07]">
            {(['all', 'running', 'idle'] as const).map((tab) => {
              const active = filter === tab;
              const label =
                tab === 'all'
                  ? language === 'bn'
                    ? 'সব'
                    : 'All'
                  : tab === 'running'
                    ? language === 'bn'
                      ? 'চালু'
                      : 'Running'
                    : language === 'bn'
                      ? 'বন্ধ'
                      : 'Idle';
              return (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setFilter(tab)}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
                    active
                      ? 'bg-[#1D2333] text-white'
                      : 'text-slate-400 hover:text-slate-200'
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-3 flex-1 sm:flex-initial justify-end">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={language === 'bn' ? 'এজেন্ট খুঁজুন...' : 'Search agents...'}
                className="w-full h-9 pl-9 pr-3 rounded-lg bg-[#0E1117] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/70"
              />
            </div>

            <button
              type="button"
              onClick={onOpenNewAgent}
              className="h-9 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>{language === 'bn' ? 'নতুন এজেন্ট' : 'New Agent'}</span>
            </button>
          </div>
        </div>

        {/* Table Content */}
        <div className="flex-1 overflow-auto">
          {filteredAgents.length === 0 ? (
            <div className="px-6 py-16 text-center">
              <p className="text-sm text-slate-400">
                {language === 'bn'
                  ? 'কোনো এজেন্ট পাওয়া যায়নি। নতুন এজেন্ট তৈরি করুন অথবা সার্চ পরিবর্তন করুন।'
                  : 'No matching agents found. Create an agent or adjust your filter.'}
              </p>
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-white/[0.08] text-xs font-medium text-slate-400">
                  <th className="py-3 px-6">
                    {language === 'bn' ? 'এজেন্ট ও ফোল্ডার' : 'Agent & Folder'}
                  </th>
                  <th className="py-3 px-4 hidden md:table-cell">
                    {language === 'bn' ? 'রানটাইম' : 'Runtime'}
                  </th>
                  <th className="py-3 px-4">
                    {language === 'bn' ? 'অবস্থা' : 'Status'}
                  </th>
                  <th className="py-3 px-4 text-right tabular-nums hidden sm:table-cell">
                    {language === 'bn' ? 'রান' : 'Runs'}
                  </th>
                  <th className="py-3 px-6 text-right">
                    {language === 'bn' ? 'নিয়ন্ত্রণ' : 'Actions'}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/[0.06] text-sm">
                {filteredAgents.map((agent) => {
                  const isSelected = agent.id === selectedAgentId;
                  const isRunning = agent.status === 'running';
                  return (
                    <tr
                      key={agent.id}
                      onClick={() => onSelectAgent(agent)}
                      className={`cursor-pointer transition-colors ${
                        isSelected ? 'bg-violet-500/10' : 'hover:bg-white/[0.025]'
                      }`}
                    >
                      <td className="py-3.5 px-6">
                        <div className="font-medium text-slate-100">{agent.name}</div>
                        <div className="text-xs font-mono text-slate-500 mt-0.5">
                          {agent.folderPath}
                        </div>
                      </td>
                      <td className="py-3.5 px-4 hidden md:table-cell">
                        <div className="text-slate-300 capitalize">{agent.runtime}</div>
                        <div className="text-xs font-mono text-slate-500">{agent.entryFile}</div>
                      </td>
                      <td className="py-3.5 px-4">
                        <span
                          className={`text-xs font-medium ${
                            isRunning
                              ? 'text-emerald-400'
                              : agent.status === 'error'
                                ? 'text-rose-400'
                                : 'text-slate-400'
                          }`}
                        >
                          {isRunning
                            ? language === 'bn'
                              ? 'চালু আছে'
                              : 'Running'
                            : agent.status === 'error'
                              ? language === 'bn'
                                ? 'ত্রুটি'
                                : 'Error'
                              : language === 'bn'
                                ? 'বন্ধ'
                                : 'Idle'}
                        </span>
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono tabular-nums text-slate-300 hidden sm:table-cell">
                        {agent.runCount}
                      </td>
                      <td
                        className="py-3.5 px-6 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => onToggleStatus(agent)}
                            className="px-2.5 py-1.5 rounded-md border border-white/10 bg-[#131722] hover:bg-[#1B2130] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors"
                          >
                            {isRunning ? (
                              <>
                                <Square className="w-3 h-3 text-rose-400" />
                                <span>{language === 'bn' ? 'থামান' : 'Stop'}</span>
                              </>
                            ) : (
                              <>
                                <Play className="w-3 h-3 text-emerald-400" />
                                <span>{language === 'bn' ? 'চালান' : 'Start'}</span>
                              </>
                            )}
                          </button>

                          <button
                            type="button"
                            onClick={() => onOpenFilesForAgent(agent)}
                            title={language === 'bn' ? 'ফাইল দেখুন' : 'Open files'}
                            className="p-1.5 rounded-md border border-white/10 bg-[#131722] hover:bg-[#1B2130] text-slate-300 cursor-pointer"
                          >
                            <FileCode2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>
      </div>

      {/* Right Inspector Drawer */}
      {selectedAgent && (
        <aside className="w-full lg:w-[420px] border-t lg:border-t-0 lg:border-l border-white/[0.08] bg-[#0B0D13] flex flex-col min-h-0 shrink-0">
          <div className="px-5 py-4 border-b border-white/[0.08] flex items-center justify-between gap-3">
            <div className="min-w-0">
              <h3 className="text-base font-semibold text-white truncate">
                {selectedAgent.name}
              </h3>
              <p className="text-xs font-mono text-slate-500 truncate">
                {selectedAgent.folderPath}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onSelectAgent(null)}
              aria-label="Close inspector"
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-5 space-y-6">
            {/* Run Direct Task */}
            <form onSubmit={handleRunTask} className="space-y-2.5">
              <label className="block text-xs font-medium text-slate-300">
                {language === 'bn'
                  ? 'এই এজেন্টকে সরাসরি টাস্ক দিন'
                  : 'Run a direct task on this agent'}
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={taskInput}
                  onChange={(e) => setTaskInput(e.target.value)}
                  placeholder={
                    language === 'bn'
                      ? 'যেমন: আজকের কাজের সংক্ষিপ্ত রিপোর্ট লেখো...'
                      : 'e.g. Draft a quick summary...'
                  }
                  className="flex-1 h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/70"
                />
                <button
                  type="submit"
                  disabled={!taskInput.trim() || runningTask}
                  className="h-10 px-3.5 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>
                    {runningTask
                      ? language === 'bn'
                        ? 'চলছে...'
                        : 'Running...'
                      : language === 'bn'
                        ? 'চালান'
                        : 'Run'}
                  </span>
                </button>
              </div>
            </form>

            {/* Last Output */}
            {selectedAgent.lastOutput && (
              <div className="space-y-2">
                <div className="text-xs font-medium text-slate-400">
                  {language === 'bn' ? 'সর্বশেষ আউটপুট' : 'Latest Output'}
                </div>
                <div className="p-3.5 rounded-lg bg-[#11141E] border border-white/[0.07] text-xs leading-relaxed text-slate-200 whitespace-pre-wrap max-h-56 overflow-y-auto">
                  {selectedAgent.lastOutput}
                </div>
              </div>
            )}

            {/* Editable Instructions */}
            <div className="space-y-2">
              <label className="block text-xs font-medium text-slate-400">
                {language === 'bn' ? 'এজেন্ট নির্দেশনা (System Prompt)' : 'Agent System Prompt'}
              </label>
              <textarea
                rows={5}
                value={selectedAgent.systemPrompt}
                onChange={(e) =>
                  onUpdateAgent(selectedAgent.id, { systemPrompt: e.target.value })
                }
                className="w-full p-3 rounded-lg bg-[#131722] border border-white/10 text-xs leading-relaxed text-slate-200 focus:outline-none focus:border-violet-500/70 resize-y"
              />
            </div>

            {/* Schedule & Auto Restart */}
            <div className="space-y-3 pt-2 border-t border-white/[0.07]">
              <div>
                <label className="block text-xs font-medium text-slate-400 mb-1.5">
                  {language === 'bn' ? 'শিডিউল' : 'Schedule'}
                </label>
                <input
                  type="text"
                  value={selectedAgent.schedule}
                  onChange={(e) =>
                    onUpdateAgent(selectedAgent.id, { schedule: e.target.value })
                  }
                  className="w-full h-9 px-3 rounded-lg bg-[#131722] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-violet-500/70"
                />
              </div>

              <label className="flex items-center justify-between py-2 cursor-pointer">
                <span className="text-xs text-slate-300">
                  {language === 'bn'
                    ? 'বন্ধ হয়ে গেলে অটো রিস্টার্ট'
                    : 'Auto-restart on interruption'}
                </span>
                <input
                  type="checkbox"
                  checked={selectedAgent.autoRestart}
                  onChange={(e) =>
                    onUpdateAgent(selectedAgent.id, { autoRestart: e.target.checked })
                  }
                  className="w-4 h-4 accent-violet-500 rounded cursor-pointer"
                />
              </label>
            </div>

            {/* Footer actions */}
            <div className="pt-4 border-t border-white/[0.07] flex items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => onOpenFilesForAgent(selectedAgent)}
                className="px-3.5 py-2 rounded-lg border border-white/10 bg-[#131722] hover:bg-[#1B2130] text-xs font-medium text-slate-200 inline-flex items-center gap-2 cursor-pointer"
              >
                <FileCode2 className="w-4 h-4" />
                <span>{language === 'bn' ? 'ফাইল এডিট করুন' : 'Edit Files'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  onDeleteAgent(selectedAgent.id);
                  onSelectAgent(null);
                }}
                className="px-3 py-2 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>{language === 'bn' ? 'মুছে ফেলুন' : 'Remove'}</span>
              </button>
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}
