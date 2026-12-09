import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  Bot,
  Check,
  FolderCode,
  HardDrive,
  X,
} from 'lucide-react';
import type {
  ActivityLog,
  AgentRecord,
  AppLanguage,
  ConnectionMode,
  ToolActionSummary,
} from './types/agent';
import { DEFAULT_AGENTS, DEFAULT_LOGS } from './lib/defaultAgents';
import {
  BRIDGE_DEFAULT_URL,
  bridgeStartAgent,
  bridgeStopAgent,
  bridgeWriteFile,
  checkLocalBridge,
  createAgentOnDisk,
  fetchRelayState,
  getOrCreateBridgeToken,
  pickAndScanDirectory,
  scanDirectoryHandle,
  scanFileList,
  sendRelayCommand,
  writeAgentFileToDisk,
  type FSDirectoryHandle,
} from './lib/diskSync';
import { executeAgentTask } from './lib/api';
import {
  LiveVoiceClient,
  type LiveConnectionState,
} from './lib/liveVoice';
import { OrbAvatar } from './components/OrbAvatar';
import { AgentsView } from './components/AgentsView';
import { FilesView } from './components/FilesView';
import { LogsView } from './components/LogsView';
import { ConnectModal } from './components/ConnectModal';
import { NewAgentModal } from './components/NewAgentModal';

type DrawerTab = 'agents' | 'files' | 'logs';

const STORAGE_AGENTS_KEY = 'dai_manager_agents_v1';
const STORAGE_LOGS_KEY = 'dai_manager_logs_v1';

