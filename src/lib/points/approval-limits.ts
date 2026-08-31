/**
 * 一括承認の件数上限。
 *
 * "use server" モジュールは非同期関数しか export できないため、
 * 定数はここに置いてサーバ・クライアント双方から参照する。
 */
export const MAX_BULK_APPROVAL = 25;
