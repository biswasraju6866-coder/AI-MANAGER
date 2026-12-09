import { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  FileCode2,
  FolderOpen,
  HardDrive,
  Plus,
  RefreshCw,
  Save,
} from 'lucide-react';
import type { AgentRecord, AppLanguage, ConnectionMode } from '../types/agent';

interface FilesViewProps {
  agents: AgentRecord[];
  initialAgentId: string | null;
  connectionMode: ConnectionMode;
  connectedFolderLabel: string;
  language: AppLanguage;
  onSaveFile: (agentId: string, fileName: string, content: string) => Promise<void>;
  onCreateFile: (agentId: string, fileName: string) => Promise<void>;
  onConnectFolder: () => void;
  onRefreshDisk: () => void;
  onOpenConnectModal: () => void;
}

export function FilesView({
  agents,
  initialAgentId,
  connectionMode,
  connectedFolderLabel,
  language,
  onSaveFile,
  onCreateFile,
  onConnectFolder,
  onRefreshDisk,
  onOpenConnectModal,
}: FilesViewProps) {
  const [activeAgentId, setActiveAgentId] = useState<string>(
    initialAgentId || agents[0]?.id || ''
  );
  const activeAgent = agents.find((a) => a.id === activeAgentId) || agents[0] || null;
  const [activeFileName, setActiveFileName] = useState<string>(
    activeAgent?.files[0]?.name || ''
  );
  const [draftContent, setDraftContent] = useState<string>(
    activeAgent?.files[0]?.content || ''
  );
  const [isDirty, setIsDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);
  const [addingFile, setAddingFile] = useState(false);
  const [newFileName, setNewFileName] = useState('');

  useEffect(() => {
    if (initialAgentId) {
      setActiveAgentId(initialAgentId);
      const found = agents.find((a) => a.id === initialAgentId);
      if (found && found.files[0]) {
        setActiveFileName(found.files[0].name);
        setDraftContent(found.files[0].content);
        setIsDirty(false);
      }
    }
  }, [initialAgentId, agents]);

  const currentFile =
    activeAgent?.files.find((f) => f.name === activeFileName) ||
    activeAgent?.files[0] ||
    null;

  const selectFile = (agentId: string, fileName: string) => {
    const ag = agents.find((a) => a.id === agentId);
    const fl = ag?.files.find((f) => f.name === fileName);
    setActiveAgentId(agentId);
    setActiveFileName(fileName);
    setDraftContent(fl?.content || '');
    setIsDirty(false);
  };

  const handleSave = async () => {
    if (!activeAgent || !currentFile) return;
    setSaving(true);
    try {
      await onSaveFile(activeAgent.id, currentFile.name, draftContent);
      setIsDirty(false);
    } finally {
      setSaving(false);
    }
  };

  const handleCreateNewFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeAgent || !newFileName.trim()) return;
    const cleaned = newFileName.trim().replace(/[\\/]/g, '');
    await onCreateFile(activeAgent.id, cleaned);
    setActiveFileName(cleaned);
    setDraftContent('');
    setIsDirty(false);
    setNewFileName('');
    setAddingFile(false);
  };

  const handleCopy = async () => {
    await navigator.clipboard.writeText(draftContent);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="flex flex-1 min-h-0 flex-col">
      {/* Folder Connection Bar */}
      <div className="px-6 py-3.5 border-b border-white/[0.08] bg-[#0B0D13] flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 text-sm">
          <HardDrive className="w-4 h-4 text-violet-400 shrink-0" />
          <span className="font-mono text-slate-200">{connectedFolderLabel}</span>
          <span className="text-slate-600" aria-hidden="true">
            ·
          </span>
          <span className="text-xs text-slate-400">
            {connectionMode === 'bridge'
              ? language === 'bn'
                ? 'ডেস্কটপ ব্রিজ সক্রিয় (রিয়েল প্রসেস ও ফাইল)'
                : 'Desktop Bridge Active (Live Process & Files)'
              : connectionMode === 'folder'
                ? language === 'bn'
                  ? 'সরাসরি ডিস্ক ফোল্ডার কানেক্টেড (রিড/রাইট)'
                  : 'Direct Disk Folder Connected (Read/Write)'
                : language === 'bn'
                  ? 'ওয়ার্কস্পেস মোড — নিচের বাটনে চাপ দিয়ে আপনার আসল D:\\AI ফোল্ডার যুক্ত করুন'
                  : 'Workspace mode — connect your real D:\\AI folder anytime'}
          </span>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          {connectionMode !== 'workspace' && (
            <button
              type="button"
              onClick={onRefreshDisk}
              className="px-3 py-1.5 rounded-lg border border-white/10 bg-[#131722] hover:bg-[#1B2130] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>{language === 'bn' ? 'রিফ্রেশ' : 'Rescan'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onConnectFolder}
            className="px-3.5 py-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <FolderOpen className="w-3.5 h-3.5" />
            <span>
              {language === 'bn' ? 'D:\\AI ফোল্ডার বাছাই করুন' : 'Pick D:\\AI Folder'}
            </span>
          </button>
          <button
            type="button"
            onClick={onOpenConnectModal}
            className="px-3 py-1.5 rounded-lg border border-white/10 bg-[#131722] hover:bg-[#1B2130] text-xs font-medium text-slate-300 whitespace-nowrap cursor-pointer"
          >
            {language === 'bn' ? 'ডেস্কটপ ব্রিজ' : 'Desktop Bridge'}
          </button>
        </div>
      </div>

      {/* Split Explorer & Code Editor */}
      <div className="flex flex-1 min-h-0 flex-col md:flex-row">
        {/* Tree */}
        <aside className="w-full md:w-72 border-b md:border-b-0 md:border-r border-white/[0.08] bg-[#0B0D13] overflow-y-auto shrink-0">
          <div className="p-4 space-y-5">
            {agents.map((agent) => (
              <div key={agent.id}>
                <div className="flex items-center justify-between gap-2 px-2 py-1 text-xs font-medium text-slate-400">
                  <span className="truncate font-mono text-slate-300">
                    {agent.folderName === '.' ? 'D:\\AI' : `${agent.folderName}/`}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveAgentId(agent.id);
                      setAddingFile(true);
                    }}
                    title={language === 'bn' ? 'নতুন ফাইল' : 'Add file'}
                    className="p-1 rounded hover:bg-white/[0.08] text-slate-500 hover:text-slate-200 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="mt-1 space-y-0.5">
                  {agent.files.map((file) => {
                    const selected =
                      activeAgent?.id === agent.id && currentFile?.name === file.name;
                    return (
                      <button
                        key={`${agent.id}-${file.name}`}
                        type="button"
                        onClick={() => selectFile(agent.id, file.name)}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-xs font-mono text-left cursor-pointer transition-colors ${
                          selected
                            ? 'bg-violet-500/15 text-violet-200'
                            : 'text-slate-400 hover:bg-white/[0.04] hover:text-slate-200'
                        }`}
                      >
                        <FileCode2 className="w-3.5 h-3.5 shrink-0 opacity-75" />
                        <span className="truncate">{file.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}

            {addingFile && activeAgent && (
              <form onSubmit={handleCreateNewFile} className="p-2 space-y-2 border-t border-white/[0.08]">
                <input
                  type="text"
                  autoFocus
                  value={newFileName}
                  onChange={(e) => setNewFileName(e.target.value)}
                  placeholder="prompt.md / task.py"
                  className="w-full h-8 px-2.5 rounded bg-[#131722] border border-white/15 text-xs font-mono text-white focus:outline-none focus:border-violet-500"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    className="px-2.5 py-1 rounded bg-violet-600 text-xs text-white cursor-pointer"
                  >
                    {language === 'bn' ? 'তৈরি' : 'Create'}
                  </button>
                  <button
                    type="button"
                    onClick={() => setAddingFile(false)}
                    className="px-2.5 py-1 rounded text-xs text-slate-400 hover:text-white cursor-pointer"
                  >
                    {language === 'bn' ? 'বাতিল' : 'Cancel'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </aside>

        {/* Editor */}
        <section className="flex-1 min-w-0 flex flex-col bg-[#07080C]">
          {activeAgent && currentFile ? (
            <>
              <div className="px-5 py-3 border-b border-white/[0.08] flex items-center justify-between gap-4">
                <div className="min-w-0 flex items-center gap-2 text-xs font-mono text-slate-300">
                  <span className="truncate">
                    {activeAgent.folderPath}\{currentFile.name}
                  </span>
                  {isDirty && (
                    <span className="text-amber-400 font-sans">
                      · {language === 'bn' ? 'সেভ করা হয়নি' : 'Unsaved'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="px-3 py-1.5 rounded-md border border-white/10 bg-[#0E1117] hover:bg-[#161B26] text-xs text-slate-300 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {copied ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>{copied ? (language === 'bn' ? 'কপি হয়েছে' : 'Copied') : (language === 'bn' ? 'কপি' : 'Copy')}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={!isDirty || saving}
                    className="px-3.5 py-1.5 rounded-md bg-violet-600 hover:bg-violet-500 disabled:opacity-40 text-xs font-medium text-white inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>
                      {saving
                        ? language === 'bn'
                          ? 'সেভ হচ্ছে...'
                          : 'Saving...'
                        : language === 'bn'
                          ? 'ফাইল সেভ করুন'
                          : 'Save File'}
                    </span>
                  </button>
                </div>
              </div>

              <textarea
                value={draftContent}
                onChange={(e) => {
                  setDraftContent(e.target.value);
                  setIsDirty(true);
                }}
                spellCheck={false}
                className="flex-1 w-full p-5 bg-transparent font-mono text-[13px] leading-6 text-slate-200 focus:outline-none resize-none"
              />
            </>
          ) : (
            <div className="flex-1 flex items-center justify-center p-8 text-sm text-slate-500">
              {language === 'bn'
                ? 'বাম দিক থেকে যেকোনো এজেন্টের ফাইল নির্বাচন করুন।'
                : 'Select a file from the D:\\AI folder tree to inspect or edit.'}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
