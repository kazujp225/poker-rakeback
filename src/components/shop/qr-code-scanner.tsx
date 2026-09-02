"use client";

import { useEffect, useRef, useState } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Button } from "@/components/ui/button";

type QrCodeScannerProps = {
  onScan: (value: string) => void;
  active?: boolean;
};

function cameraErrorMessage(error: unknown): string {
  const name =
    error instanceof DOMException
      ? error.name
      : typeof error === "object" && error !== null && "name" in error
        ? String((error as { name: unknown }).name)
        : "";

  if (name === "NotAllowedError" || name === "PermissionDeniedError") {
    return "カメラへのアクセスが拒否されました。ブラウザの設定でカメラを許可するか、下の受付コード入力をご利用ください。";
  }
  if (name === "NotFoundError" || name === "DevicesNotFoundError") {
    return "利用できるカメラが見つかりません。下の受付コード入力をご利用ください。";
  }
  if (name === "NotReadableError" || name === "TrackStartError") {
    return "カメラを起動できませんでした。他のアプリでカメラを使用していないか確認してください。";
  }
  if (name === "OverconstrainedError" || name === "ConstraintNotSatisfiedError") {
    return "対応するカメラを起動できませんでした。もう一度お試しください。";
  }
  if (name === "SecurityError") {
    return "この環境ではカメラを利用できません。HTTPS接続を確認するか、受付コードを入力してください。";
  }
  return "カメラを起動できませんでした。もう一度試すか、下の受付コード入力をご利用ください。";
}

