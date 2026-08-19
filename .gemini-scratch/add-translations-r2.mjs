import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");

// ja, en, zh, hk, ko - Round 2 entries
const ENTRIES = [
  // Design theme names / concepts
  ["すりガラス", "Frosted Glass", "磨砂玻璃", "磨砂玻璃", "불투명 유리"],
  ["アイボリー", "Ivory", "象牙色", "象牙色", "아이보리"],
  ["エアリー", "Airy", "轻盈", "輕盈", "에어리"],
  ["コミュニティ", "Community", "社区", "社區", "커뮤니티"],
  ["コーラル", "Coral", "珊瑚色", "珊瑚色", "코럴"],
  ["ゴールド陽光", "Gold Sunshine", "金色阳光", "金色陽光", "골드 선라이트"],
  ["スカイブルー", "Sky Blue", "天蓝色", "天藍色", "스카이블루"],
  ["スマホ特化", "Mobile-first", "手机专用", "手機專用", "모바일 특화"],
  ["フィンテック", "Fintech", "金融科技", "金融科技", "핀테크"],
  ["ポップ", "Pop", "流行", "流行", "팝"],
  ["モノトーン", "Monotone", "单色调", "單色調", "모노톤"],
  ["ラグジュアリー", "Luxury", "奢华", "奢華", "럭셔리"],
  ["ランキング", "Ranking", "排行", "排行", "랭킹"],
  ["リゾート", "Resort", "度假", "度假", "리조트"],
  ["上質紙", "Fine Paper", "高级纸", "高級紙", "고급지"],
  ["純白ベース", "Pure White Base", "纯白基调", "純白基調", "순백 베이스"],
  ["澄んだ白", "Clear White", "澄净白", "澄淨白", "맑은 흰색"],
  ["爽やかミント", "Fresh Mint", "清爽薄荷", "清爽薄荷", "상쾌한 민트"],
  ["路線図", "Route Map", "路线图", "路線圖", "노선도"],
  ["競技中継", "Live Sports", "赛事直播", "賽事直播", "경기 중계"],
  ["大数字", "Large Numbers", "大数字", "大數字", "대형 숫자"],
  ["巨大ボタン", "Large Buttons", "巨大按钮", "巨大按鈕", "대형 버튼"],
  ["静寂", "Serenity", "寂静", "寂靜", "정적"],
  ["活字美", "Typography Beauty", "活字之美", "活字之美", "활자미"],
  ["状態色", "Status Colors", "状态色", "狀態色", "상태 색"],
  ["業務特化", "Business-focused", "业务专用", "業務專用", "업무 특화"],
  ["構造美", "Structural Beauty", "结构之美", "結構之美", "구조미"],
  ["熱量", "Passion", "热量", "熱量", "열정"],
  ["直感", "Intuitive", "直觉", "直覺", "직관"],
  ["品位", "Elegance", "品位", "品位", "품위"],
  ["信頼感", "Trust", "信赖感", "信賴感", "신뢰감"],
  ["先進性", "Innovation", "先进性", "先進性", "선진성"],
  ["高コントラスト", "High Contrast", "高对比", "高對比", "고대비"],
  ["高精度", "High Precision", "高精度", "高精度", "고정밀"],
  ["高視認性", "High Visibility", "高可见性", "高可見性", "고시인성"],
  ["存在感", "Presence", "存在感", "存在感", "존재감"],
  ["迷わない", "No confusion", "不迷路", "不迷路", "헤매지 않음"],
  ["見つけにくい", "Hard to find", "难以找到", "難以找到", "찾기 어려움"],
  ["親しみ", "Friendly", "亲切", "親切", "친근함"],
  ["目に優しい", "Easy on the eyes", "护眼", "護眼", "눈에 편함"],

  // Design theme descriptions
  ["スマホ第一・初めて使うプレイヤー", "Mobile-first, new player experience", "手机优先·新玩家体验", "手機優先·新玩家體驗", "모바일 우선·신규 플레이어"],
  ["親しみやすさ・一般ユーザーホーム", "Friendly, general user home", "亲切·普通用户首页", "親切·一般用戶首頁", "친근함·일반 사용자 홈"],
  ["トーナメント・ランキング・競技演出", "Tournament, Ranking, Competitive", "锦标赛·排行·竞技演出", "錦標賽·排行·競技演出", "토너먼트·랭킹·경기 연출"],
  ["先進的ショーケース・ブランドアピール", "Advanced Showcase, Brand Appeal", "先进展示·品牌吸引", "先進展示·品牌吸引", "첨단 쇼케이스·브랜드 어필"],
  ["VIP会員・高級ホテルプロモーション", "VIP Members, Luxury Hotel Promo", "VIP会员·高级酒店推广", "VIP會員·高級酒店推廣", "VIP 회원·고급 호텔 프로모션"],
  ["ソーシャルフィード・プロモ発見", "Social Feed, Promo Discovery", "社交信息流·推广发现", "社交資訊流·推廣發現", "소셜 피드·프로모 발견"],
  ["プロモ記事・ニュース告知・運用レポート", "Promo Articles, News, Reports", "推广文章·新闻公告·运营报告", "推廣文章·新聞公告·營運報告", "프로모 기사·뉴스·운영 보고서"],
  ["ポイント換算・残高・承認手続き", "Points, Balance, Approval Process", "积分换算·余额·审批流程", "積分換算·餘額·審批流程", "포인트 환산·잔액·승인 절차"],
  ["大型イベント・実況タイマー・KPI", "Large Events, Live Timer, KPI", "大型活动·实况计时·KPI", "大型活動·實況計時·KPI", "대형 이벤트·실황 타이머·KPI"],
  ["海外遠征・ホテル滞在・会場案内", "Overseas Trip, Hotel Stay, Venue Guide", "海外远征·酒店住宿·会场指南", "海外遠征·酒店住宿·會場指南", "해외 원정·호텔 체류·회장 안내"],
  ["登録フロー・多段階渡航申請・店舗移動", "Registration, Multi-step Travel App, Store Transfer", "注册流程·多步旅行申请·店铺转移", "註冊流程·多步旅行申請·店鋪轉移", "등록 플로우·다단계 도항 신청·매장 이동"],
  ["店舗フロア・セッションリアルタイム監視", "Store Floor, Real-time Session Monitoring", "店铺楼层·实时会话监控", "店鋪樓層·即時會話監控", "매장 플로어·실시간 세션 모니터링"],
  ["長期閲覧・集中・アクセシビリティ", "Long-term Viewing, Focus, Accessibility", "长期浏览·专注·无障碍", "長期瀏覽·專注·無障礙", "장기 열람·집중·접근성"],
  ["管理者・店舗スタッフの長時間運用", "Long-term Admin & Staff Operation", "管理员和员工的长时间运营", "管理員和員工的長時間營運", "관리자·매장 직원의 장시간 운용"],
  ["ブランドの視認性向上と日中の快適操作", "Better Brand Visibility, Comfortable Daytime Use", "提升品牌可见性和日间舒适操作", "提升品牌可見性和日間舒適操作", "브랜드 가시성 향상과 주간 편안한 조작"],
  ["通常の座席操作や現場の稼働確認", "Normal seat ops and on-site status check", "日常座位操作和现场活跃确认", "日常座位操作和現場活躍確認", "일반 좌석 조작이나 현장 가동 확인"],

  // Long design descriptions
  ["爽やかなペパーミントとエメラルドグリーン。リアルタイムの稼働・空席を一瞬で判別できるフレッシュなフロア案。", "Peppermint and emerald green. A fresh floor plan for instant real-time occupancy.", "清爽薄荷和翡翠绿。可即时判别实时活跃和空位的清新楼层方案。", "清爽薄荷和翡翠綠。可即時判別即時活躍和空位的清新樓層方案。", "상쾌한 페퍼민트와 에메랄드 그린. 실시간 가동·빈 좌석을 즉시 파악할 수 있는 플로어 안."],
  ["色付けを一切排し、明るいスレートグレーと漆黒の対比だけで構成された静寂なミニマルアート案。", "Pure minimalist art with only bright slate gray and jet black contrast.", "摒弃一切色彩，仅用明亮石板灰和漆黑对比构成的寂静极简艺术方案。", "摒棄一切色彩，僅用明亮石板灰和漆黑對比構成的寂靜極簡藝術方案。", "색상을 완전히 배제하고 밝은 슬레이트 그레이와 칠흑의 대비만으로 구성된 정적 미니멀 아트 안."],
  ["白地に映えるモダンな路線図ラインとステップ番号。複雑な渡航申請や手続きを迷わず進められる案内案。", "Modern route map lines and step numbers on white. Easy navigation for complex travel applications.", "白底上映衬的现代路线图线条和步骤编号。让复杂的旅行申请和手续不迷路的导航方案。", "白底上映襯的現代路線圖線條和步驟編號。讓複雜的旅行申請和手續不迷路的導航方案。", "흰 바탕에 돋보이는 모던한 노선도 라인과 스텝 번호. 복잡한 도항 신청을 헤매지 않고 진행할 수 있는 안내 안."],
  ["白地に映える太い赤枠とスコアボード大数字。スポーツ中継のような白熱のトーナメント進行状況を見せる案。", "Bold red frames and scoreboard numbers on white. Intense tournament progress like live sports.", "白底上映衬的粗红框和记分板大数字。展示如体育直播般激烈的锦标赛进度方案。", "白底上映襯的粗紅框和記分板大數字。展示如體育直播般激烈的錦標賽進度方案。", "흰 바탕에 돋보이는 굵은 빨간 프레임과 스코어보드 숫자. 스포츠 중계 같은 토너먼트 진행 안."],
  ["白背景に映える赤と鮮烈な黄色のアクセント。圧倒的な明るさと清潔感を持つ新時代の本命ライト案。", "Red and vivid yellow accents on white. Overwhelmingly bright and clean next-gen light theme.", "白底上映衬的红色和鲜黄色点缀。具有压倒性明亮感和洁净感的新时代本命亮色方案。", "白底上映襯的紅色和鮮黃色點綴。具有壓倒性明亮感和潔淨感的新時代本命亮色方案。", "흰 배경에 빨강과 선명한 노란색 액센트. 압도적인 밝음과 청결감의 차세대 라이트 안."],
  ["透明感あふれるすりガラスとやわらかなパステルグラデーション。次世代の透明感と浮遊感を醸し出す案。", "Translucent frosted glass and soft pastel gradients. Next-gen transparency and floating feel.", "充满通透感的磨砂玻璃和柔和的粉彩渐变。营造次世代通透感和漂浮感的方案。", "充滿通透感的磨砂玻璃和柔和的粉彩漸變。營造次世代通透感和漂浮感的方案。", "투명감 넘치는 불투명 유리와 부드러운 파스텔 그라데이션. 차세대 투명감과 부유감을 연출하는 안."],
  ["雲のように浮き立つやわらかなカードと超大型ボタン。スマホの片手操作を極限まで快適にしたデザイン。", "Soft floating cards and extra-large buttons. Extremely comfortable one-handed mobile design.", "如云般浮起的柔软卡片和超大按钮。将手机单手操作舒适度推向极致的设计。", "如雲般浮起的柔軟卡片和超大按鈕。將手機單手操作舒適度推向極致的設計。", "구름처럼 떠오르는 부드러운 카드와 초대형 버튼. 스마트폰 한 손 조작을 극한까지 편하게 한 디자인."],
  ["金融・医療システムのような澄み切った白と青の罫線。長時間の管理・承認業務でも疲れないオペレーション案。", "Crystal-clear white and blue lines like financial systems. Fatigue-free for long operations.", "如金融医疗系统般澄净的白蓝线条。长时间管理审批也不疲劳的运营方案。", "如金融醫療系統般澄淨的白藍線條。長時間管理審批也不疲勞的營運方案。", "금융·의료 시스템 같은 맑은 흰색과 파란 줄. 장시간 관리·승인 업무에도 피로하지 않는 오퍼레이션 안."],
  ["高級な上質紙の質感と美しい明朝体活字。記事や運営告知を雑誌のように読ませるエレガント案。", "Fine paper texture and beautiful serif typography. Elegant magazine-style reading experience.", "高级纸质感和美丽明朝体活字。让文章和运营公告如杂志般阅读的优雅方案。", "高級紙質感和美麗明朝體活字。讓文章和營運公告如雜誌般閱讀的優雅方案。", "고급 용지의 질감과 아름다운 명조체. 기사나 운영 공지를 잡지처럼 읽게 하는 엘레건트 안."],
  ["明るいコーラルピンクとフレッシュイエロー。若いプレイヤーの発見性と回遊率を高めるポップカジュアル案。", "Bright coral pink and fresh yellow. Pop-casual design for young player discovery.", "明亮的珊瑚粉和清新黄色。提高年轻玩家发现性和回游率的流行休闲方案。", "明亮的珊瑚粉和清新黃色。提高年輕玩家發現性和回遊率的流行休閒方案。", "밝은 코럴 핑크와 프레시 옐로우. 젊은 플레이어의 발견성과 회유율을 높이는 팝 캐주얼 안."],
  ["暖かな陽光のゴールドアンバー。ランキングや残時間の緊迫感を鮮やかに演出する熱量溢れるスポーツ案。", "Warm gold amber sunshine. Vivid passion-filled sports theme with ranking tension.", "温暖阳光的金琥珀色。鲜明演绎排行和剩余时间紧迫感的热情体育方案。", "溫暖陽光的金琥珀色。鮮明演繹排行和剩餘時間緊迫感的熱情體育方案。", "따뜻한 햇살의 골드 앰버. 랭킹이나 남은 시간의 긴박감을 선명하게 연출하는 열정 넘치는 스포츠 안."],
  ["暖かみのあるアイボリーと上品なシャンパンゴールド。ラグジュアリーホテルのような格調高きVIPサロン案。", "Warm ivory and elegant champagne gold. A prestigious VIP salon like a luxury hotel.", "温暖的象牙色和优雅的香槟金。如豪华酒店般高格调的VIP沙龙方案。", "溫暖的象牙色和優雅的香檳金。如豪華酒店般高格調的VIP沙龍方案。", "따뜻한 아이보리와 우아한 샴페인 골드. 럭셔리 호텔 같은 격조 높은 VIP 살롱 안."],
  ["マニラのリゾートビーチを想起させる澄み渡るスカイブルー。遠征・ホテル・会場案内を旅感覚で楽しく見る案。", "Crystal-clear Manila sky blue. Travel-inspired venue and hotel guide experience.", "让人联想到马尼拉度假海滩的澄净天蓝。以旅行感觉愉快查看远征·酒店·会场指南的方案。", "讓人聯想到馬尼拉度假海灘的澄淨天藍。以旅行感覺愉快查看遠征·酒店·會場指南的方案。", "마닐라 리조트 비치를 떠올리는 맑은 스카이블루. 원정·호텔·회장 안내를 여행 기분으로 즐기는 안."],
  ["北欧インテリアのようなやわらかな自然光と丸み。毎日の閲覧でも目に優しい心地よいライト案。", "Soft Nordic natural light and rounded shapes. Comfortable daily viewing light theme.", "如北欧家居般柔和的自然光和圆润。每天浏览也舒适护眼的亮色方案。", "如北歐家居般柔和的自然光和圓潤。每天瀏覽也舒適護眼的亮色方案。", "북유럽 인테리어 같은 부드러운 자연광과 둥근 모양. 매일 봐도 눈이 편한 라이트 안."],
  ["大手フィンテック・金融アプリのような、完璧な可読性と青基調の信頼感を持つ数字中心ダッシュボード案。", "Fintech-style dashboard with perfect readability and blue-toned trust.", "如大型金融科技应用般完美可读性和蓝色基调信赖感的数字中心仪表盘方案。", "如大型金融科技應用般完美可讀性和藍色基調信賴感的數字中心儀表板方案。", "대형 핀테크·금융 앱 같은 완벽한 가독성과 파란 톤의 신뢰감을 가진 숫자 중심 대시보드 안."],

  // Workflow/business flow descriptions
  ["いまの業務フロー", "Current Workflow", "目前的业务流程", "目前的業務流程", "현재 업무 플로우"],
  ["目指す業務フロー", "Target Workflow", "目标业务流程", "目標業務流程", "목표 업무 플로우"],
  ["プロモを見て申込", "View and Apply for Promo", "查看并申请推广", "查看並申請推廣", "프로모를 보고 신청"],
  ["プロモ作成と公開", "Create and Publish Promo", "创建并发布推广", "建立並發佈推廣", "프로모 생성과 공개"],
  ["書類審査・店舗認証", "Document Review, Store Verification", "文件审核·店铺认证", "文件審核·店鋪認證", "서류 심사·매장 인증"],
  ["店舗で稼働", "Play at Store", "在店铺活跃", "在店鋪活躍", "매장에서 플레이"],
  ["結果を一画面で確認", "Check Results in One View", "在一个画面确认结果", "在一個畫面確認結果", "결과를 한 화면에서 확인"],
  ["全体を設計・監査する", "Design and Audit Overall", "设计和审计整体", "設計和審計整體", "전체를 설계·감사"],
  ["全体プロモの条件設計", "Overall Promo Condition Design", "整体推广条件设计", "整體推廣條件設計", "전체 프로모 조건 설계"],
  ["全店舗の集計と例外対応", "All-store Aggregation and Exceptions", "全店铺汇总和例外处理", "全店鋪匯總和例外處理", "전 매장 집계와 예외 대응"],
  ["時間修正と店舗ポイント確認", "Time Correction and Store Point Check", "时间修改和店铺积分确认", "時間修改和店鋪積分確認", "시간 수정과 매장 포인트 확인"],
  ["時間修正依頼", "Time Correction Request", "时间修改请求", "時間修改請求", "시간 수정 요청"],
  ["現場情報を確認", "Check On-site Info", "确认现场信息", "確認現場資訊", "현장 정보 확인"],
  ["店舗で起きた事実を確認する", "Verify Events at Store", "确认在店铺发生的事实", "確認在店鋪發生的事實", "매장에서 발생한 사실 확인"],
  ["プロモ作成時に、そのプロモ専用の付与方式とポイント数を設定", "Set promo-specific grant method and points when creating", "创建推广时设置专用发放方式和积分数", "建立推廣時設定專用發放方式和積分數", "프로모 생성 시 전용 지급 방식과 포인트 수 설정"],
  ["プロモ作成時に対象店舗を複数指定し、対象外店舗には配信しない。", "Select multiple target stores and exclude others when creating promo.", "创建推广时指定多家目标店铺，不向其他店铺发送。", "建立推廣時指定多家目標店鋪，不向其他店鋪發送。", "프로모 생성 시 대상 매장을 여러 곳 지정하고 대상 외 매장에는 전달하지 않음."],
  ["プロモ作成時に選んだ店舗だけへ認証依頼を送る。", "Send verification requests only to stores selected during promo creation.", "仅向创建推广时选择的店铺发送认证请求。", "僅向建立推廣時選擇的店鋪發送認證請求。", "프로모 생성 시 선택한 매장에만 인증 요청을 전송."],
  ["対象店舗、写真、概要、報酬条件を確認して必要書類を提出する。", "Review target stores, photos, summary, rewards and submit documents.", "确认目标店铺、照片、概要、报酬条件并提交必要文件。", "確認目標店鋪、照片、概要、報酬條件並提交必要文件。", "대상 매장, 사진, 개요, 보상 조건을 확인하고 필요 서류를 제출."],
  ["訪問国・日程・パスポート・航空券を提出する。", "Submit visit country, schedule, passport and flight ticket.", "提交访问国、日程、护照和机票。", "提交到訪國、日程、護照和機票。", "방문국·일정·여권·항공권을 제출."],
  ["プロモを選び、本名・パスポート・フライトチケットを提出します。", "Select promo and submit legal name, passport and flight ticket.", "选择推广并提交真实姓名、护照和机票。", "選擇推廣並提交真實姓名、護照和機票。", "프로모를 선택하고 본명·여권·항공권을 제출합니다."],
  ["内容と書類を確認", "Review Content and Documents", "确认内容和文件", "確認內容和文件", "내용과 서류 확인"],
  ["内容を確認して申込", "Review and Apply", "确认内容并申请", "確認內容並申請", "내용을 확인하고 신청"],
  ["プロモ概要と提出画像を同じ詳細画面で確認し、承認する。", "Review promo summary and submitted images in the same detail view, then approve.", "在同一详情画面确认推广概要和提交图片并审批。", "在同一詳情畫面確認推廣概要和提交圖片並審批。", "프로모 개요와 제출 이미지를 같은 상세 화면에서 확인하고 승인."],
  ["写真アップロード、概要、期間、申込条件をまとめて登録する。", "Register photo upload, summary, dates and application conditions together.", "统一登记照片上传、概要、期间和申请条件。", "統一登記照片上傳、概要、期間和申請條件。", "사진 업로드, 개요, 기간, 신청 조건을 한 번에 등록."],
  ["写真選択、プレビュー、差し替え、削除までコンテンツ画面で完結する。", "Photo select, preview, replace, delete - all in the content screen.", "照片选择、预览、替换、删除都在内容画面完成。", "照片選擇、預覽、替換、刪除都在內容畫面完成。", "사진 선택, 프리뷰, 교체, 삭제까지 콘텐츠 화면에서 완결."],
  ["承認待ち作業としてダッシュボードへ表示し、依頼時刻・元時刻・理由を比較して承認する。", "Show pending approvals on dashboard, compare request time, original time and reason, then approve.", "作为待审批任务显示在仪表盘上，比较请求时刻、原始时刻和理由后审批。", "作為待審批任務顯示在儀表板上，比較請求時刻、原始時刻和理由後審批。", "승인 대기 작업을 대시보드에 표시하고 요청 시각·원래 시각·사유를 비교하여 승인."],
  ["受入、テーブル、稼働時間、修正依頼を店舗の作業一覧で処理する。", "Handle acceptance, tables, play time, and corrections in the store's task list.", "在店铺任务列表中处理接收、牌桌、活跃时间和修改请求。", "在店鋪任務列表中處理接收、牌桌、活躍時間和修改請求。", "수용, 테이블, 플레이 시간, 수정 요청을 매장 작업 목록에서 처리."],
  ["プロモ別カードから、申込者、承認状況、稼働時間、達成率を確認する。", "Check applicants, approval status, play time and achievement rate from promo cards.", "从推广卡片确认申请者、审批状况、活跃时间和达成率。", "從推廣卡片確認申請者、審批狀況、活躍時間和達成率。", "프로모별 카드에서 신청자, 승인 상황, 플레이 시간, 달성률을 확인."],
  ["申込者・承認状況・現在利用中・利用予定をプロモ単位で確認できます", "View applicants, approvals, current users, and scheduled users by promo", "可按推广查看申请者、审批状况、当前使用中和使用预定", "可按推廣查看申請者、審批狀況、目前使用中和使用預定", "신청자·승인 상황·현재 이용 중·이용 예정을 프로모 단위로 확인할 수 있습니다"],
  ["プロモごとの稼働詳細と集計結果を表示します。", "Show play details and aggregated results per promo.", "按推广显示活跃详情和汇总结果。", "按推廣顯示活躍詳情和匯總結果。", "프로모별 플레이 상세와 집계 결과를 표시합니다."],
  ["プレイヤー別・店舗別・レート別に日次、月次、任意期間を集計する。", "Aggregate by player, store, rate - daily, monthly, custom period.", "按玩家、店铺、级别进行日次、月次、任意期间汇总。", "按玩家、店鋪、級別進行日次、月次、任意期間匯總。", "플레이어별·매장별·레이트별로 일별, 월별, 임의 기간을 집계."],
  ["自分のポイントや稼働時間の確定", "Confirm your points and play time", "确定自己的积分和活跃时间", "確定自己的積分和活躍時間", "자신의 포인트와 플레이 시간 확정"],
  ["自分の申込と稼働を記録する", "Record your applications and play", "记录自己的申请和活跃", "記錄自己的申請和活躍", "자신의 신청과 플레이를 기록"],
  ["自店舗で受け入れるプレイヤーを承認する。", "Approve players accepted at your store.", "审批本店接收的玩家。", "審批本店接收的玩家。", "자기 매장에서 수용하는 플레이어를 승인."],
  ["管理者は店舗を選んで設定・監査でき、店舗は自店舗だけを日常管理する。", "Admin selects stores for settings/audit, stores manage only their own.", "管理员可选择店铺进行设置和审计，店铺仅管理自己。", "管理員可選擇店鋪進行設定和審計，店鋪僅管理自己。", "관리자는 매장을 선택하여 설정·감사하고, 매장은 자기 매장만 일상 관리."],

  // Misc remaining
  ["↻ 更新", "↻ Refresh", "↻ 刷新", "↻ 重新整理", "↻ 새로고침"],
  ["宿泊チケット", "Accommodation Ticket", "住宿票", "住宿票", "숙박 티켓"],
  ["旅程", "Itinerary", "行程", "行程", "여정"],
  ["利用予定", "Scheduled Use", "使用预定", "使用預定", "이용 예정"],
  ["明確な導線", "Clear Navigation", "明确的导航", "明確的導航", "명확한 동선"],
  ["本命進化", "Main Evolution", "本命进化", "本命進化", "본명 진화"],
  ["公開ホーム確認", "Check Public Home", "确认公开首页", "確認公開首頁", "공개 홈 확인"],
  ["未設定（編集してください）", "Not Set (Please edit)", "未设置（请编辑）", "未設定（請編輯）", "미설정 (편집해 주세요)"],
  ["未対応", "Not Supported", "未对应", "未對應", "미대응"],
  ["一部対応", "Partially Supported", "部分对应", "部分對應", "일부 대응"],
  ["対応済み", "Supported", "已对应", "已對應", "대응 완료"],
  ["最優先", "Top Priority", "最优先", "最優先", "최우선"],
  ["個別調整が必要です", "Requires individual adjustment", "需要个别调整", "需要個別調整", "개별 조정이 필요합니다"],
  ["プロモと店舗の紐付け", "Promo-Store Linking", "推广和店铺关联", "推廣和店鋪關聯", "프로모와 매장 연결"],
  ["ポイント条件は別管理", "Point conditions managed separately", "积分条件单独管理", "積分條件單獨管理", "포인트 조건은 별도 관리"],
  ["国の全店舗へ配信", "Distribute to all stores in the country", "向该国全部店铺发送", "向該國全部店鋪發送", "해당 국가의 전 매장에 배포"],
  ["店舗・レートを複数選択", "Multi-select Stores & Rates", "多选店铺和级别", "多選店鋪和級別", "매장·레이트 복수 선택"],
  ["店舗・レート・達成条件", "Stores, Rates & Achievement Conditions", "店铺·级别·达成条件", "店鋪·級別·達成條件", "매장·레이트·달성 조건"],
  ["店舗・レート指定", "Specify Store & Rate", "指定店铺和级别", "指定店鋪和級別", "매장·레이트 지정"],
  ["写真・概要", "Photos & Summary", "照片·概要", "照片·概要", "사진·개요"],
  ["写真・概要・公開期間", "Photos, Summary & Publication Period", "照片·概要·公开期间", "照片·概要·公開期間", "사진·개요·공개 기간"],
  ["プロモを1か所で作成", "Create Promo in One Place", "在一处创建推广", "在一處建立推廣", "프로모를 한곳에서 생성"],
  ["ダッシュボードに「5件 / 3人」と表示し、押すと対象一覧へ移動する。", "Show '5 cases / 3 people' on dashboard, tap to navigate.", "在仪表盘显示'5件/3人'，点击跳转到列表。", "在儀表板顯示'5件/3人'，點擊跳轉到列表。", "대시보드에 '5건 / 3명'으로 표시, 누르면 목록으로 이동."],
  ["本日付与予定の明細", "Today's Scheduled Grants", "今日预定发放明细", "今日預定發放明細", "오늘 지급 예정 내역"],
  ["本日作成された付与予定はありません", "No scheduled grants created today", "今日没有创建预定发放", "今日沒有建立預定發放", "오늘 생성된 지급 예정이 없습니다"],
  ["進行中 (38.5h)", "In Progress (38.5h)", "进行中 (38.5h)", "進行中 (38.5h)", "진행 중 (38.5h)"],
  ["達成ボーナス +500pt 受取", "Achievement Bonus +500pt Received", "达成奖励 +500pt 领取", "達成獎勵 +500pt 領取", "달성 보너스 +500pt 수령"],
  ["2/5 NL レーキバック稼働", "2/5 NL Rakeback Active", "2/5 NL 返佣活跃", "2/5 NL 返佣活躍", "2/5 NL 레이크백 가동"],
  ["sum プレイ時間", "sum Play Time", "sum 游戏时间", "sum 遊戲時間", "sum 플레이 시간"],
  ["sum 報酬", "sum Reward", "sum 报酬", "sum 報酬", "sum 보상"],
  ["← PLAYER HOME", "← PLAYER HOME", "← PLAYER HOME", "← PLAYER HOME", "← PLAYER HOME"],

  // Korean strings from korean-locale UI
  ["가입 시 입력한 기본 정보", "Basic info entered during registration", "注册时输入的基本信息", "註冊時輸入的基本資訊", "가입 시 입력한 기본 정보"],
  ["가입 정보 보기", "View Registration Info", "查看注册信息", "查看註冊資訊", "가입 정보 보기"],
  ["개", "items", "个", "個", "개"],
  ["관리자가 서류를 확인 중입니다", "Admin is reviewing documents", "管理员正在确认文件", "管理員正在確認文件", "관리자가 서류를 확인 중입니다"],
  ["기본 가입 정보", "Basic Registration Info", "基本注册信息", "基本註冊資訊", "기본 가입 정보"],
  ["기본 정보, 비밀번호 및 플레이어 카드 번호", "Basic info, password and player card number", "基本信息、密码和玩家卡号", "基本資訊、密碼和玩家卡號", "기본 정보, 비밀번호 및 플레이어 카드 번호"],
  ["달성", "Achieved", "达成", "達成", "달성"],
  ["매장 승인 대기 중", "Waiting for store approval", "等待店铺审批", "等待店鋪審批", "매장 승인 대기 중"],
  ["미션 잔액", "Mission Balance", "任务余额", "任務餘額", "미션 잔액"],
  ["보통 영업일 기준 1~2일 내에 완료됩니다.", "Usually completed within 1-2 business days.", "通常在1~2个工作日内完成。", "通常在1~2個工作日內完成。", "보통 영업일 기준 1~2일 내에 완료됩니다."],
  ["본 프로모션 조건 달성 전까지 일반 포인트 적립은 일시 중단됩니다.", "Standard points will be paused until promo conditions are met.", "在达成本推广条件之前，普通积分积累暂停。", "在達成本推廣條件之前，一般積分累積暫停。", "본 프로모션 조건 달성 전까지 일반 포인트 적립은 일시 중단됩니다."],
  ["세션 화면으로", "To Session Screen", "前往会话画面", "前往會話畫面", "세션 화면으로"],
  ["완료 시간", "Completion Time", "完成时间", "完成時間", "완료 시간"],
  ["완료됨", "Completed", "已完成", "已完成", "완료됨"],
  ["이메일", "Email", "电子邮箱", "電子郵箱", "이메일"],
  ["인증된 매장을 선택하여 세션을 시작해 주세요.", "Select a verified store to start a session.", "请选择已认证的店铺开始会话。", "請選擇已認證的店鋪開始會話。", "인증된 매장을 선택하여 세션을 시작해 주세요."],
  ["일정 관리하기", "Manage Schedule", "管理日程", "管理日程", "일정 관리하기"],
  ["일정 변경하기", "Change Schedule", "变更日程", "變更日程", "일정 변경하기"],
  ["전화번호 (선택)", "Phone Number (Optional)", "电话号码（选填）", "電話號碼（選填）", "전화번호 (선택)"],
  ["진행 중", "In Progress", "进行中", "進行中", "진행 중"],
  ["프로모션 보기", "View Promotion", "查看推广活动", "查看推廣活動", "프로모션 보기"],
  ["프로모션을 선택하고 필요한 서류를 제출하세요.", "Select a promotion and submit required documents.", "选择推广活动并提交必要文件。", "選擇推廣活動並提交必要文件。", "프로모션을 선택하고 필요한 서류를 제출하세요."],
  ["프로모션을 신청하자", "Let's Apply for Promotion", "申请推广活动吧", "申請推廣活動吧", "프로모션을 신청하자"],
  ["프로필 정보를 가져오는데 실패했습니다", "Failed to load profile info", "获取个人信息失败", "取得個人資訊失敗", "프로필 정보를 가져오는데 실패했습니다"],
  ["플레이 예정 기간 및 시간대 등록", "Register Play Schedule and Time", "注册游戏预定期间和时间段", "註冊遊戲預定期間和時間段", "플레이 예정 기간 및 시간대 등록"],
  ["한국어", "Korean", "韩语", "韓語", "한국어"],
  ["활성 시작이 가능합니다", "Ready to start playing", "可以开始活跃了", "可以開始活躍了", "활성 시작이 가능합니다"],
  ["활성 이력", "Activity History", "活跃记录", "活躍記錄", "활성 이력"],
  ["활성 일정 종료 (프로모션 종료)", "Activity Schedule End (Promo End)", "活跃日程结束（推广结束）", "活躍日程結束（推廣結束）", "활성 일정 종료 (프로모션 종료)"],
  ["활성 일정 종료 임박", "Activity Schedule Ending Soon", "活跃日程即将结束", "活躍日程即將結束", "활성 일정 종료 임박"],
  ["1개 매장 이상 인증 시 세션을 시작할 수 있습니다.", "You can start a session once 1+ stores are verified.", "至少有1家店铺认证后可开始会话。", "至少有1家店鋪認證後可開始會話。", "1개 매장 이상 인증 시 세션을 시작할 수 있습니다."],

  // Backslash-n strings
  ["稼働時間やボーナスで\\n獲得したポイント", "Points earned from\\nplay time and bonuses", "通过活跃时间和奖励\\n获得的积分", "透過活躍時間和獎勵\\n獲得的積分", "플레이 시간이나 보너스로\\n획득한 포인트"],
  ["条件達成後に確定する\\nプロモポイント", "Promo points confirmed\\nafter meeting conditions", "条件达成后确定的\\n推广积分", "條件達成後確定的\\n推廣積分", "조건 달성 후 확정되는\\n프로모 포인트"],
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
  `\n\n  // ═══ Auto-added missing translations (Round 2) ═════════════════════════\n${newEntries}\n];\n`
);

fs.writeFileSync(overridesPath, overridesContent, "utf-8");
console.log(`Updated ui-translation-overrides.ts with ${ENTRIES.length} entries (round 2)`);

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

console.log("\nRound 2 complete!");
