// Zen garden copy per locale. The English canvas strings stay inside the lazy garden chunk
// (GARDEN_TEXT_EN); the Japanese table is serialised into the page as a data attribute and
// handed to mountGarden(), so the chunk does not grow with each locale.
import type { GardenText } from '../scripts/zen-garden';
import type { Locale } from './config';

export interface GardenSectionText {
  eyebrow: string;
  /** Muted note after the eyebrow: the 流れ motif, glossed in English on `/`. */
  eyebrowNote: string;
  title: string;
  intro: string;
  caption: string;
  hint: string;
  /** Small link under the garden to the full-screen world (`/world/`). */
  worldLink: string;
  seasonGroup: string;
  canvasLabel: string;
  /** Season button labels; `null` keeps the English name next to the kanji. */
  seasons: Record<'spring' | 'summer' | 'autumn' | 'winter', string> | null;
  /** Full canvas text table, or `null` for the built-in English one. */
  canvas: GardenText | null;
}

const en: GardenSectionText = {
  eyebrow: 'Systems',
  eyebrowNote: '流れ · flow',
  title: 'A quiet garden of busy systems',
  intro:
    'The backend I build is meant to feel like this: calm on the surface while events keep moving underneath.',
  caption:
    'Each stone is a kind of system I build. Events flow from producers through Kafka to consumers, staying calm under load and recovering from failure. Break a stone to see consumer lag, retries, backpressure and the dead-letter queue at work. Watch the design choices too: Kafka keeps order within each partition, a consumer group splits the partitions, the GraphQL gateway joins answers from its subgraphs, and MongoDB writes are idempotent, so a retried event is saved once.',
  hint: 'Drag to rake the sand. Tap a stone to add load, hold it to break it.',
  worldLink: 'Explore the wider world: the Shinkansen line',
  seasonGroup: 'Season',
  canvasLabel:
    'A top-down Japanese rock garden that changes with the seasons: raked sand, moss islands with stones, streams carrying floating lanterns, a koi pond with a red bridge, a snow-viewing stone lantern, a stone water basin that stands for the dead-letter queue, and a seasonal tree. Each stone stands for a real system: Payments and a GraphQL gateway send lanterns, standing for events, down the streams into the Kafka pond, then on to Consumers and into the MongoDB pond. Kafka sends each event down one of three partition channels in order, two consumers share the partitions, the gateway asks three small subgraph stones and joins their answers, and a repeated event is saved only once.',
  seasons: null,
  canvas: null,
};

