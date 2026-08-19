import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// Round 4: Remaining UI strings from all shop/admin/player pages
// [ja, en, zh, hk, ko]
const ENTRIES = [
  ["お支払い", "Payment", "支付", "付款", "결제"],
  ["このプレイヤーで会計", "Checkout with this player", "使用此玩家结算", "使用此玩家結帳", "이 플레이어로 결제"],
  ["このプレイヤーへポイント付与", "Grant points to this player", "向此玩家发放积分", "向此玩家發放積分", "이 플레이어에게 포인트 지급"],
  ["このプレイ時間で到達するポイント条件はありません", "No point conditions reached at this play time", "此游戏时间没有达到积分条件", "此遊戲時間沒有達到積分條件", "이 플레이 시간으로 도달하는 포인트 조건이 없습니다"],
  ["このプロモには申し込み済みです", "Already applied for this promo", "已申请此推广", "已申請此推廣", "이 프로모에 이미 신청했습니다"],
  ["このプロモーションのポイント付与", "Point grants for this promotion", "此推广活动的积分发放", "此推廣活動的積分發放", "이 프로모션의 포인트 지급"],
  ["この席は現在の自分の稼働で使用しています。", "You are currently using this seat.", "此座位正在被自己使用。", "此座位正在被自己使用。", "이 좌석은 현재 자신의 세션에서 사용 중입니다."],
  ["この操作では、セッション時刻・ポイント・プロモ進捗のいずれも変更されていません。", "No session time, points, or promo progress were changed.", "此操作未更改会话时刻、积分或推广进度。", "此操作未更改會話時刻、積分或推廣進度。", "이 작업에서는 세션 시각·포인트·프로모 진행이 변경되지 않았습니다."],
  ["この操作は取り消せません。実行時刻までの稼働時間でセッションとポイント処理が確定します。", "This cannot be undone. Session and points will be finalized.", "此操作不可撤销。将以执行时间确定会话和积分。", "此操作不可撤銷。將以執行時間確定會話和積分。", "이 작업은 취소할 수 없습니다. 실행 시각까지의 시간으로 확정됩니다."],
  ["この条件に該当するプレイヤーはいません", "No players match this condition", "没有符合此条件的玩家", "沒有符合此條件的玩家", "이 조건에 해당하는 플레이어가 없습니다"],
  ["この画面は閲覧専用です。プロモーションの承認・却下は管理者のみが行えます。", "This screen is read-only. Only admins can approve or reject promotions.", "此画面仅供查看。只有管理员可以审批或拒绝推广。", "此畫面僅供查看。只有管理員可以審批或拒絕推廣。", "이 화면은 열람 전용입니다. 프로모션 승인·거절은 관리자만 가능합니다."],
  ["この稼働はプロモに反映中です", "This play is being reflected in promo", "此活跃正在反映至推广", "此活躍正在反映至推廣", "이 플레이는 프로모에 반영 중입니다"],
  ["すべて表示", "Show All", "显示全部", "顯示全部", "전체 표시"],
  ["または受付コード", "or Receipt Code", "或受理码", "或受理碼", "또는 접수 코드"],
  ["まだ利用履歴はありません", "No usage history yet", "暂无使用记录", "暫無使用記錄", "아직 이용 내역이 없습니다"],
  ["もう一度読み込む", "Reload", "重新加载", "重新載入", "다시 불러오기"],
  ["アカウント、稼働、ポイント、プロモーションなどについて管理者へ連絡できます。", "Contact admin about account, play, points, or promotions.", "可向管理员咨询账号、活跃、积分和推广等事宜。", "可向管理員諮詢帳號、活躍、積分和推廣等事宜。", "계정, 플레이, 포인트, 프로모션에 대해 관리자에게 연락할 수 있습니다."],
  ["アカウントを作成", "Create Account", "创建账号", "建立帳號", "계정 생성"],
  ["アーカイブ済み店舗を含む", "Include archived stores", "包含已归档店铺", "包含已歸檔店鋪", "보관된 매장 포함"],
  ["イベントはありません", "No events", "没有活动", "沒有活動", "이벤트가 없습니다"],
  ["カメラが使えない場合も、いつでも手入力できます", "You can manually enter a code anytime", "即使相机不可用也可以手动输入", "即使相機不可用也可以手動輸入", "카메라를 사용할 수 없어도 언제든 수동 입력할 수 있습니다"],
  ["カメラで読めない場合は、QRを撮影した画像も選択できます", "If camera cannot read, you can select a photo of the QR code", "如果相机无法读取，也可以选择QR码照片", "如果相機無法讀取，也可以選擇QR碼照片", "카메라로 읽을 수 없는 경우 QR 코드 사진을 선택할 수 있습니다"],
  ["カメラを再試行", "Retry Camera", "重试相机", "重試相機", "카메라 재시도"],
  ["カメラを起動しています...", "Starting camera...", "正在启动相机...", "正在啟動相機...", "카메라를 시작하는 중..."],
  ["キャンペーン追加", "Add Campaign", "添加活动", "新增活動", "캠페인 추가"],
  ["セッションログは閲覧専用です", "Session log is read-only", "会话日志仅供查看", "會話日誌僅供查看", "세션 로그는 열람 전용입니다"],
  ["タップすると決済内容の確認へ進みます", "Tap to proceed to payment confirmation", "点击进入结算内容确认", "點擊進入結帳內容確認", "탭하면 결제 내용 확인으로 이동합니다"],
  ["テーブル固定レート", "Table Fixed Rate", "牌桌固定级别", "牌桌固定級別", "테이블 고정 레이트"],
  ["データなし", "No Data", "无数据", "無資料", "데이터 없음"],
  ["パスポート ↗", "Passport ↗", "护照 ↗", "護照 ↗", "여권 ↗"],
  ["プレイヤー一覧に戻る", "Back to Player List", "返回玩家列表", "返回玩家列表", "플레이어 목록으로 돌아가기"],
  ["プレイヤー別集計", "Per-player Summary", "按玩家汇总", "按玩家匯總", "플레이어별 집계"],
  ["プレイヤー名", "Player Name", "玩家名", "玩家名", "플레이어명"],
  ["プレイヤー画面のQRコードを枠内に合わせてください", "Align the QR code on the player screen within the frame", "请将玩家画面的QR码对准框内", "請將玩家畫面的QR碼對準框內", "플레이어 화면의 QR 코드를 프레임에 맞춰주세요"],
  ["プレイヤー確認へ戻る", "Back to Player Verification", "返回玩家确认", "返回玩家確認", "플레이어 확인으로 돌아가기"],
  ["プロモーションへの申し込みを受け付けました。", "Your promo application has been received.", "已受理推广活动申请。", "已受理推廣活動申請。", "프로모션 신청이 접수되었습니다."],
  ["プロモ参加期限", "Promo Participation Deadline", "推广参与期限", "推廣參與期限", "프로모 참가 기한"],
  ["プロモ詳細へ戻る", "Back to Promo Details", "返回推广详情", "返回推廣詳情", "프로모 상세로 돌아가기"],
  ["ホームに戻る", "Back to Home", "返回首页", "返回首頁", "홈으로 돌아가기"],
  ["ポイントと在庫は即時に戻ります。取消操作は監査履歴に残ります。", "Points and stock will be restored immediately. Cancellation is logged.", "积分和库存将立即恢复。取消操作将记录在审计日志中。", "積分和庫存將立即恢復。取消操作將記錄在審計日誌中。", "포인트와 재고가 즉시 복원됩니다. 취소 작업은 감사 이력에 기록됩니다."],
  ["ポイント決済はまだありません", "No point payments yet", "暂无积分结算", "暫無積分結帳", "아직 포인트 결제가 없습니다"],
  ["ポイント決済履歴はありません", "No point payment history", "没有积分结算记录", "沒有積分結帳記錄", "포인트 결제 내역이 없습니다"],
  ["マイページへ戻る", "Back to My Page", "返回我的主页", "返回我的主頁", "마이페이지로 돌아가기"],
  ["マイルストーン", "Milestone", "里程碑", "里程碑", "마일스톤"],
  ["マイルストーン設定", "Milestone Settings", "里程碑设置", "里程碑設定", "마일스톤 설정"],
  ["ルームを追加", "Add Room", "添加房间", "新增房間", "룸 추가"],
  ["ルール追加", "Add Rule", "添加规则", "新增規則", "규칙 추가"],
  ["レポート", "Report", "报告", "報告", "보고서"],
  ["公開中の商品がありません", "No published products", "没有公开中的商品", "沒有公開中的商品", "공개 중인 상품이 없습니다"],
  ["公開状態", "Publish Status", "发布状态", "發佈狀態", "공개 상태"],
  ["公開終了", "Publication Ended", "发布结束", "發佈結束", "공개 종료"],
  ["内容を確認して承認", "Review and Approve", "确认内容并审批", "確認內容並審批", "내용을 확인하고 승인"],
  ["再発行", "Reissue", "重新发行", "重新發行", "재발행"],
  ["別のプレイヤーを読み取る", "Scan Another Player", "扫描另一位玩家", "掃描另一位玩家", "다른 플레이어 스캔"],
  ["別の席を選ぶ", "Choose Another Seat", "选择另一个座位", "選擇另一個座位", "다른 좌석 선택"],
  ["利用pt", "Used pt", "使用积分", "使用積分", "이용 포인트"],
  ["利用可能残高", "Available Balance", "可用余额", "可用餘額", "사용 가능 잔액"],
  ["利用店舗", "Used Store", "使用店铺", "使用店鋪", "이용 매장"],
  ["利用日時", "Usage Date", "使用日期", "使用日期", "이용 일시"],
  ["利用状況", "Usage Status", "使用情况", "使用情況", "이용 현황"],
  ["付与予定", "Scheduled Grant", "预定发放", "預定發放", "지급 예정"],
  ["付与方式", "Grant Method", "发放方式", "發放方式", "지급 방식"],
  ["付与理由", "Grant Reason", "发放原因", "發放原因", "지급 사유"],
  ["件名", "Subject", "标题", "標題", "제목"],
  ["会計", "Checkout", "结算", "結帳", "결제"],
  ["会計履歴はありません", "No checkout history", "没有结算记录", "沒有結帳記錄", "결제 내역이 없습니다"],
  ["作成日時", "Created At", "创建时间", "建立時間", "생성 일시"],
  ["修正後の休憩時間（合計・分）", "Corrected Break Time (total min)", "修改后的休息时间（合计·分钟）", "修改後的休息時間（合計·分鐘）", "수정 후 휴식 시간 (합계·분)"],
  ["修正後の終了時刻", "Corrected End Time", "修改后的结束时刻", "修改後的結束時刻", "수정 후 종료 시각"],
  ["修正後の開始時刻", "Corrected Start Time", "修改后的开始时刻", "修改後的開始時刻", "수정 후 시작 시각"],
  ["備考", "Notes", "备注", "備註", "비고"],
  ["反映予定", "Scheduled Reflection", "预计反映", "預計反映", "반영 예정"],
  ["取消・返却", "Cancel & Return", "取消和返还", "取消和退還", "취소·반환"],
  ["取消済み", "Cancelled", "已取消", "已取消", "취소됨"],
  ["取消理由", "Cancellation Reason", "取消原因", "取消原因", "취소 사유"],
  ["合計報酬", "Total Reward", "合计报酬", "合計報酬", "총 보상"],
  ["合計稼働時間", "Total Play Time", "合计活跃时间", "合計活躍時間", "총 플레이 시간"],
  ["合計時間（稼働 / 休憩）", "Total Time (Play / Break)", "合计时间（活跃/休息）", "合計時間（活躍/休息）", "총 시간 (플레이 / 휴식)"],
  ["商品を読み込んでいます...", "Loading products...", "正在加载商品...", "正在載入商品...", "상품을 불러오는 중..."],
  ["商品・サービス", "Products & Services", "商品和服务", "商品和服務", "상품·서비스"],
  ["商品・サービスを選択", "Select Products & Services", "选择商品和服务", "選擇商品和服務", "상품·서비스 선택"],
  ["商品・サービス名", "Product/Service Name", "商品/服务名称", "商品/服務名稱", "상품·서비스명"],
  ["商品管理で登録する", "Register in Product Management", "在商品管理中登记", "在商品管理中登記", "상품 관리에서 등록"],
  ["商品選択へ戻る", "Back to Product Selection", "返回商品选择", "返回商品選擇", "상품 선택으로 돌아가기"],
  ["固定レート", "Fixed Rate", "固定级别", "固定級別", "고정 레이트"],
  ["在庫", "Stock", "库存", "庫存", "재고"],
  ["在庫なし", "Out of Stock", "无库存", "無庫存", "재고 없음"],
  ["在庫切れ", "Out of Stock", "缺货", "缺貨", "품절"],
  ["在庫数", "Stock Quantity", "库存数", "庫存數", "재고 수"],
  ["実施中 (active)", "Active", "实施中", "實施中", "실시 중"],
  ["実稼働", "Actual Play", "实际活跃", "實際活躍", "실 가동"],
  ["対象プレイヤー", "Target Player", "目标玩家", "目標玩家", "대상 플레이어"],
  ["対象プロモなし", "No Target Promo", "无目标推广", "無目標推廣", "대상 프로모 없음"],
  ["対象決済", "Target Payment", "目标结算", "目標結帳", "대상 결제"],
  ["操作者:", "Operator:", "操作者：", "操作者：", "조작자:"],
  ["新しいQRを読み取る", "Scan New QR", "扫描新QR", "掃描新QR", "새 QR 스캔"],
  ["新規レート設定", "New Rate Setting", "新建级别设置", "新建級別設定", "신규 레이트 설정"],
  ["新規作成", "Create New", "新建", "新建", "신규 생성"],
  ["日別・店舗別", "Daily / By Store", "按日·按店铺", "按日·按店鋪", "일별·매장별"],
  ["月別", "Monthly", "按月", "按月", "월별"],
  ["有効化", "Activate", "启用", "啟用", "활성화"],
  ["有効期限", "Expiry Date", "有效期限", "有效期限", "유효 기한"],
  ["期間累計", "Period Total", "期间累计", "期間累計", "기간 누적"],
  ["未申請", "Not Applied", "未申请", "未申請", "미신청"],
  ["本人確認が却下されました。", "Identity verification was rejected.", "身份验证被拒绝。", "身份驗證被拒絕。", "본인 확인이 거절되었습니다."],
  ["本人確認（KYC）", "Identity Verification (KYC)", "身份验证（KYC）", "身份驗證（KYC）", "본인 확인 (KYC)"],
  ["本日のポイント利用はありません", "No point usage today", "今日没有积分使用", "今日沒有積分使用", "오늘 포인트 이용이 없습니다"],
  ["条件", "Condition", "条件", "條件", "조건"],
  ["条件を追加", "Add Condition", "添加条件", "新增條件", "조건 추가"],
  ["標準テーブル", "Standard Table", "标准牌桌", "標準牌桌", "표준 테이블"],
  ["次の会計を始める", "Start Next Checkout", "开始下一笔结算", "開始下一筆結帳", "다음 결제 시작"],
  ["決済ID:", "Payment ID:", "结算ID：", "結帳ID：", "결제 ID:"],
  ["決済が完了しました", "Payment completed", "结算已完成", "結帳已完成", "결제가 완료되었습니다"],
  ["決済件数", "Payment Count", "结算件数", "結帳件數", "결제 건수"],
  ["決済後残高", "Balance After Payment", "结算后余额", "結帳後餘額", "결제 후 잔액"],
  ["現在残高", "Current Balance", "当前余额", "目前餘額", "현재 잔액"],
  ["申請内容", "Request Details", "申请内容", "申請內容", "신청 내용"],
  ["申請国", "Applied Country", "申请国", "申請國", "신청국"],
  ["申請理由", "Request Reason", "申请理由", "申請理由", "신청 사유"],
  ["申込対象が見つかりません", "Application target not found", "未找到申请对象", "找不到申請對象", "신청 대상을 찾을 수 없습니다"],
  ["申込状態", "Application Status", "申请状态", "申請狀態", "신청 상태"],
  ["画像から読み取る", "Read from Image", "从图片读取", "從圖片讀取", "이미지에서 읽기"],
  ["画像を確認中...", "Verifying image...", "图片确认中...", "圖片確認中...", "이미지 확인 중..."],
  ["登録プレイヤーはいません", "No registered players", "没有注册玩家", "沒有註冊玩家", "등록된 플레이어가 없습니다"],
  ["登録商品はありません", "No registered products", "没有登记商品", "沒有登記商品", "등록된 상품이 없습니다"],
  ["登録情報", "Registration Info", "注册信息", "註冊資訊", "등록 정보"],
  ["登録済みのプロモーションはありません", "No registered promotions", "没有注册推广", "沒有註冊推廣", "등록된 프로모션이 없습니다"],
  ["直近の会計", "Recent Checkouts", "最近的结算", "最近的結帳", "최근 결제"],
  ["確定するとプレイヤー残高へ即時反映されます", "Points will be immediately reflected in balance", "确定后将立即反映至玩家余额", "確定後將立即反映至玩家餘額", "확정하면 플레이어 잔액에 즉시 반영됩니다"],
  ["稼働中のプレイヤーはいません", "No active players", "没有活跃中的玩家", "沒有活躍中的玩家", "플레이 중인 플레이어가 없습니다"],
  ["稼働中・休憩中", "Active / On Break", "活跃中·休息中", "活躍中·休息中", "플레이 중·휴식 중"],
  ["稼働情報", "Play Info", "活跃信息", "活躍資訊", "플레이 정보"],
  ["稼働時間に応じて付与", "Grant based on play time", "根据活跃时间发放", "根據活躍時間發放", "플레이 시간에 따라 지급"],
  ["稼働状況", "Play Status", "活跃状况", "活躍狀況", "플레이 상황"],
  ["稼働終了", "Play Ended", "活跃结束", "活躍結束", "플레이 종료"],
  ["稼働開始", "Play Started", "活跃开始", "活躍開始", "플레이 시작"],
  ["管理者審査中", "Under Admin Review", "管理员审核中", "管理員審核中", "관리자 심사 중"],
  ["管理者承認済みのプレイヤーはいません", "No admin-approved players", "没有管理员已批准的玩家", "沒有管理員已批准的玩家", "관리자 승인된 플레이어가 없습니다"],
  ["終了 (ended)", "Ended", "已结束", "已結束", "종료됨"],
  ["経過時間", "Elapsed Time", "经过时间", "經過時間", "경과 시간"],
  ["自分の稼働を確認", "Check Your Play", "确认自己的活跃", "確認自己的活躍", "자신의 플레이 확인"],
  ["航空券 ↗", "Flight Ticket ↗", "机票 ↗", "機票 ↗", "항공권 ↗"],
  ["航空券画像 *", "Flight Ticket Image *", "机票图片 *", "機票圖片 *", "항공권 이미지 *"],
  ["訪問予定国 *", "Visit Country *", "访问预定国 *", "到訪預約國 *", "방문 예정국 *"],
  ["訪問予定：", "Visit Schedule:", "访问预定：", "到訪預約：", "방문 예정:"],
  ["訪問予定", "Visit Schedule", "访问预定", "到訪預約", "방문 예정"],
  ["訪問終了日 *", "Visit End Date *", "访问结束日 *", "到訪結束日 *", "방문 종료일 *"],
  ["訪問開始日 *", "Visit Start Date *", "访问开始日 *", "到訪開始日 *", "방문 시작일 *"],
  ["該当する稼働データはありません", "No matching play data", "没有匹配的活跃数据", "沒有匹配的活躍資料", "해당하는 플레이 데이터가 없습니다"],
  ["誤決済を取消", "Cancel Error Payment", "撤销错误结算", "撤銷錯誤結帳", "오결제 취소"],
  ["達成時の付与ポイント", "Points on Achievement", "达成时的发放积分", "達成時的發放積分", "달성 시 지급 포인트"],
  ["選択できる店舗がありません", "No stores available", "没有可选店铺", "沒有可選店鋪", "선택할 수 있는 매장이 없습니다"],
  ["開始時刻", "Start Time", "开始时刻", "開始時刻", "시작 시각"],
  ["集計中...", "Aggregating...", "汇总中...", "匯總中...", "집계 중..."],
  ["集計期間", "Aggregation Period", "汇总期间", "匯總期間", "집계 기간"],
  ["ステータス", "Status", "状态", "狀態", "상태"],
  ["戻る", "Back", "返回", "返回", "뒤로"],
  ["読み込み中...", "Loading...", "加载中...", "載入中...", "불러오는 중..."],
  ["条件クリア", "Clear Filters", "清除条件", "清除條件", "조건 초기화"],
  ["該当するセッションがありません", "No matching sessions", "没有匹配的会话", "沒有匹配的會話", "해당하는 세션이 없습니다"],
  ["承認待ちの稼働時間修正申請はありません", "No pending time corrections", "没有待审批的时间修改申请", "沒有待審批的時間修改申請", "승인 대기 중인 시간 수정 신청이 없습니다"],
  ["承認済みの稼働実績がありません", "No approved play records", "没有已批准的活跃实绩", "沒有已批准的活躍實績", "승인된 플레이 실적이 없습니다"],
  ["掲載期間：", "Publication Period:", "刊载期间：", "刊載期間：", "게재 기간:"],
  ["現在公開中のコンテンツはありません。", "No published content.", "当前没有公开中的内容。", "目前沒有公開中的內容。", "현재 공개 중인 콘텐츠가 없습니다."],
  ["パスポート顔写真 *", "Passport Photo *", "护照照片 *", "護照相片 *", "여권 사진 *"],
  ["本名（パスポート表記）*", "Legal Name (Passport) *", "真实姓名（护照表记）*", "真實姓名（護照表記）*", "본명 (여권 표기) *"],
  ["QR有効期限:", "QR Expiry:", "QR有效期限：", "QR有效期限：", "QR 유효 기한:"],
  ["現在の残高", "Current Balance", "当前余额", "目前餘額", "현재 잔액"],
  ["アーカイブ", "Archive", "归档", "歸檔", "보관"],
  ["お名前 *", "Name *", "姓名 *", "姓名 *", "이름 *"],
  ["お問い合わせ内容 *", "Inquiry Details *", "咨询内容 *", "諮詢內容 *", "문의 내용 *"],
  ["実際の休憩時間（合計・分）", "Actual Break Time (total min)", "实际休息时间（合计·分钟）", "實際休息時間（合計·分鐘）", "실제 휴식 시간 (합계·분)"],
  ["実際の開始時刻", "Actual Start Time", "实际开始时刻", "實際開始時刻", "실제 시작 시각"],
  ["申請された稼働時間差", "Requested Time Difference", "申请的活跃时间差", "申請的活躍時間差", "신청된 플레이 시간 차이"],
  ["現在の記録", "Current Record", "当前记录", "目前記錄", "현재 기록"],
  ["承認後", "After Approval", "审批后", "審批後", "승인 후"],
  ["プロモ申込状況を集計中...", "Aggregating promo applications...", "推广申请状况汇总中...", "推廣申請狀況匯總中...", "프로모 신청 현황 집계 중..."],
  ["交換履歴", "Exchange History", "兑换记录", "兌換記錄", "교환 내역"],
  ["従来データ", "Legacy Data", "旧数据", "舊資料", "기존 데이터"],
  ["最終利用日", "Last Used Date", "最后使用日", "最後使用日", "최종 이용일"],
  ["最終更新:", "Last Updated:", "最后更新：", "最後更新：", "최종 갱신:"],
  ["今回の稼働", "Current Play", "本次活跃", "本次活躍", "이번 플레이"],
  ["ポイント付与", "Point Grant", "积分发放", "積分發放", "포인트 지급"],
  ["承認済み稼働・付与ポイント集計", "Approved Play & Points Summary", "已批准活跃和积分汇总", "已批准活躍和積分匯總", "승인된 플레이·지급 포인트 집계"],
  ["下書き (draft)", "Draft", "草稿", "草稿", "초안"],
  ["事前配布", "Pre-distribution", "预先分发", "預先分發", "사전 배포"],
  ["アカウント名", "Account Name", "账号名", "帳號名", "계정명"],
  ["アクティブなセッションがありません。", "No active sessions.", "没有活跃的会话。", "沒有活躍的會話。", "활성 세션이 없습니다."],
  ["アクティブな店舗がありません", "No active stores", "没有活跃的店铺", "沒有活躍的店鋪", "활성 매장이 없습니다"],
  ["強制終了の理由", "Reason for Force End", "强制结束的原因", "強制結束的原因", "강제 종료 사유"],
  ["現在利用できるサービスはありません", "No services currently available", "当前没有可用的服务", "目前沒有可用的服務", "현재 이용 가능한 서비스가 없습니다"],
];

// ─── Update ui-translation-overrides.ts ──────────────────────────────────────
const overridesPath = path.join(ROOT, "src/lib/ui-translation-overrides.ts");
let overridesContent = fs.readFileSync(overridesPath, "utf-8");

const newEntries = ENTRIES.map(([ja, en, zh, hk, ko]) => {
  const esc = s => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `  entry("${esc(ja)}", "${esc(en)}", "${esc(zh)}", "${esc(hk)}", "${esc(ko)}"),`;
}).join("\n");

overridesContent = overridesContent.replace(
  /\n\];\s*$/,
  `\n\n  // ═══ Auto-added missing translations (Round 4) ═════════════════════════\n${newEntries}\n];\n`
);

fs.writeFileSync(overridesPath, overridesContent, "utf-8");
console.log(`Updated ui-translation-overrides.ts with ${ENTRIES.length} entries (round 4)`);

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

console.log("\nRound 4 complete!");
