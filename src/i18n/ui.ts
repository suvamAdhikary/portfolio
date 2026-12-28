// Interface copy for every locale. English strings are the original site copy, unchanged.
// Japanese copy is written for Japanese engineering recruiters and hiring managers
// (です/ます for prose, short noun phrases for labels). Facts and figures must match
// data/profile.json and the case studies; never add claims here that the English site lacks.
import type { Locale } from './config';

const en = {
  meta: {
    // Home title/description come from data/profile.json for English.
    homeTitle: null as string | null,
    homeDescription: null as string | null,
    /** Alt text of the social preview cards (public/og/*.png). */
    ogAltHome: (name: string, title: string, location: string) =>
      `${name}, ${title} in ${location}. Portfolio preview card.`,
    ogAltCaseStudy: (title: string, name: string) => `Case study by ${name}: ${title}`,
  },
  nav: {
    about: 'About',
    experience: 'Experience',
    caseStudies: 'Case Studies',
    projects: 'Projects',
    builds: 'Builds',
    skills: 'Skills',
    education: 'Education',
    contact: 'Contact',
    primary: 'Primary',
    homeSr: 'Suvam Adhikary, home',
    search: 'Search sections (Ctrl+K)',
    openMenu: 'Open menu',
    closeMenu: 'Close menu',
    language: 'Language',
    switchTitle: { en: 'English', ja: '日本語で表示' } as Record<Locale, string>,
  },
  theme: { label: 'Dark mode', title: 'Toggle dark mode' },
  palette: {
    dialog: 'Quick navigation',
    placeholder: 'Jump to a section…',
    input: 'Search navigation',
    close: 'Esc, close search',
    heading: 'Quick Navigation',
    empty: 'No results found',
  },
  hero: {
    badge: 'Available for opportunities',
    title: null as string | null,
    tagline: null as string | null,
    city: null as string | null,
    years: '5+ years experience',
    resume: 'Download Resume',
    /** Locale's own résumé PDF; null falls back to the English one (data/profile.json). */
    resumeHref: null as string | null,
    /** File name offered when saving the locale's own résumé. */
    resumeFile: null as string | null,
    scrollAria: 'Scroll to explore highlights',
    scroll: 'Scroll to explore',
  },
  bento: {
    impact: 'Impact',
    eventsPerDay: 'Events processed per day',
    atUpgrad: 'at upGrad Education',
    kafkaNote: 'Kafka-based event-driven architecture across 21+ microservices',
    optimization: 'Optimization',
    roundTrips: '% reduction in DB round-trips',
    performance: 'Performance',
    throughput: 'x throughput improvement',
    techStack: 'Tech Stack',
    reliability: 'Reliability',
    incidents: '% fewer incidents',
    experience: 'Experience',
    years: 'years in backend',
    currentRole: 'Current Role',
    currentPlace: 'Neutrinos • Bengaluru',
    currentWork: 'Building enterprise insurance platform',
  },
  about: {
    eyebrow: 'About',
    titleBefore: 'Building',
    titleHighlight: 'production systems',
    titleAfter: 'that scale',
    paragraphs: [
      "I'm a Backend Engineer with 5+ years of experience building and hardening production APIs, microservices, and event-driven systems. Currently at Neutrinos in Bengaluru, I work on Node.js/TypeScript APIs for a regulated insurance platform, focusing on application security and field-level encryption, performance, and Kubernetes/Helm deployments.",
      'My expertise spans managing Kafka producers and consumers processing 100K+ events/day across 21+ microservices, optimizing MongoDB aggregations to improve throughput by 5x, and implementing GraphQL Federation gateways that reduced production incidents by 60%.',
      "I've delivered backend infrastructure for platforms serving 15K+ active learners and built offline-first sync systems with conflict resolution for classrooms with unreliable connectivity.",
      "I transitioned into software engineering from a mechanical engineering background, completing a Full-Stack Web Development certification from Masai School in 2021. Starting with my first backend role at Lead School, I've grown from building REST APIs to owning microservices architectures and leading technical design.",
    ],
  },
  experience: {
    eyebrow: 'Experience',
    title: 'Career Journey',
    current: 'Current',
    present: 'Present',
  },
  caseStudies: {
    eyebrow: 'Case Studies',
    title: 'Technical Deep Dives',
    intro:
      'Real-world problems, architecture decisions, and measurable results from production systems.',
  },
  projects: {
    eyebrow: 'Projects',
    title: 'Open Source & Side Projects',
    intro: 'Selected work from my GitHub showcasing full-stack development and system design.',
    live: 'Live',
    visucodeTests: '29 test files • TypeScript/Nx/Next.js',
    error: 'Unable to load projects. Check GitHub API access.',
    earlierTitle: 'Earlier Work',
    earlierIntro: 'Bootcamp and team projects from 2021-23 learning journey at Masai School',
  },
  builds: {
    eyebrow: 'Builds',
    title: "Games & Apps I've Shipped",
    intro: 'Live, playable builds beyond backend work. Open any of them in your browser.',
    newTab: ' (opens live site in a new tab)',
    play: 'Play live',
    stack: (title: string) => `${title} stack`,
  },
  skills: { eyebrow: 'Skills', title: 'Technologies & Tools' },
  education: { eyebrow: 'Education', title: 'Academic Background' },
  contact: {
    eyebrow: 'Contact',
    title: "Let's Work Together",
    intro:
      "I'm always interested in hearing about new opportunities, interesting projects, or just having a chat about technology.",
    email: 'Send me an email',
    linkedin: 'Connect on LinkedIn',
  },
  footer: {
    tagline: (title: string, location: string) => `${title} based in ${location}`,
    quickLinks: 'Quick Links',
    connect: 'Connect',
    email: 'Email',
    built: 'Built with Astro and Tailwind CSS.',
    backToTop: 'Back to top',
  },
  caseStudy: {
    breadcrumb: 'Breadcrumb',
    all: 'All case studies',
    badge: 'Case Study',
    minRead: (n: number) => `${n} min read`,
    tags: 'Stack and topics',
    toc: 'On this page',
    more: 'More case studies',
    prev: '← Previous',
    next: 'Next →',
    backTo: 'Back to',
  },
};

