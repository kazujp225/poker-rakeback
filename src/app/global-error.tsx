"use client";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="ja">
      <body style={{ margin: 0, background: "#0B0E11", color: "#E5E7EB" }}>
        <div
          style={{
            minHeight: "100vh",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: 24,
            fontFamily: "system-ui, sans-serif",
          }}
        >
          <div
            style={{
              maxWidth: 420,
              width: "100%",
              border: "1px solid #2A2E36",
              borderRadius: 16,
              padding: 24,
              textAlign: "center",
              background: "rgba(20,23,28,0.9)",
            }}
          >
            <div style={{ fontSize: 28 }}>⚠️</div>
            <h1 style={{ fontSize: 18, fontWeight: 900, color: "#fff" }}>
              問題が発生しました
            </h1>
            <p style={{ fontSize: 12, color: "#9CA3AF", lineHeight: 1.7 }}>
              画面を再読み込みしても解決しない場合は、時間をおいてお試しください。
              {error.digest ? ` (${error.digest})` : ""}
            </p>
            <button
              type="button"
              onClick={reset}
              style={{
                marginTop: 12,
                minHeight: 44,
                width: "100%",
                border: "none",
                borderRadius: 3,
                background: "#FACC15",
                color: "#0B0E11",
                fontWeight: 900,
                letterSpacing: "0.1em",
                fontSize: 12,
              }}
            >
              再読み込み
            </button>
          </div>
        </div>
      </body>
    </html>
  );
}