export function QrCodeScanner({
  onScan,
  active = true,
}: QrCodeScannerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const onScanRef = useRef(onScan);
  const hasScannedRef = useRef(false);
  const [restartKey, setRestartKey] = useState(0);
  const [isStarting, setIsStarting] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [isDecodingImage, setIsDecodingImage] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onScanRef.current = onScan;
  }, [onScan]);

  useEffect(() => {
    if (!active) return;

    const restartWhenVisible = () => {
      if (document.visibilityState === "visible" && !controlsRef.current) {
        setRestartKey((key) => key + 1);
      }
    };
    document.addEventListener("visibilitychange", restartWhenVisible);
    return () => document.removeEventListener("visibilitychange", restartWhenVisible);
  }, [active]);

  useEffect(() => {
    if (!active) return;

    let cancelled = false;
    hasScannedRef.current = false;
    setError(null);
    setIsStarting(true);
    setIsScanning(false);

    function stopCamera() {
      controlsRef.current?.stop();
      controlsRef.current = null;

      const stream = videoRef.current?.srcObject;
      if (stream instanceof MediaStream) {
        stream.getTracks().forEach((track) => track.stop());
      }
      if (videoRef.current) {
        videoRef.current.srcObject = null;
      }
    }

    async function startCamera() {
      if (globalThis.isSecureContext === false) {
        setError(
          "カメラはHTTPS接続でのみ利用できます。安全な接続で開き直すか、下の受付コード入力をご利用ください。",
        );
        setIsStarting(false);
        return;
      }
      if (
        typeof navigator === "undefined" ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        setError(
          "このブラウザではカメラを利用できません。下の受付コード入力をご利用ください。",
        );
        setIsStarting(false);
        return;
      }

      try {
        const { BrowserQRCodeReader } = await import("@zxing/browser");
        if (cancelled || !videoRef.current) return;

        const reader = new BrowserQRCodeReader(undefined, {
          delayBetweenScanAttempts: 180,
          delayBetweenScanSuccess: 500,
        });
        const controls = await reader.decodeFromConstraints(
          {
            audio: false,
            video: {
              facingMode: { ideal: "environment" },
              width: { ideal: 1280 },
              height: { ideal: 720 },
            },
          },
          videoRef.current,
          (result, _decodeError, scannerControls) => {
            if (!result || hasScannedRef.current || cancelled) return;

            const value = result.getText().trim();
            if (!value) return;

            hasScannedRef.current = true;
            scannerControls.stop();
            controlsRef.current = null;
            setIsScanning(false);
            onScanRef.current(value);
          },
        );

        if (cancelled) {
          controls.stop();
          return;
        }

        controlsRef.current = controls;
        setIsScanning(true);
      } catch (cameraError) {
        if (!cancelled) {
          stopCamera();
          setError(cameraErrorMessage(cameraError));
        }
      } finally {
        if (!cancelled) setIsStarting(false);
      }
    }

    void startCamera();

    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [active, restartKey]);

  async function decodeImage(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;

    setError(null);
    setIsDecodingImage(true);
    const imageUrl = URL.createObjectURL(file);
    try {
      const { BrowserQRCodeReader } = await import("@zxing/browser");
      const reader = new BrowserQRCodeReader();
      const result = await reader.decodeFromImageUrl(imageUrl);
      const value = result.getText().trim();
      if (!value) throw new Error("QRコードの内容が空です");

      hasScannedRef.current = true;
      controlsRef.current?.stop();
      controlsRef.current = null;
      setIsScanning(false);
      onScanRef.current(value);
    } catch {
      setError(
        "画像内のQRコードを読み取れませんでした。QR全体が鮮明に写る画像を選択してください。",
      );
    } finally {
      URL.revokeObjectURL(imageUrl);
      event.target.value = "";
      setIsDecodingImage(false);
    }
  }

  if (!active) return null;

  return (
    <div className="overflow-hidden rounded-[4px] border border-[color:var(--line)] bg-[color:var(--canvas)]">
      <div className="relative aspect-square w-full overflow-hidden bg-black">
        <video
          ref={videoRef}
          className="h-full w-full object-cover"
          muted
          playsInline
          autoPlay
          onLoadedMetadata={(event) => {
            void event.currentTarget.play().catch(() => {
              setError(
                "カメラ映像を自動再生できませんでした。下の「カメラを起動」を押してください。",
              );
            });
          }}
          aria-label="QRコード読み取り用カメラ"
        />

        {!error && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <div
              className="h-[68%] w-[68%] rounded-[12px] border-2 border-white/90 shadow-[0_0_0_999px_rgba(0,0,0,0.38)]"
              aria-hidden="true"
            />
          </div>
        )}

        {(isStarting || (!isScanning && !error)) && (
          <div
            className="absolute inset-0 flex items-center justify-center bg-black/70"
            role="status"
            aria-live="polite"
          >
            <div className="text-center">
              <div className="mx-auto h-7 w-7 animate-spin rounded-full border-2 border-white/20 border-t-white" />
              <p className="mt-3 text-[13px] font-bold text-white">
                カメラを起動しています...
              </p>
            </div>
          </div>
        )}

        {error && (
          <div
            className="absolute inset-0 flex items-center justify-center bg-[color:var(--surface-2)] p-5 text-center"
            role="alert"
          >
            <div>
              <div
                className="mx-auto flex h-12 w-12 items-center justify-center rounded-full border border-[color:var(--line-strong)] text-[24px]"
                aria-hidden="true"
              >
                !
              </div>
              <p className="mt-3 text-[13px] leading-6 text-[color:var(--ink-2)]">
                {error}
              </p>
              <Button
                type="button"
                variant="secondary"
                className="mt-4"
                onClick={() => setRestartKey((key) => key + 1)}
              >
                カメラを再試行
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="space-y-2 px-4 py-3 text-center">
        <p className="text-[12px] text-[color:var(--ink-3)]">
          プレイヤー画面のQRコードを枠内に合わせてください
        </p>
        <input
          ref={imageInputRef}
          type="file"
          accept="image/*"
          capture="environment"
          className="sr-only"
          aria-label="QRコード画像を選択"
          onChange={decodeImage}
          disabled={isDecodingImage}
        />
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={() => setRestartKey((key) => key + 1)}
          disabled={isStarting || isDecodingImage}
        >
          {isStarting ? "カメラを起動中..." : isScanning ? "カメラを再起動" : "カメラを起動"}
        </Button>
        <Button
          type="button"
          variant="secondary"
          className="w-full"
          onClick={() => imageInputRef.current?.click()}
          disabled={isDecodingImage}
        >
          {isDecodingImage ? "QR画像を確認中..." : "QR画像から読み取る"}
        </Button>
        <p className="text-[11px] leading-5 text-[color:var(--ink-4)]">
          カメラで読めない場合は、QRを撮影した画像も選択できます
        </p>
      </div>
    </div>
  );
}
