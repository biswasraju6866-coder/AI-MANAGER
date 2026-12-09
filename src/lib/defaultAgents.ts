import type { ActivityLog, AgentRecord } from '../types/agent';

const initialTimestamp = new Date().toISOString();

export const DEFAULT_AGENTS: AgentRecord[] = [
  {
    id: 'agent-research-assistant',
    name: 'রিসার্চ এজেন্ট',
    folderName: 'research-assistant',
    folderPath: 'D:\\AI\\research-assistant',
    role: 'Web & Document Researcher',
    description: 'যেকোনো টপিক নিয়ে দ্রুত রিসার্চ করে মূল পয়েন্ট ও রিপোর্ট তৈরি করে।',
    runtime: 'python',
    entryFile: 'agent.py',
    status: 'running',
    systemPrompt:
      'You are a thorough research assistant located in D:\\AI\\research-assistant. Break down complex topics into crisp, actionable summaries with clear headings and bullet points. Match the user language (Bengali or English).',
    schedule: 'অন-ডিমান্ড / প্রতিদিন সকাল ৯:০০',
    autoRestart: true,
    lastRunAt: initialTimestamp,
    lastOutput:
      'সর্বশেষ রিসার্চ সারাংশ প্রস্তুত। নতুন কোনো বিষয়ে রিসার্চ করতে ভয়েস বা চ্যাটে নির্দেশ দিন।',
    runCount: 14,
    files: [
      {
        name: 'agent.py',
        relativePath: 'research-assistant/agent.py',
        language: 'python',
        updatedAt: initialTimestamp,
        content: `"""রিসার্চ এজেন্ট — D:\\AI\\research-assistant"""\nimport sys\nfrom datetime import datetime\n\nSYSTEM_PROMPT = "Break down complex topics into crisp, actionable Bengali or English briefings."\n\ndef run_research(topic: str):\n    print(f"[{datetime.now().strftime('%H:%M:%S')}] Researching: {topic}")\n    # Local pipeline hook for document parsing or web summarization\n    print("Research summary saved to output.md")\n\nif __name__ == "__main__":\n    query = " ".join(sys.argv[1:]) or "Daily AI Brief"\n    run_research(query)\n`,
      },
      {
        name: 'agent.json',
        relativePath: 'research-assistant/agent.json',
        language: 'json',
        updatedAt: initialTimestamp,
        content: JSON.stringify(
          {
            name: 'রিসার্চ এজেন্ট',
            role: 'Web & Document Researcher',
            runtime: 'python',
            entryFile: 'agent.py',
            schedule: 'অন-ডিমান্ড / প্রতিদিন সকাল ৯:০০',
            autoRestart: true,
          },
          null,
          2
        ),
      },
    ],
  },
  {
    id: 'agent-content-writer',
    name: 'কনটেন্ট ও স্ক্রিপ্ট রাইটার',
    folderName: 'content-writer',
    folderPath: 'D:\\AI\\content-writer',
    role: 'Creative & Video Script Writer',
    description: 'ইউটিউব স্ক্রিপ্ট, ফেসবুক পোস্ট, ব্লগ ও প্রফেশনাল কপি লেখে।',
    runtime: 'prompt',
    entryFile: 'prompt.md',
    status: 'idle',
    systemPrompt:
      'You are an engaging Bengali and English content writer in D:\\AI\\content-writer. Craft compelling hooks, clear structure, and natural human phrasing for YouTube scripts, articles, and social media posts.',
    schedule: 'অন-ডিমান্ড',
    autoRestart: false,
    lastRunAt: null,
    lastOutput: null,
    runCount: 9,
    files: [
      {
        name: 'prompt.md',
        relativePath: 'content-writer/prompt.md',
        language: 'markdown',
        updatedAt: initialTimestamp,
        content: `# কনটেন্ট ও স্ক্রিপ্ট রাইটার\n\n## নির্দেশনা\n- দর্শকের মনোযোগ ধরে রাখার মতো শক্তিশালী হুক দিয়ে শুরু করুন।\n- সহজ, প্রাঞ্জল ও স্বাভাবিক বাংলা বা ইংরেজি ব্যবহার করুন।\n- প্রতিটি স্ক্রিপ্টের শেষে স্পষ্ট Call to Action যুক্ত করুন।\n`,
      },
      {
        name: 'agent.json',
        relativePath: 'content-writer/agent.json',
        language: 'json',
        updatedAt: initialTimestamp,
        content: JSON.stringify(
          {
            name: 'কনটেন্ট ও স্ক্রিপ্ট রাইটার',
            role: 'Creative & Video Script Writer',
            runtime: 'prompt',
            entryFile: 'prompt.md',
            schedule: 'অন-ডিমান্ড',
            autoRestart: false,
          },
          null,
          2
        ),
      },
    ],
  },
  {
    id: 'agent-code-helper',
    name: 'কোড হেল্পার এজেন্ট',
    folderName: 'code-helper',
    folderPath: 'D:\\AI\\code-helper',
    role: 'Code Review & Debugging',
    description: 'স্ক্রিপ্ট বাগ ফিক্স, রিফ্যাক্টরিং এবং নতুন অটোমেশন কোড লিখে দেয়।',
    runtime: 'node',
    entryFile: 'index.mjs',
    status: 'running',
    systemPrompt:
      'You are a senior software engineer agent in D:\\AI\\code-helper. Write clean, bug-free Python, JavaScript, TypeScript, and PowerShell scripts. Explain fixes clearly in Bengali or English.',
    schedule: 'সার্বক্ষণিক চালু',
    autoRestart: true,
    lastRunAt: initialTimestamp,
    lastOutput: 'কোড অ্যানালাইসিস ও স্ক্রিপ্ট অটোমেশন সার্ভিস সক্রিয় আছে।',
    runCount: 21,
    files: [
      {
        name: 'index.mjs',
        relativePath: 'code-helper/index.mjs',
        language: 'javascript',
        updatedAt: initialTimestamp,
        content: `// কোড হেল্পার এজেন্ট — D:\\AI\\code-helper\nconst task = process.argv.slice(2).join(' ') || 'Inspect workspace scripts';\nconsole.log('[Code Helper] Listening for task:', task);\n`,
      },
      {
        name: 'agent.json',
        relativePath: 'code-helper/agent.json',
        language: 'json',
        updatedAt: initialTimestamp,
        content: JSON.stringify(
          {
            name: 'কোড হেল্পার এজেন্ট',
            role: 'Code Review & Debugging',
            runtime: 'node',
            entryFile: 'index.mjs',
            schedule: 'সার্বক্ষণিক চালু',
            autoRestart: true,
          },
          null,
          2
        ),
      },
    ],
  },
  {
    id: 'agent-email-manager',
    name: 'ইমেইল ও রিপোর্ট ম্যানেজার',
    folderName: 'email-manager',
    folderPath: 'D:\\AI\\email-manager',
    role: 'Communication & Drafting',
    description: 'ক্লায়েন্ট ইমেইল ড্রাফট, মিটিং নোটস ও ডেইলি রিপোর্ট তৈরি করে।',
    runtime: 'python',
    entryFile: 'agent.py',
    status: 'idle',
    systemPrompt:
      'You are an executive communication assistant in D:\\AI\\email-manager. Draft polite, concise, well-formatted professional emails, follow-ups, and daily status summaries.',
    schedule: 'প্রতিদিন সন্ধ্যা ৬:০০',
    autoRestart: false,
    lastRunAt: null,
    lastOutput: null,
    runCount: 6,
    files: [
      {
        name: 'agent.py',
        relativePath: 'email-manager/agent.py',
        language: 'python',
        updatedAt: initialTimestamp,
        content: `"""ইমেইল ও রিপোর্ট ম্যানেজার — D:\\AI\\email-manager"""\nimport sys\n\ndef draft_email(subject: str):\n    print(f"Preparing draft for: {subject}")\n\nif __name__ == "__main__":\n    draft_email(" ".join(sys.argv[1:]) or "Weekly Update")\n`,
      },
    ],
  },
  {
    id: 'agent-desktop-organizer',
    name: 'ফোল্ডার অর্গানাইজার',
    folderName: 'desktop-organizer',
    folderPath: 'D:\\AI\\desktop-organizer',
    role: 'Windows File Automation',
    description: 'ডাউনলোড ও D:\\AI আউটপুট ফাইলগুলো তারিখ ও ধরন অনুযায়ী সাজিয়ে রাখে।',
    runtime: 'shell',
    entryFile: 'run.bat',
    status: 'idle',
    systemPrompt:
      'You are a Windows automation specialist in D:\\AI\\desktop-organizer. Help the user organize folders, design safe PowerShell or Batch cleanup scripts, and verify file structures before moving files.',
    schedule: 'প্রতি শুক্রবার রাত ১০:০০',
    autoRestart: false,
    lastRunAt: null,
    lastOutput: null,
    runCount: 4,
    files: [
      {
        name: 'run.bat',
        relativePath: 'desktop-organizer/run.bat',
        language: 'batch',
        updatedAt: initialTimestamp,
        content: `@echo off\necho [Desktop Organizer] Checking D:\\AI output folders...\nif not exist "D:\\AI\\_outputs" mkdir "D:\\AI\\_outputs"\necho Done.\n`,
      },
    ],
  },
];

export const DEFAULT_LOGS: ActivityLog[] = [
  {
    id: 'log-init-1',
    timestamp: initialTimestamp,
    agentId: 'agent-research-assistant',
    agentName: 'রিসার্চ এজেন্ট',
    action: 'Agent ready',
    level: 'success',
    detail: 'D:\\AI\\research-assistant ওয়ার্কস্পেসে লোড হয়েছে।',
  },
  {
    id: 'log-init-2',
    timestamp: initialTimestamp,
    agentId: 'agent-code-helper',
    agentName: 'কোড হেল্পার এজেন্ট',
    action: 'Agent ready',
    level: 'info',
    detail: 'D:\\AI\\code-helper কমান্ডের জন্য প্রস্তুত আছে।',
  },
];