const ja: GardenSectionText = {
  eyebrow: 'システム',
  eyebrowNote: '・流れ',
  title: '静かな庭と、休みなく動くシステム',
  intro:
    '私がつくるバックエンドは、この庭のような存在でありたいと考えています。表から見れば穏やかで、その下ではイベントが絶え間なく流れ続けています。',
  caption:
    'それぞれの石が、私が手がけてきたシステムを表しています。イベントはプロデューサーから Kafka を経てコンシューマーへ流れ、MongoDB に届きます。負荷が急に高まっても滞らず、障害が起きても欠損なく復旧する。そんな設計を目指しています。石を止めると、コンシューマーのラグ、再送、バックプレッシャー、デッドレターキューの動きを確かめられます。設計上の判断も見えます。Kafka はパーティションごとに順序を保ち、コンシューマーグループがパーティションを分担し、GraphQL ゲートウェイはサブグラフの結果をまとめて返します。MongoDB への書き込みは冪等なので、再送されたイベントも一度だけ保存されます。',
  hint: '砂をなぞると砂紋が描けます。石をタップで負荷を追加、長押しで障害を再現できます。',
  worldLink: '庭の先の世界へ：新幹線の路線を見る',
  seasonGroup: '季節',
  canvasLabel:
    '季節とともに移ろう枯山水を上から見た図。砂紋、三尊石組を据えた苔の島、灯籠を運ぶ流れ、朱塗りの橋がかかる鯉の池、雪見灯籠、デッドレターキューを表すつくばい、季節の木があります。石はそれぞれ実際のシステムを表し、決済と GraphQL ゲートウェイがイベントを表す灯籠を流れに乗せて Kafka の池へ送り、そこからコンシューマーを経て MongoDB の池へ届けます。Kafka は3つのパーティションの流れでイベントを順番どおりに運び、2つのコンシューマーがパーティションを分担します。ゲートウェイは3つの小さなサブグラフの石に問い合わせて結果をまとめ、同じイベントが重ねて届いても保存は一度だけです。',
  seasons: { spring: '春', summer: '夏', autumn: '秋', winter: '冬' },
  canvas: {
    nodes: {
      pay: '決済',
      gql: 'GraphQL ゲートウェイ',
      kafka: 'イベント基盤（Kafka）',
      cons: 'コンシューマー',
      mongo: 'MongoDB',
    },
    short: {
      pay: '決済',
      gql: 'GraphQL',
      kafka: 'Kafka',
      cons: 'コンシューマー',
      mongo: 'MongoDB',
    },
    seasons: { spring: '春', summer: '夏', autumn: '秋', winter: '冬' },
    fail: {
      pay: ['決済を一時停止。GraphQL はイベントの送信を続けています。', '決済が復旧しました。'],
      gql: [
        'GraphQL ゲートウェイを一時停止。決済はイベントの送信を続けています。',
        'GraphQL ゲートウェイが復旧しました。',
      ],
      kafka: [
        'Kafka ブローカーが停止。決済と GraphQL はイベントを手元に保持し、間隔を空けて再送しています…',
        'Kafka が復旧。プロデューサーが保留分を送り出し、欠損はありません。',
      ],
      cons: [
        'コンシューマーが停止。Kafka がイベントをバッファしています…',
        'コンシューマーが復旧。バッファを消化し、欠損はありません。',
      ],
      mongo: [
        'MongoDB が利用不可。コンシューマーは書き込みを保持し、間隔を空けて再試行しています…',
        'MongoDB が復旧。書き込みが追いつきました。',
      ],
    },
    shake: {
      winter: '裸の枝から雪が滑り落ちます。',
      autumn: '紅葉がはらはらと舞い散ります。',
      spring: '桜の花びらがひらひらと舞い落ちます。',
      summer: '夏の風に葉がそよぎます。',
    },
    recovering: '{name}は復旧中です。少しお待ちください。',
    burst: '{name}からイベントを5件追加。Kafka が急な集中を受け止めます。',
    spike: '{name}へのトラフィックが急増。バッファが吸収する様子をご覧ください。',
    feed: '鯉がえさを求めて集まってきました。',
    lanternOn: '灯籠に火をともしました。',
    lanternOff: '灯籠の火を消しました。庭は眠りにつきます。',
    seasonSet: '庭は{name}の装いになりました。',
    steady: 'すべてのシステムが安定稼働中です。',
    today: '今日の季節',
    stoneLabel: '{name}：負荷を追加',
    stoneTitle: '{name}。Enter で負荷を追加、F で障害を再現します。',
    pond: '鯉の池：鯉にえさをあげる',
    tree: '木：枝を揺らす',
    lantern: '雪見灯籠：火をともす／消す',
    down: '停止中',
    unavailable: '利用不可',
    buffer: 'バッファ {n}件',
    saved: '保存 {n}件',
    dlq: 'デッドレターキュー',
    dlqShort: 'DLQ',
    dlqBtn: '{name}：退避したイベントを再処理',
    expand: '庭を全画面で開きます',
    collapse: '全画面を閉じます',
    fullTitle: '枯山水の庭（全画面）',
    fullOn: '全画面で表示しています。Esc キーか閉じるボタンで戻ります。',
    fullOff: 'ページに戻りました。',
    retry: '再送 {n}回目',
    throttled: '送信抑制中',
    retrying: '再試行中',
    lag: 'ラグ {n}件',
    parked: '退避 {n}件',
    replaying: '再処理中',
    lagOn:
      'コンシューマーのラグが増えています。追いつくまで、Kafka がすべてのイベントを保持します。',
    lagOff: 'コンシューマーが追いつき、ラグは通常に戻りました。',
    bpOn: 'Kafka のバッファが上限に近づいています。バックプレッシャーにより、決済と GraphQL が送信ペースを落とします。',
    bpOff: 'バッファに余裕が戻りました。決済と GraphQL は通常のペースで送信しています。',
    dlqOn:
      'MongoDB の障害が続いています。再試行を重ねたイベントは、デッドレターキューに退避されます。',
    redrive: 'MongoDB が復旧しました。デッドレターキューから{n}件のイベントを再処理しています。',
    dlqEmpty: 'デッドレターキューは空です。',
    dlqWait:
      'MongoDB の障害が続いているため、退避したイベントはデッドレターキューで待機しています。',
    dlqOnCons:
      'コンシューマーの障害が続いています。再試行を重ねても受け取れないイベントは、デッドレターキューに退避されます。',
    redriveCons:
      'コンシューマーが復旧しました。デッドレターキューから{n}件のイベントを再処理しています。',
    dlqWaitCons:
      'コンシューマーの障害が続いているため、退避したイベントはデッドレターキューで待機しています。',
    notes: {
      pay: 'プロデューサー。イベントのキーで Kafka のパーティションが決まります。',
      gql: 'フェデレーション：3つのサブグラフに問い合わせ、結果をまとめて返します。この庭では{n}件を結合しました。',
      kafka: 'パーティションは3つ。各パーティションの中で順序を保ち、並行して流れます。',
      cons: 'コンシューマーグループ：A がパーティション 0 と 1、B がパーティション 2 を担当します。',
      mongo: '冪等な書き込みです。この庭では{n}件を保存し、重複した{d}件は無視しました。',
    },
    idem: '再送されたイベントが MongoDB にもう一度届きました。書き込みは冪等なので、保存は一度だけです。',
  },
};

export const gardenText: Record<Locale, GardenSectionText> = { en, ja };
