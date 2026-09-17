/**
 * 台帳の note には監査・冪等性のための識別子（[application:…] [session:…] [actor:…] など）が
 * 埋め込まれる。画面にはその識別子を出さず、人が読む説明文だけを表示する。
 * 識別子は英小文字のキーを持つものだけを対象にし、運営が手入力した「[重要]」などは残す。
 */
const LEDGER_MARKER = /\[[a-z][a-z0-9-]*:[^\[\]\r\n]+\]/g

export function formatLedgerNoteForDisplay(note: string | null | undefined): string {
  if (!note) return "-"
  const text = note
    .split(/\r?\n/)
    .map((line) => line.replace(LEDGER_MARKER, "").replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" ")
  return text || "-"
}
