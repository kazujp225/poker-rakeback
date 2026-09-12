import { NextResponse } from "next/server";

// 未定義の /api/* を Next の HTML 404 ではなく JSON で返す。
// catch-all は静的・動的ルートより優先度が低く、既存ルートは覆わない。
function notFound() {
  return NextResponse.json(
    { error: "APIが見つかりません" },
    { status: 404, headers: { "Cache-Control": "private, no-store" } },
  );
}

export {
  notFound as GET,
  notFound as POST,
  notFound as PUT,
  notFound as PATCH,
  notFound as DELETE,
  notFound as HEAD,
  notFound as OPTIONS,
};
