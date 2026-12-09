import { useState } from 'react';
import { X } from 'lucide-react';
import type { AgentRecord, AgentRuntime, AppLanguage } from '../types/agent';

interface NewAgentModalProps {
  open: boolean;
  language: AppLanguage;
  onClose: () => void;
  onCreate: (agent: AgentRecord) => Promise<void>;
}

export function NewAgentModal({
  open,
  language,
  onClose,
  onCreate,
}: NewAgentModalProps) {
  const [name, setName] = useState('');
  const [folderName, setFolderName] = useState('');
  const [role, setRole] = useState('');
  const [runtime, setRuntime] = useState<AgentRuntime>('python');
  const [schedule, setSchedule] = useState('অন-ডিমান্ড');
  const [systemPrompt, setSystemPrompt] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const slug = (folderName.trim() || name.trim())
    .toLowerCase()
    .replace(/[^a-z0-9-_]+/g, '-')
    .replace(/^-+|-+$/g, '') || `agent-${Date.now().toString(36)}`;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || submitting) return;
    setSubmitting(true);
    try {
      const nowIso = new Date().toISOString();
      const entryFile =
        runtime === 'python'
          ? 'agent.py'
          : runtime === 'node'
            ? 'index.mjs'
            : runtime === 'shell'
              ? 'run.bat'
              : 'prompt.md';

      const promptText =
        systemPrompt.trim() ||
        `You are ${name.trim()}, a dedicated agent in D:\\AI\\${slug}. Complete assigned tasks accurately and concisely.`;

      const starterContent =
        runtime === 'python'
          ? `"""${name.trim()} — D:\\AI\\${slug}"""\nimport sys\n\ndef run(task: str):\n    print(f"[${name.trim()}] Running: {task}")\n\nif __name__ == "__main__":\n    run(" ".join(sys.argv[1:]) or "Default run")\n`
          : runtime === 'node'
            ? `// ${name.trim()} — D:\\AI\\${slug}\nconst task = process.argv.slice(2).join(' ') || 'Default run';\nconsole.log('[${name.trim()}] Running:', task);\n`
            : runtime === 'shell'
              ? `@echo off\necho [${name.trim()}] Running task...\n`
              : `# ${name.trim()}\n\n${promptText}\n`;

      const fileLang =
        runtime === 'python'
          ? 'python'
          : runtime === 'node'
            ? 'javascript'
            : runtime === 'shell'
              ? 'batch'
              : 'markdown';

      const newAgent: AgentRecord = {
        id: `agent-${slug}-${Date.now().toString(36)}`,
        name: name.trim(),
        folderName: slug,
        folderPath: `D:\\AI\\${slug}`,
        role: role.trim() || `${runtime.toUpperCase()} Agent`,
        description: promptText.slice(0, 120),
        runtime,
        entryFile,
        status: 'idle',
        systemPrompt: promptText,
        schedule: schedule.trim() || 'অন-ডিমান্ড',
        autoRestart: false,
        lastRunAt: null,
        lastOutput: null,
        runCount: 0,
        files: [
          {
            name: entryFile,
            relativePath: `${slug}/${entryFile}`,
            content: starterContent,
            language: fileLang,
            updatedAt: nowIso,
          },
          {
            name: 'agent.json',
            relativePath: `${slug}/agent.json`,
            content: JSON.stringify(
              {
                name: name.trim(),
                role: role.trim() || `${runtime.toUpperCase()} Agent`,
                runtime,
                entryFile,
                schedule: schedule.trim() || 'অন-ডিমান্ড',
                systemPrompt: promptText,
              },
              null,
              2
            ),
            language: 'json',
            updatedAt: nowIso,
          },
        ],
      };

      await onCreate(newAgent);
      setName('');
      setFolderName('');
      setRole('');
      setSystemPrompt('');
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-lg rounded-xl bg-[#0E1117] border border-white/10 overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between">
          <h2 className="text-base font-semibold text-white">
            {language === 'bn' ? 'D:\\AI-এ নতুন এজেন্ট তৈরি করুন' : 'Create New Agent in D:\\AI'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {language === 'bn' ? 'এজেন্টের নাম' : 'Agent Name'}
              </label>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder={language === 'bn' ? 'যেমন: ইউটিউব স্ক্রিপ্ট এজেন্ট' : 'e.g. YouTube Script Agent'}
                className="w-full h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/70"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {language === 'bn' ? 'ফোল্ডারের নাম (D:\\AI\\...)' : 'Folder Name (D:\\AI\\...)'}
              </label>
              <input
                type="text"
                value={folderName}
                onChange={(e) => setFolderName(e.target.value)}
                placeholder={slug}
                className="w-full h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/70"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {language === 'bn' ? 'দায়িত্ব / রোল' : 'Role'}
              </label>
              <input
                type="text"
                value={role}
                onChange={(e) => setRole(e.target.value)}
                placeholder={language === 'bn' ? 'যেমন: অটোমেশন ও রাইটিং' : 'e.g. Content & Automation'}
                className="w-full h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/70"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-300 mb-1.5">
                {language === 'bn' ? 'রানটাইম' : 'Runtime'}
              </label>
              <select
                value={runtime}
                onChange={(e) => setRuntime(e.target.value as AgentRuntime)}
                className="w-full h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500/70"
              >
                <option value="python">Python (agent.py)</option>
                <option value="node">Node.js (index.mjs)</option>
                <option value="prompt">Prompt Agent (prompt.md)</option>
                <option value="shell">Windows Batch (run.bat)</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {language === 'bn' ? 'শিডিউল' : 'Schedule'}
            </label>
            <input
              type="text"
              value={schedule}
              onChange={(e) => setSchedule(e.target.value)}
              className="w-full h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm text-white focus:outline-none focus:border-violet-500/70"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-300 mb-1.5">
              {language === 'bn' ? 'নির্দেশনা (System Prompt)' : 'System Instructions'}
            </label>
            <textarea
              rows={4}
              value={systemPrompt}
              onChange={(e) => setSystemPrompt(e.target.value)}
              placeholder={
                language === 'bn'
                  ? 'এই এজেন্টটি কী কাজ করবে এবং কীভাবে উত্তর দেবে তা লিখুন...'
                  : 'Describe what this agent does and how it should respond...'
              }
              className="w-full p-3 rounded-lg bg-[#131722] border border-white/10 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-violet-500/70 resize-y"
            />
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg text-xs font-medium text-slate-400 hover:text-white cursor-pointer"
            >
              {language === 'bn' ? 'বাতিল' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={!name.trim() || submitting}
              className="px-4 py-2 rounded-lg bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-medium text-white cursor-pointer"
            >
              {submitting
                ? language === 'bn'
                  ? 'তৈরি হচ্ছে...'
                  : 'Creating...'
                : language === 'bn'
                  ? 'এজেন্ট তৈরি করুন'
                  : 'Create Agent'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
