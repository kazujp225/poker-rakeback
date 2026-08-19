import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Round 6: Remaining visible UI strings
const ENTRIES = [
  // ─── Seat operations (dashboard) ───
  ["＋ 席を追加する", "+ Add Seat", "＋ 添加座位", "＋ 新增座位", "＋ 좌석 추가"],
  ["− 席を減らす", "- Remove Seat", "− 减少座位", "− 減少座位", "− 좌석 줄이기"],
  ["席を追加する", "Add Seat", "添加座位", "新增座位", "좌석 추가"],
  ["席を減らす", "Remove Seat", "减少座位", "減少座位", "좌석 줄이기"],
  ["1席追加する", "Add 1 Seat", "添加1个座位", "新增1個座位", "1좌석 추가"],
  ["1席減らす", "Remove 1 Seat", "减少1个座位", "減少1個座位", "1좌석 줄이기"],
  ["追加中...", "Adding...", "添加中...", "新增中...", "추가 중..."],
  ["削減中...", "Removing...", "删减中...", "刪減中...", "축소 중..."],
  ["レート未設定", "No Rate Set", "未设置级别", "未設定級別", "레이트 미설정"],
  ["選択中のテーブル", "Selected Table", "选中的牌桌", "選中的牌桌", "선택 중인 테이블"],
  ["重複報告", "Duplicate Report", "重复报告", "重複報告", "중복 보고"],
  ["更新中...", "Refreshing...", "更新中...", "更新中...", "갱신 중..."],

  // ─── Template strings with {value} ───
  ["{value}ptで決済を確定", "Confirm payment of {value}pt", "确认结算{value}pt", "確認結帳{value}pt", "{value}pt 결제 확정"],
  ["テーブル: {value}", "Table: {value}", "牌桌: {value}", "牌桌: {value}", "테이블: {value}"],
  ["{value}件", "{value} items", "{value}件", "{value}件", "{value}건"],
  ["在庫: {value}", "Stock: {value}", "库存: {value}", "庫存: {value}", "재고: {value}"],
  ["あと {value}pt", "{value}pt more needed", "还差{value}pt", "還差{value}pt", "앞으로 {value}pt"],
  ["表示順 {value}", "Display Order {value}", "显示顺序 {value}", "顯示順序 {value}", "표시 순서 {value}"],
  ["席 #{value} を追加しました", "Added seat #{value}", "已添加座位 #{value}", "已新增座位 #{value}", "좌석 #{value}을 추가했습니다"],
  ["席数を{value}席に変更しました", "Changed to {value} seats", "已将座位数更改为{value}个", "已將座位數更改為{value}個", "좌석 수를 {value}석으로 변경했습니다"],
  ["席 #{value} は使用中のため減らせません", "Seat #{value} is in use, cannot remove", "座位 #{value} 正在使用中无法减少", "座位 #{value} 正在使用中無法減少", "좌석 #{value}은 사용 중이므로 줄일 수 없습니다"],
  ["QR有効期限: {value}", "QR Expiry: {value}", "QR有效期限: {value}", "QR有效期限: {value}", "QR 유효 기한: {value}"],

  // ─── Checkout page remaining ───
  ["利用ポイント", "Points Used", "使用积分", "使用積分", "이용 포인트"],
  ["＋ 商品を追加", "+ Add Product", "＋ 添加商品", "＋ 新增商品", "＋ 상품 추가"],
  ["決済内容をご確認ください", "Please confirm payment details", "请确认结算内容", "請確認結帳內容", "결제 내용을 확인해 주세요"],
  ["決済を完了できません", "Cannot complete payment", "无法完成结算", "無法完成結帳", "결제를 완료할 수 없습니다"],
  ["プレイヤーを確認できません", "Cannot verify player", "无法确认玩家", "無法確認玩家", "플레이어를 확인할 수 없습니다"],
  ["プレイヤーを確認してください", "Please verify player", "请确认玩家", "請確認玩家", "플레이어를 확인해 주세요"],

  // ─── Products page ───
  ["商品管理", "Product Management", "商品管理", "商品管理", "상품 관리"],
  ["QR会計で販売する自店舗の商品・サービスを管理します", "Manage your store's products for QR checkout", "管理本店QR结算销售的商品和服务", "管理本店QR結帳銷售的商品和服務", "QR 결제로 판매하는 자기 매장의 상품·서비스를 관리합니다"],
  ["公開状態で絞り込み", "Filter by publish status", "按发布状态筛选", "按發佈狀態篩選", "공개 상태로 필터"],
  ["すべて", "All", "全部", "全部", "전체"],
  ["公開中", "Published", "公开中", "公開中", "공개 중"],
  ["停止中", "Stopped", "已停止", "已停止", "정지 중"],
  ["商品がまだありません", "No products yet", "暂无商品", "暫無商品", "아직 상품이 없습니다"],
  ["該当する商品はありません", "No matching products", "没有匹配的商品", "沒有匹配的商品", "해당하는 상품이 없습니다"],
  ["最初の商品を登録すると、QR会計で選択できるようになります。", "Register your first product to enable QR checkout.", "注册第一个商品后即可在QR结算中选择。", "登記第一個商品後即可在QR結帳中選擇。", "첫 상품을 등록하면 QR 결제에서 선택할 수 있게 됩니다."],
  ["上の公開状態を切り替えて確認してください。", "Switch the publish status above to check.", "请切换上面的发布状态进行确认。", "請切換上面的發佈狀態進行確認。", "위의 공개 상태를 전환하여 확인해 주세요."],
  ["商品を編集", "Edit Product", "编辑商品", "編輯商品", "상품 편집"],
  ["編集", "Edit", "编辑", "編輯", "편집"],
  ["公開を停止", "Stop Publishing", "停止公开", "停止公開", "공개 정지"],
  ["再公開", "Republish", "重新公开", "重新公開", "재공개"],
  ["保存中...", "Saving...", "保存中...", "儲存中...", "저장 중..."],
  ["保存", "Save", "保存", "儲存", "저장"],
  ["追加", "Add", "添加", "新增", "추가"],
  ["商品を更新しました", "Product updated", "商品已更新", "商品已更新", "상품을 업데이트했습니다"],
  ["価格（ポイント）*", "Price (Points) *", "价格（积分）*", "價格（積分）*", "가격 (포인트) *"],
  ["カテゴリ", "Category", "分类", "分類", "카테고리"],
  ["説明（任意）", "Description (Optional)", "说明（可选）", "說明（選填）", "설명 (선택)"],

  // ─── Session detail page ───
  ["操作者: {value}", "Operator: {value}", "操作者: {value}", "操作者: {value}", "조작자: {value}"],

  // ─── Dashboard modals ───
  ["現在の{value}席に、新しい席", "Currently {value} seats, new seat", "目前{value}个座位，新增座位", "目前{value}個座位，新增座位", "현재 {value}석에, 새 좌석"],
  ["最後の席 #{value} を削除し、", "Delete last seat #{value},", "删除最后的座位 #{value}，", "刪除最後的座位 #{value}，", "마지막 좌석 #{value}을 삭제하고,"],
  ["席数を{value}席に変更します。", "Changing to {value} seats.", "将座位数更改为{value}个。", "將座位數更改為{value}個。", "좌석 수를 {value}석으로 변경합니다."],

  // ─── Common product page extras ───
  ["在庫:", "Stock:", "库存:", "庫存:", "재고:"],
  ["公開停止", "Unpublished", "已停止公开", "已停止公開", "공개 중지"],

  // ─── More checkout page ───
  ["店舗の商品・会計履歴を読み込めませんでした", "Could not load store products or checkout history", "无法加载店铺商品和结算记录", "無法載入店鋪商品和結帳記錄", "매장의 상품·결제 내역을 불러올 수 없었습니다"],
  ["プレイヤーを確認できませんでした", "Could not verify player", "无法确认玩家", "無法確認玩家", "플레이어를 확인할 수 없었습니다"],
  ["決済を完了できませんでした", "Could not complete payment", "无法完成结算", "無法完成結帳", "결제를 완료할 수 없었습니다"],
  ["付与ポイントは1以上の整数で入力してください", "Enter grant points as an integer 1 or higher", "请输入1以上整数的发放积分", "請輸入1以上整數的發放積分", "지급 포인트는 1 이상의 정수로 입력해 주세요"],
  ["付与理由を入力してください", "Please enter a grant reason", "请输入发放原因", "請輸入發放原因", "지급 사유를 입력해 주세요"],
  ["ポイント付与に失敗しました", "Point grant failed", "积分发放失败", "積分發放失敗", "포인트 지급에 실패했습니다"],
  ["{value}ptを返却しました", "Returned {value}pt", "已返还{value}pt", "已退還{value}pt", "{value}pt를 반환했습니다"],
  ["{value}ptを返却", "{value}pt to refund", "返还{value}pt", "退還{value}pt", "{value}pt 반환"],
  ["{value}さんへ{value}ptを付与しました", "Granted {value}pt to {value}", "已向{value}发放{value}pt", "已向{value}發放{value}pt", "{value}에게 {value}pt를 지급했습니다"],
  ["会計の進行状況", "Checkout Progress", "结算进度", "結帳進度", "결제 진행 상황"],
  ["取消理由 *", "Cancellation Reason *", "取消原因 *", "取消原因 *", "취소 사유 *"],
  ["例: 商品選択を誤ったため", "e.g. Wrong product selected", "例：商品选择错误", "例：商品選擇錯誤", "예: 상품 선택을 잘못했기 때문"],
  ["付与ポイント *", "Grant Points *", "发放积分 *", "發放積分 *", "지급 포인트 *"],
  ["例: 1000", "e.g. 1000", "例：1000", "例：1000", "예: 1000"],
  ["付与理由 *", "Grant Reason *", "发放原因 *", "發放原因 *", "지급 사유 *"],
  ["例: 来店キャンペーン特典", "e.g. Visit campaign reward", "例：到店活动特典", "例：到店活動特典", "예: 방문 캠페인 특전"],
  ["残高 {value}", "Balance {value}", "余额 {value}", "餘額 {value}", "잔액 {value}"],
  ["ポイントを手動付与", "Manual Point Grant", "手动发放积分", "手動發放積分", "포인트 수동 지급"],
  ["誤決済を取り消す", "Cancel Error Payment", "撤销错误结算", "撤銷錯誤結帳", "오결제 취소"],
  ["決済ID: {value}", "Payment ID: {value}", "结算ID: {value}", "結帳ID: {value}", "결제 ID: {value}"],

  // ─── Session page ───
  ["最新の座席状況に更新しました", "Seat status updated", "座位状况已更新", "座位狀況已更新", "좌석 상황이 갱신되었습니다"],
  ["座席状況を更新できませんでした", "Could not update seat status", "无法更新座位状况", "無法更新座位狀況", "좌석 상황을 갱신할 수 없었습니다"],

  // ─── General short labels ───
  ["件", "items", "件", "件", "건"],
  ["席", "Seat", "座位", "座位", "좌석"],
  ["pt", "pt", "pt", "pt", "pt"],
  ["を選択", "Select", "选择", "選擇", "선택"],
  ["、在庫切れ", ", out of stock", "，缺货", "，缺貨", ", 품절"],
  ["、残高不足", ", insufficient balance", "，余额不足", "，餘額不足", ", 잔액 부족"],

  // ─── Misc remaining ───
  ["ポイント", "Points", "积分", "積分", "포인트"],
  ["最大10MB", "Max 10MB", "最大10MB", "最大10MB", "최대 10MB"],
  ["と受付コードを更新", "and update receipt code", "并更新受理码", "並更新受理碼", "그리고 접수 코드를 갱신"],
  ["の期限が切れました", "has expired", "已过期", "已過期", "의 기한이 만료되었습니다"],
  ["でポイントを使う", "Use points at", "用积分消费", "用積分消費", "에서 포인트 사용"],
  ["文字", "characters", "字", "字", "자"],
  ["現在: 開始 {value}", "Current: Start {value}", "当前：开始 {value}", "目前：開始 {value}", "현재: 시작 {value}"],
  ["訪問予定を変更", "Change Visit Schedule", "变更访问预定", "變更到訪預約", "방문 예정 변경"],
  ["訪問予定国", "Visit Country", "访问预定国", "到訪預約國", "방문 예정국"],
  ["変更内容は適用中プロモと店舗の訪問予定に反映されます。", "Changes will be reflected in active promo and store visit schedules.", "变更内容将反映至适用中的推广和店铺的访问预定。", "變更內容將反映至適用中的推廣和店鋪的到訪預約。", "변경 내용은 적용 중인 프로모와 매장 방문 예정에 반영됩니다."],
  ["訪問予定日は今日以降を指定してください", "Visit date must be today or later", "请指定今天以后的访问预定日", "請指定今天以後的到訪預約日", "방문 예정일은 오늘 이후를 지정해 주세요"],
  ["訪問予定:", "Visit Schedule:", "访问预定:", "到訪預約:", "방문 예정:"],
  ["店舗スタッフには自店舗（", "Room staff can see their own store (", "店铺员工可查看自己的店铺（", "店鋪員工可查看自己的店鋪（", "매장 스태프에게는 자기 매장 ("],
  ["広告枠）", "ad slot)", "广告位）", "廣告位）", "광고 슬롯)"],
  ["いま", "Now", "现在", "現在", "지금"],
  ["〜119分", "~119 min", "~119分钟", "~119分鐘", "~119분"],
  ["〜239分", "~239 min", "~239分钟", "~239分鐘", "~239분"],
  ["コード画像を選択", "Select Code Image", "选择代码图片", "選擇代碼圖片", "코드 이미지 선택"],
  ["このプレイヤーで会計", "Checkout with this player", "使用此玩家结算", "使用此玩家結帳", "이 플레이어로 결제"],

  // ─── Additional missing strings from products page ───
  ["自社プロモ）", "own promo)", "自家推广）", "自家推廣）", "자사 프로모)"],
  ["経過）", "elapsed)", "经过）", "經過）", "경과)"],
  ["参加者一覧", "Participant List", "参与者列表", "參與者列表", "참가자 목록"],
  ["プレイヤー詳細", "Player Details", "玩家详情", "玩家詳情", "플레이어 상세"],

  // ─── Status toggle in products ───
  ["商品を更新しました", "Product updated", "商品已更新", "商品已更新", "상품을 업데이트했습니다"],

  // ─── More session detail page ───
  ["さん、お帰りなさい", "Welcome back", "欢迎回来", "歡迎回來", "돌아오셨군요"],
  ["のセッションを終了します。稼働時間は現在までで確定します。", "Session will end. Play time finalized up to now.", "将结束会话。活跃时间以当前为准确定。", "將結束會話。活躍時間以目前為準確定。", "의 세션을 종료합니다. 플레이 시간은 현재까지로 확정됩니다."],
  ["のプロモ / 広告は存在しません。すでに掲載終了している可能性があります。", "Promo/ad does not exist. It may have already been ended.", "此推广/广告不存在。可能已结束刊载。", "此推廣/廣告不存在。可能已結束刊載。", "의 프로모/광고가 존재하지 않습니다. 이미 게재가 종료되었을 수 있습니다."],
  ["の稼働のみ表示しています。", "Showing only this player's play.", "仅显示此玩家的活跃。", "僅顯示此玩家的活躍。", "의 플레이만 표시하고 있습니다."],
  ["の詳細稼働履歴を表示中", "Viewing detailed play history", "正在查看详细活跃记录", "正在查看詳細活躍記錄", "의 상세 플레이 이력 표시 중"],
  ["強制退出", "Force Exit", "强制退出", "強制退出", "강제 퇴장"],
];

