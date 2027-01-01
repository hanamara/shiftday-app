import React, { useState } from 'react';
import { Download, Loader2, ShieldAlert, Sparkles, X } from 'lucide-react';
import { downloadAndInstallUpdate, type UpdateCheckResult } from '../utils/appUpdater';

interface UpdateModalProps {
  updateInfo: UpdateCheckResult;
  onBeforeInstall?: () => Promise<boolean | void>;
  onClose: () => void;
}

export const UpdateModal: React.FC<UpdateModalProps> = ({
  updateInfo,
  onBeforeInstall,
  onClose,
}) => {
  const [downloading, setDownloading] = useState(false);
  const [percent, setPercent] = useState(0);
  const [statusText, setStatusText] = useState('');
  const [needsPermMsg, setNeedsPermMsg] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  if (!updateInfo.remote) return null;

  const handleStartUpdate = async () => {
    if (!updateInfo.remote) return;
    setDownloading(true);
    setErrorMsg(null);
    setNeedsPermMsg(false);
    setPercent(2);
    setStatusText('내 기록을 안전하게 디스크에 백업 중...');

    try {
      // Flush entire AppState to Android native atomic disk BEFORE APK installer replaces the process!
      await onBeforeInstall?.();
      setStatusText('업데이트 파일 준비 중...');
      const res = await downloadAndInstallUpdate(updateInfo.remote.apkUrl, (pct, st) => {
        setPercent(pct);
        setStatusText(st);
      });
      if (res.needsPermission) {
        setNeedsPermMsg(true);
        setStatusText('');
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : '업데이트 중 오류가 발생했습니다.');
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[90] flex items-end sm:items-center justify-center bg-black/75 p-3 sm:p-4 backdrop-blur-sm">
      <div className="w-full max-w-[calc(100vw-1.5rem)] sm:max-w-sm rounded-3xl border border-indigo-500/40 bg-slate-900 p-4 sm:p-5 shadow-2xl space-y-4 overflow-x-hidden">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-indigo-500/20 text-indigo-300">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-extrabold text-white">새 버전 업데이트 가능!</h3>
              <p className="text-[11px] text-slate-400">
                현재 v{updateInfo.current.versionName} →{' '}
                <strong className="text-emerald-300">v{updateInfo.remote.versionName}</strong>
              </p>
            </div>
          </div>
          {!downloading && (
            <button onClick={onClose} className="text-slate-400 hover:text-white">
              <X className="h-5 w-5" />
            </button>
          )}
        </div>

        <div className="rounded-2xl bg-slate-950/70 border border-slate-800 p-3 text-xs text-slate-300 leading-relaxed">
          {updateInfo.remote.notes || '새로운 기능과 개선 사항이 반영되었습니다.'}
          <p className="mt-1.5 text-[11px] text-emerald-300">
            🔒 기존 데이터와 API 키는 그대로 유지되며 덮어쓰기 업데이트됩니다.
          </p>
        </div>

        {downloading && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] text-indigo-300">
              <span className="flex items-center gap-1.5">
                <Loader2 className="h-3.5 w-3.5 animate-spin" /> {statusText}
              </span>
              <span className="font-mono font-bold">{percent}%</span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 to-emerald-400 transition-all duration-300"
                style={{ width: `${percent}%` }}
              />
            </div>
          </div>
        )}

        {needsPermMsg && (
          <div className="rounded-xl bg-amber-500/15 border border-amber-500/30 p-3 text-[11px] text-amber-200 flex items-start gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-amber-400 mt-0.5" />
            <span>
              방금 열린 설정 화면에서 <strong>"이 출처 허용"</strong>을 켠 뒤 돌아와서 아래 [지금 바로 업데이트]를 다시 눌러주세요! (최초 1회만 필요합니다)
            </span>
          </div>
        )}

        {errorMsg && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 p-3 text-[11px] text-rose-300">
            {errorMsg}
          </div>
        )}

        <div className="flex gap-2">
          {!downloading && (
            <button
              onClick={onClose}
              className="rounded-2xl border border-slate-700 px-4 py-3 text-xs font-semibold text-slate-300"
            >
              나중에
            </button>
          )}
          <button
            onClick={handleStartUpdate}
            disabled={downloading}
            className="flex-1 flex items-center justify-center gap-1.5 rounded-2xl bg-indigo-600 py-3 text-xs font-bold text-white hover:bg-indigo-500 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            {downloading ? '다운로드 중...' : '지금 바로 자동 업데이트'}
          </button>
        </div>
      </div>
    </div>
  );
};
