import { useState } from 'react';
import { Check, Copy, Trash2 } from 'lucide-react';
import type { ActivityLog, AgentRecord, AppLanguage } from '../types/agent';

interface LogsViewProps {
  logs: ActivityLog[];
  agents: AgentRecord[];
  language: AppLanguage;
  onClearLogs: () => void;
}

export function LogsView({
  logs,
  agents,
  language,
  onClearLogs,
}: LogsViewProps) {
  const [agentFilter, setAgentFilter] = useState<string>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const filtered =
    agentFilter === 'all'
      ? logs
      : logs.filter((l) => l.agentId === agentFilter || l.agentName === agentFilter);

  const handleCopy = async (id: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      <div className="px-6 py-4 border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <label htmlFor="log-agent-filter" className="text-xs text-slate-400">
            {language === 'bn' ? 'এজেন্ট ফিল্টার:' : 'Filter by agent:'}
          </label>
          <select
            id="log-agent-filter"
            value={agentFilter}
            onChange={(e) => setAgentFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-[#0E1117] border border-white/10 text-xs text-slate-200 focus:outline-none focus:border-violet-500/70 cursor-pointer"
          >
            <option value="all">
              {language === 'bn' ? `সব এজেন্ট (${logs.length})` : `All Agents (${logs.length})`}
            </option>
            {agents.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>

        {logs.length > 0 && (
          <button
            type="button"
            onClick={onClearLogs}
            className="px-3 py-1.5 rounded-lg border border-white/10 bg-[#0E1117] hover:bg-[#161B26] text-xs text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>{language === 'bn' ? 'লগ পরিষ্কার করুন' : 'Clear Logs'}</span>
          </button>
        )}
      </div>

      <div className="flex-1 overflow-y-auto divide-y divide-white/[0.06]">
        {filtered.length === 0 ? (
          <div className="px-6 py-16 text-center text-sm text-slate-500">
            {language === 'bn'
              ? 'এখনো কোনো কার্যকলাপ লগ জমা হয়নি। AI ম্যানেজারের সাথে কথা বললে সব লগ এখানে দেখা যাবে।'
              : 'No activity logs yet. Commands and agent outputs will appear here.'}
          </div>
        ) : (
          filtered.map((entry) => {
            const levelColor =
              entry.level === 'success'
                ? 'text-emerald-400'
                : entry.level === 'error'
                  ? 'text-rose-400'
                  : entry.level === 'warning'
                    ? 'text-amber-400'
                    : 'text-slate-400';

            return (
              <div key={entry.id} className="px-6 py-4 hover:bg-white/[0.02] transition-colors">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-100">{entry.agentName}</span>
                    <span className="text-slate-600" aria-hidden="true">
                      ·
                    </span>
                    <span className={`font-medium ${levelColor}`}>{entry.action}</span>
                  </div>
                  <span className="font-mono text-slate-500 tabular-nums">
                    {new Date(entry.timestamp).toLocaleString()}
                  </span>
                </div>

                <p className="mt-1.5 text-sm text-slate-300">{entry.detail}</p>

                {entry.output && (
                  <div className="mt-3 rounded-lg bg-[#0E1117] border border-white/[0.07] p-3.5">
                    <div className="flex items-center justify-between gap-2 mb-2">
                      <span className="text-[11px] text-slate-500">
                        {language === 'bn' ? 'এজেন্ট আউটপুট' : 'Agent Output'}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopy(entry.id, entry.output || '')}
                        className="text-[11px] text-slate-400 hover:text-violet-300 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {copiedId === entry.id ? (
                          <Check className="w-3 h-3 text-emerald-400" />
                        ) : (
                          <Copy className="w-3 h-3" />
                        )}
                        <span>
                          {copiedId === entry.id
                            ? language === 'bn'
                              ? 'কপি হয়েছে'
                              : 'Copied'
                            : language === 'bn'
                              ? 'কপি'
                              : 'Copy'}
                        </span>
                      </button>
                    </div>
                    <div className="text-xs leading-relaxed text-slate-200 whitespace-pre-wrap max-h-64 overflow-y-auto">
                      {entry.output}
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
