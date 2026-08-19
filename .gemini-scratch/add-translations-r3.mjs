import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

const ENTRIES = [
  // Remaining workflow/comparison descriptions
  ["1つの詳細画面でプロモ内容、申込者、書類、対象店舗を確認する。", "Review promo content, applicants, documents, and target stores in one detail screen.", "在一个详情画面确认推广内容、申请者、文件和目标店铺。", "在一個詳情畫面確認推廣內容、申請者、文件和目標店鋪。", "하나의 상세 화면에서 프로모 내용, 신청자, 서류, 대상 매장을 확인."],
  ["1画面で比較", "Compare in One View", "单屏比较", "單屏比較", "한 화면에서 비교"],
  ["8画面を一覧", "View 8 Screens", "查看8个画面", "查看8個畫面", "8화면 일람"],
  ["PCはサイドナビと広い作業領域、スマホは縦型カードへ切り替える。", "PC uses side nav with wide workspace, mobile switches to vertical cards.", "PC使用侧边导航和宽工作区，手机切换为竖向卡片。", "PC使用側邊導航和寬工作區，手機切換為直向卡片。", "PC는 사이드 내비와 넓은 작업 영역, 스마트폰은 세로형 카드로 전환."],
  ["PCレイアウト", "PC Layout", "电脑布局", "電腦版面", "PC 레이아웃"],
  ["この案を選定候補に保存", "Save as candidate", "保存为候选方案", "儲存為候選方案", "후보로 저장"],
  ["を選択", "Select", "选择", "選擇", "선택"],
  ["システム", "System", "系统", "系統", "시스템"],
  ["セッション明細と日付絞り込みだけで、日・月・任意期間の合計がない。", "Only session details and date filter - no daily/monthly/custom totals.", "只有会话明细和日期筛选，没有日/月/任意期间合计。", "只有會話明細和日期篩選，沒有日/月/任意期間合計。", "세션 명세와 날짜 필터만 있고 일/월/임의 기간 합계가 없음."],
  ["プロモで店舗を選ばず、プレイヤーが選んだ国の全店舗へ送る。", "Instead of selecting stores in promo, send to all stores in the player's chosen country.", "推广不选店铺，发送到玩家选择的国家的全部店铺。", "推廣不選店鋪，發送到玩家選擇的國家的全部店鋪。", "프로모에서 매장을 선택하지 않고 플레이어가 선택한 국가의 전 매장에 전달."],
  ["プロモを中心に、作成・申込・店舗認証・稼働・ポイント・集計までを一本につなぎます。", "Connects promo creation, application, store verification, play, points and aggregation in one flow.", "以推广为中心，将创建·申请·店铺认证·活跃·积分·汇总串联为一条线。", "以推廣為中心，將建立·申請·店鋪認證·活躍·積分·匯總串聯為一條線。", "프로모를 중심으로 생성·신청·매장 인증·플레이·포인트·집계까지 하나로 연결합니다."],
  ["ヘッダーの「公開サイトを見る」から別タブでホームを開く。", "Open home in new tab from 'View Public Site' in header.", "从标题栏的'查看公开网站'在新标签页打开首页。", "從標題列的'查看公開網站'在新分頁開啟首頁。", "헤더의 '공개 사이트 보기'에서 새 탭으로 홈을 엽니다."],
  ["一覧ではプロモの写真・概要・提出画像を確認できない。", "Cannot view promo photos, summary or submitted images in the list.", "在列表中无法确认推广的照片、概要和提交图片。", "在列表中無法確認推廣的照片、概要和提交圖片。", "목록에서는 프로모 사진·개요·제출 이미지를 확인할 수 없음."],
  ["上の公開状態を切り替えて確認してください。", "Toggle the publish status above to check.", "请切换上方的发布状态进行确认。", "請切換上方的發佈狀態進行確認。", "위의 공개 상태를 전환하여 확인하세요."],
  ["全店舗または1店舗、全レートまたは手入力した1レート。複数店舗の一括選択はできない。", "All or 1 store, all or 1 manually entered rate. No multi-store selection.", "全部或1家店铺，全部或手动输入的1个级别。无法批量选择多家店铺。", "全部或1家店鋪，全部或手動輸入的1個級別。無法批量選擇多家店鋪。", "전 매장 또는 1개 매장, 전 레이트 또는 수동 입력 1개 레이트. 복수 매장 일괄 선택 불가."],
  ["公開プロモとは紐付かないキャンペーン画面で、店舗・レート・条件を設定する。", "Set stores, rates and conditions on a campaign screen not linked to public promos.", "在与公开推广不关联的活动画面设置店铺、级别和条件。", "在與公開推廣不關聯的活動畫面設定店鋪、級別和條件。", "공개 프로모와 연결되지 않는 캠페인 화면에서 매장·레이트·조건을 설정."],
  ["写真はアップロードできず、画像URLを入力する。", "Cannot upload photos - enter image URL instead.", "无法上传照片，需要输入图片URL。", "無法上傳照片，需要輸入圖片URL。", "사진을 업로드할 수 없고 이미지 URL을 입력."],
  ["北欧風", "Nordic", "北欧风", "北歐風", "북유럽풍"],
  ["名", "Name", "名", "名", "이름"],
  ["外部の画像URLを入力する方式。端末から写真を選んで登録できない。", "External image URL input method. Cannot select photos from device.", "输入外部图片URL的方式。无法从设备选择照片注册。", "輸入外部圖片URL的方式。無法從裝置選擇照片註冊。", "외부 이미지 URL을 입력하는 방식. 기기에서 사진을 선택하여 등록할 수 없음."],
  ["実DB参照には修正済み。ただし承認待ちの「件数」で、重複を除いた「人数」ではない。", "Fixed for real DB. But shows case count, not unique people count.", "已修正为引用实际DB。但显示的是待审批'件数'而非去重'人数'。", "已修正為引用實際DB。但顯示的是待審批'件數'而非去重'人數'。", "실제 DB 참조로 수정 완료. 다만 승인 대기 '건수'이고 중복 제거한 '인원'이 아님."],
  ["対象店舗だけへ配信", "Distribute to Target Stores Only", "仅向目标店铺发送", "僅向目標店鋪發送", "대상 매장에만 배포"],
  ["対象店舗を複数選び、店舗マスタのレートをそのまま選択する。", "Select multiple target stores and use their rates from master.", "选择多家目标店铺并直接使用店铺主数据的级别。", "選擇多家目標店鋪並直接使用店鋪主資料的級別。", "대상 매장을 여러 곳 선택하고 매장 마스터의 레이트를 그대로 선택."],
  ["専用一覧がなく、店舗の稼働履歴または管理者のプレイヤー詳細まで探す必要がある。", "No dedicated list - must search store play history or admin player details.", "没有专用列表，需要搜索店铺活跃记录或管理员的玩家详情。", "沒有專用列表，需要搜尋店鋪活躍記錄或管理員的玩家詳情。", "전용 목록이 없어 매장 플레이 이력이나 관리자 플레이어 상세에서 찾아야 함."],
  ["左右で比較", "Side-by-side", "左右对比", "左右對比", "좌우 비교"],
  ["店舗にはテーブル・レートマスタがあるが、管理者から全店舗を編集できない。", "Stores have table/rate master, but admin cannot edit all stores.", "店铺有牌桌和级别主数据，但管理员无法编辑全部店铺。", "店鋪有牌桌和級別主資料，但管理員無法編輯全部店鋪。", "매장에는 테이블·레이트 마스터가 있지만 관리자가 전 매장을 편집할 수 없음."],
  ["店舗を複数選択し、各店舗に登録済みのレートからポイント条件を設定する。", "Select multiple stores and set point conditions from each store's registered rates.", "选择多家店铺并从各店铺已注册的级别设置积分条件。", "選擇多家店鋪並從各店鋪已註冊的級別設定積分條件。", "매장을 복수 선택하고 각 매장에 등록된 레이트에서 포인트 조건을 설정."],
  ["店舗・テーブル・レート・席を選び、開始・休憩・終了を記録する。", "Select store, table, rate, seat and record start, break, end.", "选择店铺、牌桌、级别、座位并记录开始、休息、结束。", "選擇店鋪、牌桌、級別、座位並記錄開始、休息、結束。", "매장·테이블·레이트·좌석을 선택하고 시작·휴식·종료를 기록."],
  ["店舗・テーブル・席の選択", "Select Store, Table & Seat", "选择店铺、牌桌和座位", "選擇店鋪、牌桌和座位", "매장·테이블·좌석 선택"],
  ["店舗・テーブル・席を選択してください", "Select store, table and seat", "请选择店铺、牌桌和座位", "請選擇店鋪、牌桌和座位", "매장·테이블·좌석을 선택하세요"],
  ["従来のプロモ申込", "Previous Promo Application", "原有的推广申请", "原有的推廣申請", "기존 프로모 신청"],
  ["従来の対象地域", "Previous Target Region", "原有的目标地区", "原有的目標地區", "기존 대상 지역"],
  ["必要な機能は一部ありますが、画面とデータが分かれているため、次に何をすべきか分かりにくい状態です。", "Some features exist but screens and data are separate, making next steps unclear.", "部分功能已有，但画面和数据分开导致不清楚下一步做什么。", "部分功能已有，但畫面和資料分開導致不清楚下一步做什麼。", "필요한 기능은 일부 있지만 화면과 데이터가 분리되어 다음에 무엇을 해야 할지 알기 어려운 상태입니다."],
  ["数字中心", "Numbers-focused", "数字中心", "數字中心", "숫자 중심"],
  ["日次リセットと最高到達報酬を設定し、4時間なら合計100Pだけを付与する。", "Set daily reset and max reward - e.g. 4 hours grants only 100P total.", "设置日次重置和最高到达报酬，4小时则仅发放合计100P。", "設定日次重置和最高到達報酬，4小時則僅發放合計100P。", "일일 리셋과 최고 도달 보상을 설정하고 4시간이면 합계 100P만 지급."],
  ["時間とポイントを確認", "Check Time and Points", "确认时间和积分", "確認時間和積分", "시간과 포인트 확인"],
  ["時間修正は稼働履歴の詳細、ポイントは別の承認画面で処理する。", "Time corrections in play history detail, points in separate approval screen.", "时间修改在活跃记录详情，积分在另外的审批画面处理。", "時間修改在活躍記錄詳情，積分在另外的審批畫面處理。", "시간 수정은 플레이 이력 상세에서, 포인트는 별도 승인 화면에서 처리."],
  ["比較表示", "Compare", "对比显示", "對比顯示", "비교 표시"],
  ["現行だけ見る", "Current Only", "仅查看现行", "僅查看現行", "현재만 보기"],
  ["申込一覧はあるが、プロモごとの人数・参加者・進捗はまとまっていない。", "Application list exists but per-promo people/participants/progress is not consolidated.", "有申请列表但按推广的人数、参与者和进度没有汇总。", "有申請列表但按推廣的人數、參與者和進度沒有匯總。", "신청 목록은 있지만 프로모별 인원·참가자·진행 상황이 정리되어 있지 않음."],
  ["申込人数、参加者、店舗認証、日別・月別時間、ポイント達成を確認する。", "Check applicant count, participants, store verification, daily/monthly hours, point achievement.", "确认申请人数、参与者、店铺认证、日/月时间和积分达成。", "確認申請人數、參與者、店鋪認證、日/月時間和積分達成。", "신청 인원, 참가자, 매장 인증, 일별·월별 시간, 포인트 달성을 확인."],
  ["申込承認画面は主にタイトル表示で、プロモ画像・概要・提出画像を開けない。", "Approval screen mainly shows titles - cannot view promo images, summary or submissions.", "申请审批画面主要显示标题，无法打开推广图片、概要和提交图片。", "申請審批畫面主要顯示標題，無法打開推廣圖片、概要和提交圖片。", "신청 승인 화면은 주로 제목만 표시되고 프로모 이미지·개요·제출 이미지를 열 수 없음."],
  ["目標だけ見る", "Target Only", "仅查看目标", "僅查看目標", "목표만 보기"],
  ["管理画面の幅が560pxに固定され、多列テーブルと文字が狭い領域へ押し込まれる。", "Admin panel is fixed at 560px wide, cramming multi-column tables into a narrow area.", "管理画面宽度固定为560px，多列表格和文字被压缩到狭窄区域。", "管理畫面寬度固定為560px，多列表格和文字被壓縮到狹窄區域。", "관리 화면 폭이 560px로 고정되어 다중 열 테이블과 텍스트가 좁은 영역에 밀려남."],
  ["設定場所は存在せず、申込時に選ばれた国の全店舗へ配信する。", "No settings location - distribute to all stores in the country selected at application.", "没有设置位置，向申请时选择的国家全部店铺发送。", "沒有設定位置，向申請時選擇的國家全部店鋪發送。", "설정 위치가 없으며 신청 시 선택된 국가의 전 매장에 배포."],
  ["通常付与、日次達成、期間累計を同じプロモ内で設定する。", "Set standard grant, daily achievement and period totals in the same promo.", "在同一推广内设置普通发放、日次达成和期间累计。", "在同一推廣內設定一般發放、日次達成和期間累計。", "일반 지급, 일일 달성, 기간 누적을 같은 프로모 안에서 설정."],
  ["達成型は30日単位の累計。2時間50P、4時間100Pを日ごとにリセットできない。", "Achievement type is 30-day cumulative. Cannot daily-reset 2h=50P, 4h=100P.", "达成型是30日单位的累计。无法日次重置2小时50P、4小时100P。", "達成型是30日單位的累計。無法日次重置2小時50P、4小時100P。", "달성형은 30일 단위 누적. 2시간 50P, 4시간 100P를 일별로 리셋할 수 없음."],
  ["選定候補として保存済み", "Saved as candidate", "已保存为候选方案", "已儲存為候選方案", "후보로 저장됨"],
  ["例: 1000", "e.g. 1000", "例：1000", "例：1000", "예: 1000"],
  ["ログイン状態のまま `/` は開けるが、管理画面に入口がない。", "Can open / when logged in, but no admin panel entry.", "登录状态下可打开/但没有管理画面入口。", "登入狀態下可開啟/但沒有管理畫面入口。", "로그인 상태로 /는 열 수 있지만 관리 화면 입구가 없음."],
  ["プレイ時間(切捨", "Play Time (Trunc.", "游戏时间（截断", "遊戲時間（截斷", "플레이 시간 (절사"],
  // Already in overrides but using different form in source
  ["基本信息、密碼和玩家卡號", "Basic info, password and player card number", "基本信息、密码和玩家卡号", "基本信息、密碼和玩家卡號", "기본 정보, 비밀번호 및 플레이어 카드 번호"],
  ["查看註冊信息", "View Registration Info", "查看注册信息", "查看註冊信息", "등록 정보 보기"],
];

// ─── Step 1: Update ui-translation-overrides.ts ──────────────────────────────
const overridesPath = path.join(ROOT, "src/lib/ui-translation-overrides.ts");
let overridesContent = fs.readFileSync(overridesPath, "utf-8");

const newEntries = ENTRIES.map(([ja, en, zh, hk, ko]) => {
  const esc = s => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return `  entry("${esc(ja)}", "${esc(en)}", "${esc(zh)}", "${esc(hk)}", "${esc(ko)}"),`;
}).join("\n");

overridesContent = overridesContent.replace(
  /\n\];\s*$/,
  `\n\n  // ═══ Auto-added missing translations (Round 3) ═════════════════════════\n${newEntries}\n];\n`
);

fs.writeFileSync(overridesPath, overridesContent, "utf-8");
console.log(`Updated ui-translation-overrides.ts with ${ENTRIES.length} entries (round 3)`);

// ─── Step 2: Update JSON translation files ───────────────────────────────────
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

console.log("\nRound 3 complete!");