export type UI = typeof en;

const ja: UI = {
  meta: {
    homeTitle: 'Suvam Adhikary | バックエンドエンジニア（Node.js・TypeScript・Kafka）',
    homeDescription:
      'Node.js・TypeScript・Kafka・MongoDB を中心に、本番運用の API、マイクロサービス、イベント駆動システムの開発に5年以上携わるバックエンドエンジニア Suvam Adhikary のポートフォリオです。職務経歴と技術ケーススタディを掲載しています。',
    ogAltHome: (name: string, title: string, location: string) =>
      `${name}（${title}・${location}）のポートフォリオ紹介画像`,
    ogAltCaseStudy: (title: string, name: string) => `${name} のケーススタディ「${title}」`,
  },
  nav: {
    about: 'プロフィール',
    experience: '職務経歴',
    caseStudies: 'ケーススタディ',
    projects: 'プロジェクト',
    builds: '個人開発',
    skills: 'スキル',
    education: '学歴',
    contact: 'お問い合わせ',
    primary: 'メインメニュー',
    homeSr: 'Suvam Adhikary（ホーム）',
    search: 'セクションを検索（Ctrl+K）',
    openMenu: 'メニューを開く',
    closeMenu: 'メニューを閉じる',
    language: '言語',
    switchTitle: { en: 'View in English', ja: '日本語' },
  },
  theme: { label: 'ダークモード', title: 'ダークモードの切り替え' },
  palette: {
    dialog: 'クイックナビゲーション',
    placeholder: 'セクションへ移動…',
    input: 'ナビゲーションを検索',
    close: 'Esc：検索を閉じる',
    heading: 'クイックナビゲーション',
    empty: '該当する項目がありません',
  },
  hero: {
    badge: '新しいポジションを検討中',
    title: 'バックエンドエンジニア',
    tagline:
      'Node.js・TypeScript・Kafka・MongoDB で、本番運用の API、マイクロサービス、イベント駆動システムを構築しています。',
    city: 'インド・ベンガルール',
    years: '実務経験 5年以上',
    resume: '職務経歴書（PDF）',
    resumeHref: '/resume-ja.pdf',
    resumeFile: 'Suvam_Adhikary_Resume_JA.pdf',
    scrollAria: 'スクロールして詳しく見る（実績ハイライト）',
    scroll: 'スクロールして詳しく見る',
  },
  bento: {
    impact: '実績',
    eventsPerDay: '1日あたりのイベント処理数',
    atUpgrad: 'upGrad Education にて',
    kafkaNote: '21以上のマイクロサービスにまたがる Kafka ベースのイベント駆動アーキテクチャ',
    optimization: '最適化',
    roundTrips: '% DB ラウンドトリップを削減',
    performance: 'パフォーマンス',
    throughput: '倍 クエリスループットを向上',
    techStack: '技術スタック',
    reliability: '信頼性',
    incidents: '% 本番障害を削減',
    experience: '経験',
    years: '年のバックエンド開発経験',
    currentRole: '現職',
    currentPlace: 'Neutrinos • ベンガルール',
    currentWork: 'エンタープライズ向け保険プラットフォームを開発',
  },
  about: {
    eyebrow: 'About',
    titleBefore: '',
    titleHighlight: '本番で動き続ける',
    titleAfter: 'システムを、確かな設計で。',
    paragraphs: [
      'Node.js・TypeScript を中心に、本番運用の API、マイクロサービス、イベント駆動システムの開発と堅牢化に5年以上携わってきたバックエンドエンジニアです。現在はベンガルールの Neutrinos で、規制要件のある保険プラットフォームの Node.js / TypeScript API を担当し、アプリケーションセキュリティやフィールドレベル暗号化、パフォーマンス改善、Kubernetes / Helm によるデプロイに注力しています。',
      'upGrad Education では、21以上のマイクロサービスにまたがって1日10万件以上のイベントを処理する Kafka のプロデューサー／コンシューマーを運用しました。あわせて MongoDB のアグリゲーションを最適化してスループットを5倍に高め、GraphQL Federation ゲートウェイの導入で本番障害を60%削減しています。',
      'アクティブ学習者1万5千人以上が利用するプラットフォームのバックエンド基盤を手がけたほか、通信環境が不安定な教室でも使えるよう、競合解決を備えたオフラインファーストの同期システムも構築しました。',
      '大学では機械工学を専攻し、その後ソフトウェアエンジニアへ転身しました。2021年に Masai School のフルスタック Web 開発コースを修了し、Lead School で初めてバックエンドを担当して以来、REST API の開発からマイクロサービスアーキテクチャのオーナーシップ、技術設計のリードへと役割を広げてきました。',
    ],
  },
  experience: {
    eyebrow: 'Experience',
    title: '職務経歴',
    current: '在籍中',
    present: '現在',
  },
  caseStudies: {
    eyebrow: 'Case Studies',
    title: '技術ケーススタディ',
    intro:
      '本番システムで直面した課題、アーキテクチャ上の判断、そして数値で示せる成果をまとめました。信頼性と障害への強さを重視した事例から順に掲載しています。',
  },
  projects: {
    eyebrow: 'Projects',
    title: 'オープンソース・個人プロジェクト',
    intro:
      'GitHub で公開しているリポジトリから、フルスタック開発とシステム設計の取り組みを抜粋しました。',
    live: '公開中',
    visucodeTests: 'テストファイル 29件 • TypeScript/Nx/Next.js',
    error: 'プロジェクトを読み込めませんでした。GitHub API へのアクセスを確認してください。',
    earlierTitle: '初期の制作物',
    earlierIntro:
      'Masai School で学んでいた 2021〜2023年に取り組んだ、ブートキャンプおよびチーム開発のプロジェクトです。',
  },
  builds: {
    eyebrow: 'Builds',
    title: '公開中のゲームとアプリ',
    intro:
      'バックエンド以外にも、実際に遊べるゲームやアプリを公開しています。いずれもブラウザですぐに開けます。',
    newTab: '（新しいタブで公開サイトを開きます）',
    play: 'プレイする',
    stack: (title: string) => `${title} の技術スタック`,
  },
  skills: { eyebrow: 'Skills', title: '技術スタック・ツール' },
  education: { eyebrow: 'Education', title: '学歴・修了課程' },
  contact: {
    eyebrow: 'Contact',
    title: 'お気軽にご連絡ください',
    intro:
      '新しいポジションや興味深いプロジェクトのご相談はもちろん、技術についての情報交換も歓迎しています。',
    email: 'メールで連絡する',
    linkedin: 'LinkedIn でつながる',
  },
  footer: {
    tagline: (_title: string, location: string) => `${location}を拠点とするバックエンドエンジニア`,
    quickLinks: 'クイックリンク',
    connect: '連絡先・SNS',
    email: 'メール',
    built: 'Astro と Tailwind CSS で構築しています。',
    backToTop: 'ページの先頭へ戻る',
  },
  caseStudy: {
    breadcrumb: 'パンくずリスト',
    all: 'ケーススタディ一覧へ',
    badge: 'ケーススタディ',
    minRead: (n: number) => `約${n}分で読めます`,
    tags: '技術スタック・トピック',
    toc: '目次',
    more: 'その他のケーススタディ',
    prev: '← 前の記事',
    next: '次の記事 →',
    backTo: '戻る',
  },
};

export const ui: Record<Locale, UI> = { en, ja };
export const t = (locale: Locale): UI => ui[locale];