function loadStored<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export default function App() {
  const [language, setLanguage] = useState<AppLanguage>('bn');
  const [agents, setAgents] = useState<AgentRecord[]>(() =>
    loadStored(STORAGE_AGENTS_KEY, DEFAULT_AGENTS)
  );
  const [logs, setLogs] = useState<ActivityLog[]>(() =>
    loadStored(STORAGE_LOGS_KEY, DEFAULT_LOGS)
  );

  // Disk / Bridge connection state
  const [connectionMode, setConnectionMode] = useState<ConnectionMode>('workspace');
  const [connectedFolderLabel, setConnectedFolderLabel] = useState<string>('D:\\AI');
  const [bridgeUrl] = useState<string>(BRIDGE_DEFAULT_URL);
  const [bridgeToken] = useState<string>(() => getOrCreateBridgeToken());
  const dirHandleRef = useRef<FSDirectoryHandle | null>(null);
  const hasAutoOpenedBridgeRef = useRef<boolean>(false);

  // Slide-over D:\AI workspace drawer (hidden by default so screen stays pure voice orb)
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>('agents');
  const [selectedAgentId, setSelectedAgentId] = useState<string | null>(null);
  const [fileFocusAgentId, setFileFocusAgentId] = useState<string | null>(null);
  const [connectModalOpen, setConnectModalOpen] = useState(false);
  const [newAgentModalOpen, setNewAgentModalOpen] = useState(false);

  // Live real-time Gemini Voice state
  const [liveState, setLiveState] = useState<LiveConnectionState>('connecting');
  const [audioLevel, setAudioLevel] = useState(0);
  const [userCaption, setUserCaption] = useState('');
  const [managerCaption, setManagerCaption] = useState('');
  const [recentAction, setRecentAction] = useState<ToolActionSummary | null>(null);
  const [liveError, setLiveError] = useState<string | null>(null);

  const liveClientRef = useRef<LiveVoiceClient | null>(null);
  const agentsRef = useRef(agents);
  const logsRef = useRef(logs);
  const connectionModeRef = useRef(connectionMode);
  const bridgeUrlRef = useRef(bridgeUrl);
  const languageRef = useRef(language);
  const actionTimeoutRef = useRef<number | null>(null);

  agentsRef.current = agents;
  logsRef.current = logs;
  connectionModeRef.current = connectionMode;
  bridgeUrlRef.current = bridgeUrl;
  languageRef.current = language;

  // Persist workspace state
  useEffect(() => {
    if (connectionMode === 'workspace') {
      try {
        localStorage.setItem(STORAGE_AGENTS_KEY, JSON.stringify(agents));
      } catch {
        // ignore quota errors
      }
    }
  }, [agents, connectionMode]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_LOGS_KEY, JSON.stringify(logs.slice(0, 120)));
    } catch {
      // ignore
    }
  }, [logs]);

  // Keep Live Gemini session context synced whenever agents/disk/language change
  useEffect(() => {
    liveClientRef.current?.updateContext({
      agents,
      logs,
      connectionMode,
      language,
    });
  }, [agents, logs, connectionMode, language]);

  const appendLog = useCallback((entry: Omit<ActivityLog, 'id' | 'timestamp'>) => {
    setLogs((prev) => [
      {
        ...entry,
        id: `log-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toISOString(),
      },
      ...prev.slice(0, 119),
    ]);
  }, []);

  const persistAgentFile = useCallback(
    async (folderName: string, fileName: string, content: string) => {
      if (connectionModeRef.current === 'folder' && dirHandleRef.current) {
        await writeAgentFileToDisk(dirHandleRef.current, folderName, fileName, content);
      } else if (connectionModeRef.current === 'bridge') {
        await bridgeWriteFile(folderName, fileName, content, bridgeUrlRef.current, bridgeToken);
      }
    },
    [bridgeToken]
  );

  const handleCreateAgent = useCallback(
    async (newAgent: AgentRecord) => {
      if (connectionModeRef.current === 'folder' && dirHandleRef.current) {
        await createAgentOnDisk(dirHandleRef.current, newAgent);
      } else if (connectionModeRef.current === 'bridge') {
        for (const f of newAgent.files) {
          await bridgeWriteFile(newAgent.folderName, f.name, f.content, bridgeUrlRef.current, bridgeToken);
        }
      }
      setAgents((prev) => [newAgent, ...prev]);
      appendLog({
        agentId: newAgent.id,
        agentName: newAgent.name,
        action: 'Created',
        level: 'success',
        detail: `${newAgent.folderPath} তৈরি হয়েছে (${newAgent.entryFile})।`,
      });
    },
    [appendLog]
  );

  const handleUpdateAgent = useCallback(
    (agentId: string, updates: Partial<AgentRecord>) => {
      setAgents((prev) =>
        prev.map((a) => {
          if (a.id !== agentId) return a;
          const updated = { ...a, ...updates };
          const configContent = JSON.stringify(
            {
              name: updated.name,
              role: updated.role,
              description: updated.description,
              runtime: updated.runtime,
              entryFile: updated.entryFile,
              schedule: updated.schedule,
              autoRestart: updated.autoRestart,
              systemPrompt: updated.systemPrompt,
            },
            null,
            2
          );
          void persistAgentFile(updated.folderName, 'agent.json', configContent).catch(
            () => {}
          );
          return updated;
        })
      );
    },
    [persistAgentFile]
  );

  const handleDeleteAgent = useCallback(
    (agentId: string) => {
      const target = agentsRef.current.find((a) => a.id === agentId);
      setAgents((prev) => prev.filter((a) => a.id !== agentId));
      if (target) {
        appendLog({
          agentId: target.id,
          agentName: target.name,
          action: 'Removed',
          level: 'warning',
          detail: `${target.folderPath} তালিকা থেকে সরানো হয়েছে।`,
        });
      }
    },
    [appendLog]
  );

  const applyLiveToolAction = useCallback(
    async (action: ToolActionSummary) => {
      setRecentAction(action);
      if (actionTimeoutRef.current) {
        window.clearTimeout(actionTimeoutRef.current);
      }
      actionTimeoutRef.current = window.setTimeout(() => {
        setRecentAction(null);
      }, 6500);

      if (!action.success) return;

      if (action.type === 'open_desktop_connect') {
        setConnectModalOpen(true);
        return;
      }

      if (!action.payload) return;

      const currentAgents = agentsRef.current;

      if (action.type === 'start_agent') {
        const targetId = String(action.payload.agentId || '');
        const nowIso = new Date().toISOString();
        if (targetId === 'ALL') {
          if (connectionModeRef.current === 'bridge') {
            await Promise.allSettled(
              currentAgents.map((a) =>
                bridgeStartAgent(a.folderName, a.entryFile, a.runtime, bridgeUrlRef.current, bridgeToken)
              )
            );
          }
          setAgents((prev) =>
            prev.map((a) => ({ ...a, status: 'running', lastRunAt: nowIso, runCount: a.runCount + 1 }))
          );
          appendLog({
            agentId: null,
            agentName: 'D:\\AI Manager',
            action: 'Started all',
            level: 'success',
            detail: action.label,
          });
        } else {
          const found = currentAgents.find((a) => a.id === targetId);
          if (found) {
            if (connectionModeRef.current === 'bridge') {
              await bridgeStartAgent(
                found.folderName,
                found.entryFile,
                found.runtime,
                bridgeUrlRef.current,
                bridgeToken
              ).catch(() => {});
            }
            setAgents((prev) =>
              prev.map((a) =>
                a.id === targetId
                  ? { ...a, status: 'running', lastRunAt: nowIso, runCount: a.runCount + 1 }
                  : a
              )
            );
            appendLog({
              agentId: found.id,
              agentName: found.name,
              action: 'Started',
              level: 'success',
              detail: `${found.folderPath} চালু করা হয়েছে।`,
            });
          }
        }
      } else if (action.type === 'stop_agent') {
        const targetId = String(action.payload.agentId || '');
        if (targetId === 'ALL') {
          const running = currentAgents.filter((a) => a.status === 'running');
          if (connectionModeRef.current === 'bridge') {
            await Promise.allSettled(
              running.map((a) => bridgeStopAgent(a.folderName, bridgeUrlRef.current, bridgeToken))
            );
          }
          setAgents((prev) => prev.map((a) => ({ ...a, status: 'idle' })));
          appendLog({
            agentId: null,
            agentName: 'D:\\AI Manager',
            action: 'Stopped all',
            level: 'warning',
            detail: action.label,
          });
        } else {
          const found = currentAgents.find((a) => a.id === targetId);
          if (found) {
            if (connectionModeRef.current === 'bridge') {
              await bridgeStopAgent(found.folderName, bridgeUrlRef.current, bridgeToken).catch(() => {});
            }
            setAgents((prev) =>
              prev.map((a) => (a.id === targetId ? { ...a, status: 'idle' } : a))
            );
            appendLog({
              agentId: found.id,
              agentName: found.name,
              action: 'Stopped',
              level: 'info',
              detail: `${found.folderPath} বন্ধ করা হয়েছে।`,
            });
          }
        }
      } else if (action.type === 'create_agent') {
        const created = action.payload.agent as AgentRecord | undefined;
        if (created) {
          await handleCreateAgent(created);
        }
      } else if (action.type === 'update_agent_config') {
        const targetId = String(action.payload.agentId || '');
        const updates = action.payload.updates as Partial<AgentRecord> | undefined;
        if (targetId && updates) {
          handleUpdateAgent(targetId, updates);
          appendLog({
            agentId: targetId,
            agentName: action.targetName || 'Agent',
            action: 'Config updated',
            level: 'info',
            detail: action.label,
          });
        }
      } else if (action.type === 'delete_agent') {
        const targetId = String(action.payload.agentId || '');
        if (targetId) {
          handleDeleteAgent(targetId);
        }
      } else if (action.type === 'run_agent_task') {
        const targetId = String(action.payload.agentId || '');
        const task = String(action.payload.task || '');
        const output = String(action.payload.output || '');
        const found = currentAgents.find((a) => a.id === targetId);
        const nowIso = new Date().toISOString();

        setAgents((prev) =>
          prev.map((a) =>
            a.id === targetId
              ? { ...a, status: 'running', lastRunAt: nowIso, lastOutput: output, runCount: a.runCount + 1 }
              : a
          )
        );
        if (found) {
          void persistAgentFile(
            found.folderName,
            'last-output.md',
            `# ${found.name}\n\n**Task:** ${task}\n**Time:** ${nowIso}\n\n${output}\n`
          ).catch(() => {});
        }
        appendLog({
          agentId: targetId || null,
          agentName: found?.name || action.targetName || 'Agent',
          action: 'Task completed',
          level: 'success',
          detail: task,
          output,
        });
      }
    },
    [appendLog, handleCreateAgent, handleDeleteAgent, handleUpdateAgent, persistAgentFile]
  );

  const startLiveVoice = useCallback(() => {
    liveClientRef.current?.stop();
    setLiveError(null);

    const client = new LiveVoiceClient({
      onStateChange: (next) => {
        setLiveState(next);
      },
      onMicLevel: (lvl) => {
        setAudioLevel((prev) => prev * 0.45 + lvl * 0.55);
      },
      onOutputLevel: (lvl) => {
        setAudioLevel((prev) => Math.max(lvl, prev * 0.6));
      },
      onInputTranscript: (chunk) => {
        setManagerCaption('');
        setUserCaption((prev) => (prev + chunk).slice(-220));
      },
      onOutputTranscript: (chunk) => {
        setUserCaption('');
        setManagerCaption((prev) => (prev + chunk).slice(-260));
      },
      onTurnComplete: () => {
        // Keep last caption gently visible until next speech begins
      },
      onAction: (action) => {
        void applyLiveToolAction(action);
      },
      onError: (msg) => {
        setLiveError(msg);
      },
    });

    liveClientRef.current = client;
    void client.start({
      agents: agentsRef.current,
      logs: logsRef.current,
      connectionMode: connectionModeRef.current,
      language: languageRef.current,
    });
  }, [applyLiveToolAction]);

  // Immediately auto-start Live Voice Mode as soon as the app opens!
  useEffect(() => {
    startLiveVoice();
    return () => {
      liveClientRef.current?.stop();
      if (actionTimeoutRef.current) {
        window.clearTimeout(actionTimeoutRef.current);
      }
    };
  }, [startLiveVoice]);

  // Unlock browser AudioContext automatically on the very first pointer/key interaction if suspended
  useEffect(() => {
    if (liveState !== 'needs_tap') return;
    const handleFirstGesture = () => {
      if (liveClientRef.current) {
        void liveClientRef.current.unlockAudio().then(() => {
          // If mic permission hadn't started yet, restart cleanly inside user gesture
          if (liveState === 'needs_tap') {
            startLiveVoice();
          }
        });
      }
    };
    window.addEventListener('pointerdown', handleFirstGesture, { once: true });
    window.addEventListener('keydown', handleFirstGesture, { once: true });
    return () => {
      window.removeEventListener('pointerdown', handleFirstGesture);
      window.removeEventListener('keydown', handleFirstGesture);
    };
  }, [liveState, startLiveVoice]);

  const handleOrbTap = () => {
    if (liveState === 'needs_tap' || liveState === 'error') {
      startLiveVoice();
      return;
    }
    if (liveClientRef.current) {
      if (liveState === 'paused') {
        void liveClientRef.current.unlockAudio();
        liveClientRef.current.setMuted(false);
      } else {
        liveClientRef.current.stopOutputPlayback();
        liveClientRef.current.setMuted(true);
      }
    }
  };

  // Manual drawer controls (Agents / Files / Disk)
  const handleToggleAgentStatus = async (agent: AgentRecord) => {
    const nextStatus = agent.status === 'running' ? 'idle' : 'running';
    if (connectionMode === 'bridge') {
      if (nextStatus === 'running') {
        await bridgeStartAgent(agent.folderName, agent.entryFile, agent.runtime, bridgeUrl, bridgeToken);
      } else {
        await bridgeStopAgent(agent.folderName, bridgeUrl, bridgeToken);
      }
    }
    setAgents((prev) =>
      prev.map((a) =>
        a.id === agent.id
          ? {
              ...a,
              status: nextStatus,
              lastRunAt: nextStatus === 'running' ? new Date().toISOString() : a.lastRunAt,
              runCount: nextStatus === 'running' ? a.runCount + 1 : a.runCount,
            }
          : a
      )
    );
    appendLog({
      agentId: agent.id,
      agentName: agent.name,
      action: nextStatus === 'running' ? 'Started' : 'Stopped',
      level: nextStatus === 'running' ? 'success' : 'info',
      detail:
        nextStatus === 'running'
          ? `${agent.folderPath} চালু করা হয়েছে।`
          : `${agent.folderPath} বন্ধ করা হয়েছে।`,
    });
  };

  const handleRunDirectTask = async (agent: AgentRecord, task: string) => {
    const result = await executeAgentTask({ agent, task, language });
    setAgents((prev) =>
      prev.map((a) =>
        a.id === agent.id
          ? {
              ...a,
              status: 'running',
              lastRunAt: result.completedAt,
              lastOutput: result.output,
              runCount: a.runCount + 1,
            }
          : a
      )
    );
    void persistAgentFile(
      agent.folderName,
      'last-output.md',
      `# ${agent.name}\n\n**Task:** ${task}\n**Time:** ${result.completedAt}\n\n${result.output}\n`
    ).catch(() => {});
    appendLog({
      agentId: agent.id,
      agentName: agent.name,
      action: 'Task completed',
      level: 'success',
      detail: task,
      output: result.output,
    });
  };

  const handlePickFolder = async () => {
    const result = await pickAndScanDirectory();
    dirHandleRef.current = result.handle;
    setConnectionMode('folder');
    const label =
      result.folderName.toUpperCase() === 'AI' ? 'D:\\AI' : `D:\\${result.folderName}`;
    setConnectedFolderLabel(label);
    setAgents(result.agents);
    appendLog({
      agentId: null,
      agentName: label,
      action: 'Disk connected',
      level: 'success',
      detail: `${label} ফোল্ডার কানেক্ট হয়েছে — ${result.agents.length}টি এজেন্ট পাওয়া গেছে।`,
    });
  };

  const handleImportFolderFiles = async (files: FileList) => {
    const result = await scanFileList(files);
    dirHandleRef.current = null;
    setConnectionMode('folder');
    const label =
      result.folderName.toUpperCase() === 'AI' ? 'D:\\AI' : `D:\\${result.folderName}`;
    setConnectedFolderLabel(label);
    setAgents(result.agents);
    appendLog({
      agentId: null,
      agentName: label,
      action: 'Disk loaded',
      level: 'success',
      detail: `${label} থেকে ${result.agents.length}টি এজেন্ট লোড হয়েছে।`,
    });
  };

  const applySyncedBridgeAgents = useCallback(
    (rootPath: string, syncedAgents: AgentRecord[]) => {
      setConnectionMode('bridge');
      setConnectedFolderLabel(rootPath || 'D:\\AI');
      setAgents(syncedAgents);
      setConnectModalOpen(false);

      if (!hasAutoOpenedBridgeRef.current) {
        hasAutoOpenedBridgeRef.current = true;
        setDrawerTab('agents');
        setDrawerOpen(true);
        appendLog({
          agentId: null,
          agentName: rootPath || 'D:\\AI',
          action: 'PC connected',
          level: 'success',
          detail: `আপনার পিসির ${rootPath || 'D:\\AI'} যুক্ত হয়েছে — ${syncedAgents.length}টি এজেন্ট পাওয়া গেছে।`,
        });
      }
    },
    [appendLog]
  );

  const handleCheckRelayNow = useCallback(async (): Promise<boolean> => {
    try {
      const relay = await fetchRelayState(bridgeToken);
      if (relay.ok && relay.connected && relay.agents) {
        applySyncedBridgeAgents(relay.rootPath || 'D:\\AI', relay.agents);
        return true;
      }
    } catch {
      // fall through to localhost probe
    }
    try {
      const local = await checkLocalBridge(bridgeUrlRef.current);
      if (local.ok && local.agents) {
        applySyncedBridgeAgents(local.rootPath || 'D:\\AI', local.agents);
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  }, [applySyncedBridgeAgents, bridgeToken]);

  const handleChangeBridgeFolder = useCallback(
    async (newPath: string) => {
      await sendRelayCommand(bridgeToken, { type: 'set-root', rootPath: newPath });
      setConnectedFolderLabel(newPath);
      window.setTimeout(() => {
        void handleCheckRelayNow();
      }, 1800);
    },
    [bridgeToken, handleCheckRelayNow]
  );

  // Continuously poll same-origin HTTPS relay so Connect-D-AI.bat syncs live agents even inside iframes!
  useEffect(() => {
    let cancelled = false;

    const pollRelay = async () => {
      try {
        const relay = await fetchRelayState(bridgeToken);
        if (!cancelled && relay.ok && relay.connected && relay.agents) {
          applySyncedBridgeAgents(relay.rootPath || 'D:\\AI', relay.agents);
          return;
        }
      } catch {
        // try direct localhost fallback below
      }
      try {
        const local = await checkLocalBridge(bridgeUrlRef.current);
        if (!cancelled && local.ok && local.agents) {
          applySyncedBridgeAgents(local.rootPath || 'D:\\AI', local.agents);
        }
      } catch {
        // stay quiet while waiting for PC connector
      }
    };

    void pollRelay();
    const timer = window.setInterval(() => {
      void pollRelay();
    }, 2500);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [bridgeToken, applySyncedBridgeAgents]);

  const handleRefreshDisk = async () => {
    try {
      if (connectionMode === 'folder' && dirHandleRef.current) {
        const scanned = await scanDirectoryHandle(dirHandleRef.current);
        setAgents(scanned);
      } else if (connectionMode === 'bridge') {
        await handleCheckRelayNow();
      }
    } catch {
      // ignore transient error
    }
  };

  const handleDisconnectDisk = () => {
    dirHandleRef.current = null;
    setConnectionMode('workspace');
    setConnectedFolderLabel('D:\\AI');
    setAgents(loadStored(STORAGE_AGENTS_KEY, DEFAULT_AGENTS));
  };

  const handleSaveFile = async (
    agentId: string,
    fileName: string,
    content: string
  ) => {
    const target = agents.find((a) => a.id === agentId);
    if (!target) return;
    await persistAgentFile(target.folderName, fileName, content);
    const nowIso = new Date().toISOString();
    setAgents((prev) =>
      prev.map((a) =>
        a.id === agentId
          ? {
              ...a,
              files: a.files.map((f) =>
                f.name === fileName ? { ...f, content, updatedAt: nowIso } : f
              ),
            }
          : a
      )
    );
  };

  const handleCreateFile = async (agentId: string, fileName: string) => {
    const target = agents.find((a) => a.id === agentId);
    if (!target) return;
    await persistAgentFile(target.folderName, fileName, '');
    const nowIso = new Date().toISOString();
    setAgents((prev) =>
      prev.map((a) =>
        a.id === agentId
          ? {
              ...a,
              files: [
                ...a.files,
                {
                  name: fileName,
                  relativePath: `${a.folderName}/${fileName}`,
                  content: '',
                  language: fileName.endsWith('.py')
                    ? 'python'
                    : fileName.endsWith('.json')
                      ? 'json'
                      : fileName.endsWith('.md')
                        ? 'markdown'
                        : 'text',
                  updatedAt: nowIso,
                },
              ],
            }
          : a
      )
    );
  };

  const runningCount = agents.filter((a) => a.status === 'running').length;

  const statusText = (() => {
    if (liveState === 'connecting') {
      return language === 'bn' ? 'ভয়েস চালু হচ্ছে...' : 'Starting voice...';
    }
    if (liveState === 'listening') {
      return language === 'bn' ? 'শুনছি — সরাসরি কথা বলুন' : 'Listening — speak naturally';
    }
    if (liveState === 'speaking') {
      return language === 'bn' ? 'কথা বলছি...' : 'Speaking...';
    }
    if (liveState === 'paused') {
      return language === 'bn'
        ? 'বিরতি — আবার কথা বলতে অর্ব-এ ট্যাপ করুন'
        : 'Paused — tap orb to resume';
    }
    if (liveState === 'needs_tap') {
      return language === 'bn'
        ? 'শুরু করতে স্ক্রিনের যেকোনো জায়গায় ট্যাপ করুন'
        : 'Tap anywhere to activate live voice';
    }
    return language === 'bn'
      ? 'আবার যুক্ত হতে অর্ব-এ ট্যাপ করুন'
      : 'Tap orb to reconnect';
  })();

  return (
    <div className="relative h-full w-full bg-[#050609] text-[#F1F3F9] overflow-hidden select-none">
      {/* Whisper-quiet top corners — zero button clutter */}
      <header className="fixed top-0 inset-x-0 z-20 px-6 py-5 flex items-center justify-between gap-6 pointer-events-none">
        <button
          type="button"
          onClick={() => setDrawerOpen(true)}
          className="pointer-events-auto flex items-center gap-2.5 text-xs text-slate-400 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
        >
          <HardDrive className="w-3.5 h-3.5 text-violet-400/80 shrink-0" />
          <span className="font-mono text-slate-300">{connectedFolderLabel}</span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="tabular-nums">
            {language === 'bn'
              ? `${agents.length} এজেন্ট · ${runningCount} চালু`
              : `${agents.length} agents · ${runningCount} running`}
          </span>
        </button>

        <div className="pointer-events-auto flex items-center gap-5 text-xs text-slate-500">
          <button
            type="button"
            onClick={() => setConnectModalOpen(true)}
            className="hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            {connectionMode === 'workspace'
              ? language === 'bn'
                ? 'D:\\AI ফোল্ডার যুক্ত করুন'
                : 'Link D:\\AI Folder'
              : language === 'bn'
                ? 'D:\\AI যুক্ত আছে'
                : 'D:\\AI Linked'}
          </button>

          <button
            type="button"
            onClick={() => setLanguage((l) => (l === 'bn' ? 'en' : 'bn'))}
            className="hover:text-slate-200 transition-colors cursor-pointer whitespace-nowrap"
          >
            {language === 'bn' ? 'EN' : 'বাংলা'}
          </button>
        </div>
      </header>

      {/* Pure Full-Screen Buttonless Living Voice Sanctuary */}
      <main className="h-full w-full flex flex-col items-center justify-center px-6">
        <OrbAvatar
          state={liveState}
          audioLevel={audioLevel}
          size="hero"
          onClick={handleOrbTap}
          ariaLabel={statusText}
        />

        {/* Quiet live status & spoken captions */}
        <div className="mt-10 min-h-[112px] max-w-xl w-full flex flex-col items-center text-center space-y-3">
          <p className="text-sm font-medium tracking-wide text-slate-400">
            {statusText}
          </p>

          {recentAction && (
            <div className="inline-flex items-center gap-2 text-xs text-emerald-400/90">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{recentAction.label}</span>
            </div>
          )}

          {(managerCaption || userCaption) && (
            <p className="text-base sm:text-lg leading-relaxed text-slate-200/90 line-clamp-3">
              {managerCaption || userCaption}
            </p>
          )}

          {liveError && (
            <p className="text-xs text-rose-400/90 max-w-md">{liveError}</p>
          )}
        </div>
      </main>

      {/* Slide-Over D:\AI Inspector Drawer (only visible when user clicks D:\AI corner) */}
      {drawerOpen && (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/65 backdrop-blur-xs">
          <div
            className="flex-1"
            onClick={() => setDrawerOpen(false)}
          />
          <div className="w-full max-w-5xl h-full bg-[#07080C] border-l border-white/[0.09] flex flex-col select-text">
            <div className="h-14 px-6 border-b border-white/[0.08] flex items-center justify-between gap-4 shrink-0">
              <div className="flex items-center gap-6">
                <span className="font-mono text-sm font-medium text-white">
                  {connectedFolderLabel}
                </span>

                <nav className="flex items-center gap-5 text-sm">
                  {(
                    [
                      { id: 'agents', bn: 'এজেন্ট', en: 'Agents', icon: Bot },
                      { id: 'files', bn: 'ফাইল', en: 'Files', icon: FolderCode },
                      { id: 'logs', bn: 'লগ', en: 'Logs', icon: Activity },
                    ] as const
                  ).map((t) => {
                    const Icon = t.icon;
                    const active = drawerTab === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setDrawerTab(t.id)}
                        className={`inline-flex items-center gap-2 py-1 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                          active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5" />
                        <span>{language === 'bn' ? t.bn : t.en}</span>
                      </button>
                    );
                  })}
                </nav>
              </div>

              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="Close drawer"
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.06] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 min-h-0 flex flex-col">
              {drawerTab === 'agents' && (
                <AgentsView
                  agents={agents}
                  selectedAgentId={selectedAgentId}
                  language={language}
                  onSelectAgent={(agent) => setSelectedAgentId(agent?.id || null)}
                  onToggleStatus={(agent) => void handleToggleAgentStatus(agent)}
                  onUpdateAgent={handleUpdateAgent}
                  onDeleteAgent={handleDeleteAgent}
                  onRunTask={handleRunDirectTask}
                  onOpenFilesForAgent={(agent) => {
                    setFileFocusAgentId(agent.id);
                    setDrawerTab('files');
                  }}
                  onOpenNewAgent={() => setNewAgentModalOpen(true)}
                />
              )}

              {drawerTab === 'files' && (
                <FilesView
                  agents={agents}
                  initialAgentId={fileFocusAgentId}
                  connectionMode={connectionMode}
                  connectedFolderLabel={connectedFolderLabel}
                  language={language}
                  onSaveFile={handleSaveFile}
                  onCreateFile={handleCreateFile}
                  onConnectFolder={() => {
                    void handlePickFolder().catch(() => setConnectModalOpen(true));
                  }}
                  onRefreshDisk={() => void handleRefreshDisk()}
                  onOpenConnectModal={() => setConnectModalOpen(true)}
                />
              )}

              {drawerTab === 'logs' && (
                <LogsView
                  logs={logs}
                  agents={agents}
                  language={language}
                  onClearLogs={() => setLogs([])}
                />
              )}
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      <ConnectModal
        open={connectModalOpen}
        language={language}
        connectionMode={connectionMode}
        connectedFolderLabel={connectedFolderLabel}
        bridgeToken={bridgeToken}
        onClose={() => setConnectModalOpen(false)}
        onPickFolder={handlePickFolder}
        onImportFolderFiles={handleImportFolderFiles}
        onCheckRelayNow={handleCheckRelayNow}
        onChangeBridgeFolder={handleChangeBridgeFolder}
        onDisconnect={handleDisconnectDisk}
      />

      <NewAgentModal
        open={newAgentModalOpen}
        language={language}
        onClose={() => setNewAgentModalOpen(false)}
        onCreate={handleCreateAgent}
      />
    </div>
  );
}
