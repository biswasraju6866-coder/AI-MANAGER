import { useRef, useState } from 'react';
import {
  Check,
  Download,
  FolderOpen,
  Link2,
  Terminal,
  X,
} from 'lucide-react';
import {
  downloadTextFile,
  generateOneClickWindowsConnectorBat,
  isFileSystemAccessSupported,
  isRunningInIframe,
} from '../lib/diskSync';
import type { AppLanguage, ConnectionMode } from '../types/agent';

interface ConnectModalProps {
  open: boolean;
  language: AppLanguage;
  connectionMode: ConnectionMode;
  connectedFolderLabel: string;
  bridgeToken: string;
  onClose: () => void;
  onPickFolder: () => Promise<void>;
  onImportFolderFiles: (files: FileList) => Promise<void>;
  onCheckRelayNow: () => Promise<boolean>;
  onChangeBridgeFolder: (newPath: string) => Promise<void>;
  onDisconnect: () => void;
}

export function ConnectModal({
  open,
  language,
  connectionMode,
  connectedFolderLabel,
  bridgeToken,
  onClose,
  onPickFolder,
  onImportFolderFiles,
  onCheckRelayNow,
  onChangeBridgeFolder,
  onDisconnect,
}: ConnectModalProps) {
  const [targetFolder, setTargetFolder] = useState(connectedFolderLabel || 'D:\\AI');
  const [loadingFolder, setLoadingFolder] = useState(false);
  const [checkingBridge, setCheckingBridge] = useState(false);
  const [downloadedBat, setDownloadedBat] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const canUseDirectPicker = isFileSystemAccessSupported() && !isRunningInIframe();

  const handleDownloadConnector = () => {
    const cleanPath = targetFolder.trim() || 'D:\\AI';
    downloadTextFile(
      'Connect-D-AI.bat',
      generateOneClickWindowsConnectorBat(window.location.origin, bridgeToken, cleanPath)
    );
    setDownloadedBat(true);
    setError(null);
  };

  const handleFolderClick = async () => {
    setError(null);
    if (!canUseDirectPicker) {
      folderInputRef.current?.click();
      return;
    }

    setLoadingFolder(true);
    try {
      await onPickFolder();
      onClose();
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('SecurityError') || msg.includes('Cross origin') || msg === 'IFRAME_OR_UNSUPPORTED') {
        folderInputRef.current?.click();
      } else if (!msg.toLowerCase().includes('abort')) {
        setError(msg);
      }
    } finally {
      setLoadingFolder(false);
    }
  };

  const handleFileInputChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setLoadingFolder(true);
    setError(null);
    try {
      await onImportFolderFiles(files);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ফোল্ডার পড়া যায়নি।');
    } finally {
      setLoadingFolder(false);
      e.target.value = '';
    }
  };

  const handleCheckOrSwitch = async () => {
    setError(null);
    setCheckingBridge(true);
    try {
      if (connectionMode === 'bridge') {
        await onChangeBridgeFolder(targetFolder.trim() || 'D:\\AI');
        onClose();
        return;
      }
      const ok = await onCheckRelayNow();
      if (ok) {
        onClose();
      } else {
        setError(
          language === 'bn'
            ? 'নতুন Connect-D-AI.bat ফাইলটি এখনো রান হয়নি। আগে আগের কালো উইন্ডো বন্ধ করে এই নতুন Connect-D-AI.bat ডাউনলোড ও ডাবল-ক্লিক করুন — ২ সেকেন্ডেই সব এজেন্ট চলে আসবে।'
            : 'The new Connect-D-AI.bat is not running yet. Close any older bridge window, download this updated Connect-D-AI.bat, and double-click it.'
        );
      }
    } finally {
      setCheckingBridge(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4 select-text"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-xl rounded-xl bg-[#0E1117] border border-white/10 overflow-hidden">
        <div className="px-6 py-4 border-b border-white/[0.08] flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-white">
              {language === 'bn'
                ? 'আপনার পিসির ফোল্ডার কানেক্ট করুন'
                : 'Connect Your PC Agents Folder'}
            </h2>
            <p className="mt-0.5 text-xs text-slate-400">
              {language === 'bn' ? 'বর্তমান অবস্থান: ' : 'Active source: '}
              <span className="font-mono text-slate-200">{connectedFolderLabel}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/[0.08] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-6 space-y-6 max-h-[82vh] overflow-y-auto">
          {error && (
            <div className="p-3 rounded-lg bg-rose-950/40 border border-rose-500/30 text-xs text-rose-200 leading-relaxed">
              {error}
            </div>
          )}

          {/* Option 1: Cloud-Relay Windows Desktop Connector */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <Terminal className="w-4 h-4 text-violet-400" />
                  <span>
                    {language === 'bn'
                      ? '১. লাইভ পিসি কানেক্টর (সবচেয়ে সহজ · Chrome ব্লক ছাড়াই কাজ করে)'
                      : '1. Live PC Connector (Works in any browser, zero blocks)'}
                  </span>
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
                  {language === 'bn'
                    ? 'নিচে আপনার ফোল্ডার পাথ দিন (যেমন D:\\AI বা D:\\AI\\GT), তারপর নতুন Connect-D-AI.bat ডাউনলোড করে ডাবল-ক্লিক করুন। এটি সরাসরি আপনার সব আসল এজেন্ট ও সাব-ফোল্ডার এই অ্যাপে সিঙ্ক করে দেখাবে!'
                    : 'Enter your folder path (e.g. D:\\AI or D:\\GT), download Connect-D-AI.bat, and double-click it. Your real desktop agents will sync automatically within 2 seconds.'}
                </p>
              </div>
              {connectionMode === 'bridge' && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400 shrink-0">
                  <Check className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'কানেক্টেড' : 'Connected'}</span>
                </span>
              )}
            </div>

            <div>
              <label className="block text-[11px] text-slate-400 mb-1">
                {language === 'bn' ? 'পিসির ফোল্ডার পাথ' : 'Windows Folder Path'}
              </label>
              <input
                type="text"
                value={targetFolder}
                onChange={(e) => setTargetFolder(e.target.value)}
                placeholder="D:\AI"
                className="w-full h-10 px-3 rounded-lg bg-[#131722] border border-white/10 text-sm font-mono text-white focus:outline-none focus:border-violet-500/70"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadConnector}
                className="px-4 py-2.5 rounded-lg bg-violet-600 hover:bg-violet-500 text-xs font-medium text-white inline-flex items-center gap-2 cursor-pointer transition-colors"
              >
                <Download className="w-4 h-4" />
                <span>
                  {language === 'bn'
                    ? 'নতুন Connect-D-AI.bat ডাউনলোড করুন'
                    : 'Download Updated Connect-D-AI.bat'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleCheckOrSwitch}
                disabled={checkingBridge}
                className="px-3.5 py-2.5 rounded-lg border border-white/10 bg-[#131722] hover:bg-[#1B2130] text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Link2 className="w-3.5 h-3.5 text-violet-400" />
                <span>
                  {checkingBridge
                    ? language === 'bn'
                      ? 'সিঙ্ক হচ্ছে...'
                      : 'Syncing...'
                    : connectionMode === 'bridge'
                      ? language === 'bn'
                        ? 'এই ফোল্ডার স্ক্যান করুন'
                        : 'Scan This Folder'
                      : language === 'bn'
                        ? 'কানেকশন চেক করুন'
                        : 'Check Connection'}
                </span>
              </button>
            </div>

            {downloadedBat && (
              <p className="text-xs text-emerald-400/90 leading-relaxed">
                {language === 'bn'
                  ? '✓ ডাউনলোড হয়েছে! আগের কালো উইন্ডো বন্ধ করে নতুন Connect-D-AI.bat ডাবল-ক্লিক করুন — সাথে সাথেই আপনার সব আসল এজেন্ট দেখাবে।'
                  : '✓ Downloaded! Close any older terminal window and double-click the new Connect-D-AI.bat — your real agents will appear automatically.'}
              </p>
            )}
          </div>

          <div className="border-t border-white/[0.08]" />

          {/* Option 2: Direct Browser Folder Select */}
          <div className="space-y-3">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-sm font-semibold text-white flex items-center gap-2">
                  <FolderOpen className="w-4 h-4 text-slate-300" />
                  <span>
                    {language === 'bn'
                      ? '২. এখনই ব্রাউজার থেকে সরাসরি ফোল্ডার সিলেক্ট করুন'
                      : '2. Quick Load Folder Directly from Browser'}
                  </span>
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-400">
                  {language === 'bn'
                    ? 'কোনো .bat ফাইল রান না করেই সাথে সাথে আপনার D:\\AI বা যেকোনো ফোল্ডার বেছে নিয়ে সব এজেন্ট দেখতে পারবেন।'
                    : 'Instantly pick D:\\AI (or any folder) right from your browser without running a bridge.'}
                </p>
              </div>
              {connectionMode === 'folder' && (
                <span className="inline-flex items-center gap-1 text-xs text-emerald-400 shrink-0">
                  <Check className="w-3.5 h-3.5" />
                  <span>{language === 'bn' ? 'লোড হয়েছে' : 'Loaded'}</span>
                </span>
              )}
            </div>

            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              onChange={handleFileInputChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={handleFolderClick}
              disabled={loadingFolder}
              className="px-4 py-2 rounded-lg border border-white/15 bg-[#131722] hover:bg-[#1B2130] text-xs font-medium text-slate-200 inline-flex items-center gap-2 cursor-pointer transition-colors"
            >
              <FolderOpen className="w-4 h-4" />
              <span>
                {loadingFolder
                  ? language === 'bn'
                    ? 'ফোল্ডার স্ক্যান হচ্ছে...'
                    : 'Scanning folder...'
                  : language === 'bn'
                    ? 'পিসি থেকে ফোল্ডার বাছাই করুন'
                    : 'Choose Folder from PC'}
              </span>
            </button>
          </div>

          {connectionMode !== 'workspace' && (
            <div className="pt-3 border-t border-white/[0.08] flex justify-end">
              <button
                type="button"
                onClick={() => {
                  onDisconnect();
                  onClose();
                }}
                className="px-3 py-1.5 rounded-md text-xs text-slate-400 hover:text-rose-300 cursor-pointer"
              >
                {language === 'bn' ? 'সংযোগ বিচ্ছিন্ন করুন' : 'Disconnect'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
