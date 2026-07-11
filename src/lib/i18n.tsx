"use client";

import React, { createContext, useContext, useState, useEffect } from "react";

export type Locale = "ja" | "en" | "zh" | "hk" | "ko";

const translations = {
  ja: {
    // 認証・基本
    "login_required": "プレイヤーとしてログインしてください。",
    "login": "ログイン",
    "logout": "ログアウト",
    "home": "ホーム",
    "more": "その他",
    "profile": "プロフィール",
    "kyc_verification": "KYC認証",
    "promo_verification": "プロモ認証",
    "history": "履歴",
    "exchange": "ポイント交換",
    "loading": "読み込み中...",

    "login_desc": "メールアドレスとパスワードでログイン。ロールはサーバー側で自動判別されます。",
    "email": "メールアドレス",
    "password": "パスワード",
    "demo_accounts_desc": "タップで即ログイン（パスワード: password123）",
    "new_here_desc": "はじめての方は新規登録へ",
    "back_to_top": "← トップページへ戻る",

    // 新規登録画面
    "signup_desc": "プロモ利用前の第1段階の登録です。ログイン後にパスポート情報などを追加できます。",
    "step_pre_reg": "1. 仮登録",
    "step_promo": "2. プロモ申込",
    "step_card": "任意. カード番号",
    "reg_form": "新規登録フォーム",
    "required_fields_desc": "必須項目をすべて入力してください",
    "real_name_help": "パスポート記載の英字と完全一致させてください",
    "dob_help": "パスポートに記載の生年月日と一致させてください",
    "password_placeholder": "6文字以上",
    "register_button": "新規登録する",
    "registering_button": "登録中...",
    "already_have_account": "既にアカウントをお持ちの方",
    "success_registration": "登録しました（①仮登録）",
    "signup_success_auto_login_fail": "登録は完了しましたが、自動ログインに失敗しました。ログインページからお試しください。",
    "registration_error": "登録処理でエラーが発生しました",

    // ランディングページ
    "nav_home": "ホーム",
    "nav_topics": "トピックス",
    "nav_campaign": "SNSキャンペーン",
    "nav_event": "イベント",
    "lp_hero_desc": "海外ポーカールームでのプレイ時間を、円建てポイントへ。\nニュースやキャンペーンを縦スクロールでお届けします。",
    "lp_signup_btn": "SIGN UP / 新規登録",
    "lp_login_btn": "LOGIN / ログイン",
    "lp_entry_btn": "ENTRY / 新規登録",
    "desc_topics": "注目のプロモーションやニュースをご紹介しています。",
    "desc_campaign": "SNSキャンペーンや登録促進企画をまとめています。",
    "desc_event": "提携店舗やイベント情報をご紹介しています。",
    "desc_more": "その他のプロモーション情報です。",
    "no_content": "現在公開中のコンテンツはございません。",
    "lp_stay_connected": "STAY CONNECTED.",
    "lp_footer_desc": "新着プロモ、提携店舗、イベント情報をまとめてお届けしています。",
    "lp_footer_sub": "海外ポーカールームのプレイ時間を、宿泊や食事券へ変えるモバイル特化リワードLP。",
    "design_selection": "デザイン選び",

    // ダッシュボード・ホーム
    "dashboard": "ダッシュボード",
    "balance": "ポイント残高",
    "pending_points": "承認待ち",
    "last_active": "最終稼働日",
    "active_session": "現在稼働中のセッション",
    "no_active_session": "現在稼働中のセッションはありません。",
    "registered_rooms": "認証済み店舗",
    "no_registered_rooms": "認証済みの店舗がありません。まずはプロフィールからプロモ申込を行ってください。",
    "availability": "登録済みの稼働可能日",
    "add_availability": "＋ 稼働可能日を追加",
    "no_availability": "登録された稼働可能日がありません。",

    // 稼働セッション詳細
    "room": "店舗",
    "table": "テーブル",
    "seat": "席",
    "rate": "レート",
    "elapsed_time": "経過時間",
    "break": "休憩",
    "resume": "復帰",
    "transfer": "テーブル移動",
    "end": "セッション終了",
    "start_session": "稼働を開始する",

    // プロフィール
    "edit_profile": "プロフィール編集",
    "real_name": "本名（アルファベット）",
    "screen_name": "スクリーンネーム",
    "dob": "生年月日",
    "phone": "電話番号",
    "passport": "パスポート画像",
    "flight_ticket": "フライトチケット画像",
    "save": "保存する",
    "cancel": "キャンセル",
    "languages": "言語",
    "select_language": "言語切替",
  },
  en: {
    // Auth & Basics
    "login_required": "Please login as a player.",
    "login": "Login",
    "logout": "Logout",
    "home": "Home",
    "more": "More",
    "profile": "Profile",
    "kyc_verification": "KYC",
    "promo_verification": "Promo",
    "history": "History",
    "exchange": "Point Exchange",
    "loading": "Loading...",

    "login_desc": "Log in with your email and password. Your role will be automatically detected.",
    "email": "Email Address",
    "password": "Password",
    "demo_accounts_desc": "Tap to login instantly (Password: password123)",
    "new_here_desc": "New here? Go to Sign Up",
    "back_to_top": "← Back to Top Page",

    // Sign Up Screen
    "signup_desc": "This is the first stage of registration before using promotion. You can add passport info, etc. after logging in.",
    "step_pre_reg": "1. Temporary Reg.",
    "step_promo": "2. Promo Apply",
    "step_card": "Optional Card",
    "reg_form": "REGISTRATION FORM",
    "required_fields_desc": "Please fill in all required fields",
    "real_name_help": "Must match the alphabet on your passport exactly",
    "dob_help": "Must match the date of birth on your passport",
    "password_placeholder": "6 or more characters",
    "register_button": "SIGN UP",
    "registering_button": "REGISTERING...",
    "already_have_account": "Already have an account?",
    "success_registration": "Registered successfully (1. Temporary Registration)",
    "signup_success_auto_login_fail": "Registration completed, but automatic login failed. Please try from the login page.",
    "registration_error": "An error occurred during registration",

    // Dashboard & Home
    "dashboard": "Dashboard",
    "balance": "Points Balance",
    "pending_points": "Pending",
    "last_active": "Last Active",
    "active_session": "Active Session",
    "no_active_session": "No active session at the moment.",
    "registered_rooms": "Approved Rooms",
    "no_registered_rooms": "No approved rooms. Please apply for a promotion in your profile first.",
    "availability": "Scheduled Availability",
    "add_availability": "+ Add Availability",
    "no_availability": "No availability schedules registered.",

    // Session details
    "room": "Room",
    "table": "Table",
    "seat": "Seat",
    "rate": "Rate",
    "elapsed_time": "Elapsed Time",
    "break": "Break",
    "resume": "Resume",
    "transfer": "Transfer Table",
    "end": "End Session",
    "start_session": "Start Session",

    // Profile
    "edit_profile": "Edit Profile",
    "real_name": "Real Name (Alphabet)",
    "screen_name": "Screen Name",
    "dob": "Date of Birth",
    "phone": "Phone Number",
    "passport": "Passport Image",
    "flight_ticket": "Flight Ticket Image",
    "save": "Save Changes",
    "cancel": "Cancel",
    "languages": "Language",
    "select_language": "Change Language",
  },
  zh: {
    "login_required": "请作为玩家登录。",
    "login": "登录",
    "logout": "登出",
    "home": "首页",
    "more": "其他",
    "profile": "个人主页",
    "kyc_verification": "KYC认证",
    "promo_verification": "推广认证",
    "history": "历史记录",
    "exchange": "积分兑换",
    "loading": "加载中...",

    "login_desc": "使用您的电子邮件和密码登录。系统会自动识别您的角色。",
    "email": "电子邮箱",
    "password": "密码",
    "demo_accounts_desc": "点击即可一键登录（密码: password123）",
    "new_here_desc": "首次使用？前往注册新账号",
    "back_to_top": "← 返回首页",

    // Sign Up Screen
    "signup_desc": "这是使用推广前的第一阶段注册。您可以在登录后添加护照信息等。",
    "step_pre_reg": "1. 临时注册",
    "step_promo": "2. 申请推广",
    "step_card": "选填. 会员卡号",
    "reg_form": "注册表单",
    "required_fields_desc": "请填写所有必填项",
    "real_name_help": "必须与护照上的英文完全一致",
    "dob_help": "必须与护照上的出生日期一致",
    "password_placeholder": "6个字符以上",
    "register_button": "注册",
    "registering_button": "注册中...",
    "already_have_account": "已有账号？",
    "success_registration": "注册成功（①临时注册）",
    "signup_success_auto_login_fail": "注册已完成，但自动登录失败。请尝试从登录页面登录。",
    "registration_error": "注册过程中发生错误",

    "dashboard": "控制面板",
    "balance": "积分余额",
    "pending_points": "待审核",
    "last_active": "最后活跃日",
    "active_session": "当前进行的会话",
    "no_active_session": "当前没有进行的会话。",
    "registered_rooms": "已验证店铺",
    "no_registered_rooms": "没有已验证的店铺。请先在个人主页申请推广。",
    "availability": "登记的活跃日程",
    "add_availability": "＋ 添加活跃日程",
    "no_availability": "没有登记 of 活跃日程。",

    "room": "店铺",
    "table": "牌桌",
    "seat": "座位",
    "rate": "级别",
    "elapsed_time": "已进行时间",
    "break": "离桌",
    "resume": "回桌",
    "transfer": "换桌",
    "end": "结束会话",
    "start_session": "开始记录会话",

    "edit_profile": "编辑个人资料",
    "real_name": "真实姓名（英文）",
    "screen_name": "昵称",
    "dob": "出生日期",
    "phone": "电话号码",
    "passport": "护照照片",
    "flight_ticket": "机票照片",
    "save": "保存",
    "cancel": "取消",
    "languages": "语言",
    "select_language": "切换语言",
  },
  hk: {
    "login_required": "請作為玩家登錄。",
    "login": "登入",
    "logout": "登出",
    "home": "首頁",
    "more": "其他",
    "profile": "個人主頁",
    "kyc_verification": "KYC認證",
    "promo_verification": "推廣認證",
    "history": "歷史記錄",
    "exchange": "積分兌換",
    "loading": "載入中...",

    "login_desc": "使用您的電子郵件和密碼登錄。系統會自動識別您的角色。",
    "email": "電子郵箱",
    "password": "密碼",
    "demo_accounts_desc": "點擊即可一鍵登錄（密碼: password123）",
    "new_here_desc": "首次使用？前往註冊新帳號",
    "back_to_top": "← 返回首頁",

    // Sign Up Screen
    "signup_desc": "這是使用推廣前的第一階段註冊。您可以在登入後添加護照信息等。",
    "step_pre_reg": "1. 臨時註冊",
    "step_promo": "2. 申請推廣",
    "step_card": "選填. 會員卡號",
    "reg_form": "註冊表單",
    "required_fields_desc": "請填寫所有必填項",
    "real_name_help": "必須與護照上的英文完全一致",
    "dob_help": "必須與護照上的出生日期一致",
    "password_placeholder": "6個字元以上",
    "register_button": "註冊",
    "registering_button": "註冊中...",
    "already_have_account": "已有帳號？",
    "success_registration": "註冊成功（①臨時註冊）",
    "signup_success_auto_login_fail": "註冊已完成，但自動登入失敗。請嘗試從登入頁面登入。",
    "registration_error": "註冊過程中發生錯誤",

    "dashboard": "控制面板",
    "balance": "積分餘額",
    "pending_points": "待審核",
    "last_active": "最後活躍日",
    "active_session": "當前進行的會話",
    "no_active_session": "當前沒有進行的會話。",
    "registered_rooms": "已驗證店鋪",
    "no_registered_rooms": "沒有已驗證的店鋪。請先在個人主頁申請推廣。",
    "availability": "登記的活躍日程",
    "add_availability": "＋ 添加活躍日程",
    "no_availability": "沒有登記的活躍日程。",

    "room": "店鋪",
    "table": "牌桌",
    "seat": "座位",
    "rate": "級別",
    "elapsed_time": "已進行時間",
    "break": "離桌",
    "resume": "回桌",
    "transfer": "換桌",
    "end": "結束會話",
    "start_session": "開始記錄會話",

    "edit_profile": "編輯個人資料",
    "real_name": "真實姓名（英文）",
    "screen_name": "暱稱",
    "dob": "出生日期",
    "phone": "電話號碼",
    "passport": "護照照片",
    "flight_ticket": "機票照片",
    "save": "儲存",
    "cancel": "取消",
    "languages": "語言",
    "select_language": "切換語言",
  },
  ko: {
    "login_required": "플레이어로 로그인해 주세요.",
    "login": "로그인",
    "logout": "로그아웃",
    "home": "홈",
    "more": "기타",
    "profile": "프로필",
    "kyc_verification": "KYC 인증",
    "promo_verification": "프로모션 승인",
    "history": "이력",
    "exchange": "포인트 교환",
    "loading": "로딩 중...",

    "login_desc": "이메일과 비밀번호로 로그인하세요. 역할은 서버에서 자동으로 판별됩니다.",
    "email": "이메일 주소",
    "password": "비밀번호",
    "demo_accounts_desc": "탭하여 즉시 로그인 (비밀번호: password123)",
    "new_here_desc": "처음이신가요? 신규 회원가입으로",
    "back_to_top": "← 홈으로 돌아가기",

    // Sign Up Screen
    "signup_desc": "프로모션 이용 전 첫 단계 등록입니다. 로그인 후 여권 정보 등을 추가할 수 있습니다.",
    "step_pre_reg": "1. 가등록",
    "step_promo": "2. 프로모션 신청",
    "step_card": "선택. 카드 번호",
    "reg_form": "등록 양식",
    "required_fields_desc": "필수 항목을 모두 입력해 주세요",
    "real_name_help": "여권의 영문 이름과 정확히 일치해야 합니다",
    "dob_help": "여권에 기재된 생년월일과 일치해야 합니다",
    "password_placeholder": "6자 이상",
    "register_button": "회원가입",
    "registering_button": "등록 중...",
    "already_have_account": "이미 계정이 있으신가요?",
    "success_registration": "등록되었습니다 (①가등록)",
    "signup_success_auto_login_fail": "등록은 완료되었으나 자동 로그인에 실패했습니다. 로그인 페이지에서 다시 시도해 주세요.",
    "registration_error": "등록 처리 중 오류가 발생했습니다",

    "dashboard": "대시보드",
    "balance": "포인트 잔액",
    "pending_points": "승인 대기",
    "last_active": "최종 활성일",
    "active_session": "현재 활성화된 세션",
    "no_active_session": "현재 활성화된 세션이 없습니다.",
    "registered_rooms": "인증된 매장",
    "no_registered_rooms": "인증된 매장이 없습니다. 먼저 프로필에서 프로모션을 신청해 주세요.",
    "availability": "등록된 활성 가능일",
    "add_availability": "＋ 활성 가능일 추가",
    "no_availability": "등록된 활성 가능일이 없습니다.",

    "room": "매장",
    "table": "테이블",
    "seat": "자리",
    "rate": "레이트",
    "elapsed_time": "경과 시간",
    "break": "휴식",
    "resume": "복귀",
    "transfer": "테이블 이동",
    "end": "세션 종료",
    "start_session": "세션 시작",

    "edit_profile": "프로필 편집",
    "real_name": "본명 (영문)",
    "screen_name": "스크린 네임",
    "dob": "생년월일",
    "phone": "전화번호",
    "passport": "여권 사진",
    "flight_ticket": "항공권 사진",
    "save": "저장",
    "cancel": "취소",
    "languages": "언어",
    "select_language": "언어 설정",
  }
};

type I18nContextType = {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  t: (key: string) => string;
};

const I18nContext = createContext<I18nContextType | null>(null);

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>("ja");

  useEffect(() => {
    const saved = localStorage.getItem("locale") as Locale;
    if (["ja", "en", "zh", "hk", "ko"].includes(saved)) {
      setLocaleState(saved);
    }
  }, []);

  const setLocale = (newLocale: Locale) => {
    setLocaleState(newLocale);
    localStorage.setItem("locale", newLocale);
  };

  const t = (key: string): string => {
    const dict = translations[locale];
    return (dict as any)[key] || key;
  };

  return (
    <I18nContext.Provider value={{ locale, setLocale, t }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n() {
  const context = useContext(I18nContext);
  if (!context) {
    throw new Error("useI18n must be used within an I18nProvider");
  }
  return context;
}