// ─── Update ui-translation-overrides.ts ──────────────────────────────────────
const overridesPath = path.join(ROOT, "src/lib/ui-translation-overrides.ts");
let overridesContent = fs.readFileSync(overridesPath, "utf-8");

// Check existing entries to avoid dupes
const existingSet = new Set();
for (const m of overridesContent.matchAll(/entry\("([^"]+)"/g)) {
  existingSet.add(m[1]);
}

const newEntries = ENTRIES
  .filter(([ja]) => !existingSet.has(ja))
  .map(([ja, en, zh, hk, ko]) => {
    const esc = s => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
    return `  entry("${esc(ja)}", "${esc(en)}", "${esc(zh)}", "${esc(hk)}", "${esc(ko)}"),`;
  });

if (newEntries.length > 0) {
  overridesContent = overridesContent.replace(
    /\n\];\s*$/,
    `\n\n  // ═══ Auto-added missing translations (Round 6) ═════════════════════════\n${newEntries.join("\n")}\n];\n`
  );
  fs.writeFileSync(overridesPath, overridesContent, "utf-8");
}
console.log(`Updated overrides: ${newEntries.length} new entries (${ENTRIES.length - newEntries.length} already existed)`);

// ─── Update JSON translation files ──────────────────────────────────────────
const locales = ["en", "zh", "hk", "ko"];
const localeIndex = { en: 1, zh: 2, hk: 3, ko: 4 };

for (const locale of locales) {
  const jsonPath = path.join(ROOT, `src/lib/translations/ui.${locale}.json`);
  const json = JSON.parse(fs.readFileSync(jsonPath, "utf-8"));

  let added = 0;
  for (const entry of ENTRIES) {
    const key = entry[0];
    const translated = entry[localeIndex[locale]];
    if (!json[key]) {
      json[key] = translated;
      added++;
    }
  }

  const sorted = Object.fromEntries(
    Object.entries(json).sort(([a], [b]) => a.localeCompare(b, "ja"))
  );

  fs.writeFileSync(jsonPath, JSON.stringify(sorted, null, 2) + "\n", "utf-8");
  console.log(`Updated ui.${locale}.json - added ${added} entries`);
}

console.log("\nRound 6 complete!");
