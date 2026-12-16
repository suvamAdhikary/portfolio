// Text for the portfolio world (`/world/`, `/ja/world/`): the Shinkansen line = Kafka simulation.
// Everything a visitor needs is in the server-rendered HTML; the canvas only adds motion.
// Phase 2 basis badges were confirmed on 2026-12-06. "When I'd pick" notes remain drafts (docs/world-plan.md).
import type { Locale } from './config';

export type Basis = 'experience' | 'partly' | 'general';
export type Partitions = '1' | '3';
export type Policy = 'retry' | 'dlq';
export type Delivery = 'alo' | 'eos';
export type Horizon = 'now' | 'later';

/** Strings drawn on the canvas or announced in the live region. `{n}` / `{line}` are filled in. */
export interface WorldCanvasText {
  producers: string;
  line: string;
  station: string;
  postOffice: string;
  store: string;
  paused: string;
  idle: string;
  rebalancing: string;
  down: string;
  retry: string;
  more: string;
  play: string;
  pause: string;
  stop: string;
  restart: string;
  expand: string;
  collapse: string;
  fullTitle: string;
  fullOn: string;
  fullOff: string;
  sayRebalance: string;
  sayBack: string;
  sayDlq: string;
  sayReplay: string;
  sayReplayNone: string;
  sayBackpressure: string;
  sayDuplicate: string;
  sayRush: string;
  sayPoison: string;
  sayChoice: string;
  sayHorizonNow: string;
  sayHorizonLater: string;
  sayPaused: string;
  sayPlaying: string;
}

interface Option<V extends string> {
  value: V;
  label: string;
  now: string;
  later: string;
}

interface Moment<V extends string> {
  id: string;
  setting: 'partitions' | 'policy' | 'delivery';
  title: string;
  scenario: string;
  basis: Basis;
  options: [Option<V>, Option<V>];
  pick: string;
  defaultValue: V;
}

interface SystemNote {
  id: string;
  title: string;
  body: string;
  note?: string;
  basis: Basis;
}

export interface WorldCopy {
  title: string;
  description: string;
  eyebrow: string;
  heading: string;
  intro: string;
  back: string;
  stageTitle: string;
  stageHint: string;
  noscript: string;
  canvasLabel: string;
  controls: { rush: string; poison: string; replay: string; step: string; group: string };
  counters: {
    produced: string;
    processed: string;
    lag: string;
    retries: string;
    dlq: string;
    replayed: string;
    dupes: string;
    order: string;
    note: string;
  };
  badges: Record<Basis, string>;
  badgeNote: string;
  systemsTitle: string;
  systems: SystemNote[];
  decisionsTitle: string;
  decisionsIntro: string;
  horizonLegend: string;
  horizon: Record<Horizon, string>;
  laterNote: string;
  nowLabel: string;
  laterLabel: string;
  pickLabel: string;
  running: string;
  skip: string;
  skipAll: string;
  moments: [Moment<Partitions>, Moment<Policy>, Moment<Delivery>];
  nextTitle: string;
  next: string;
  planLink: string;
  canvas: WorldCanvasText;
}

const en: WorldCopy = {
  title: 'Shinkansen = Kafka: an interactive event-streaming simulation | Suvam Adhikary',
  description:
    'A simulation of how the Kafka pipelines I build behave, told as a Japanese rail line: partitions as lines, a consumer group as stations, lag, retries, backpressure and a dead-letter post office with replay, plus three trade-off decisions.',
  eyebrow: 'Portfolio world · the rail line',
  heading: 'The Shinkansen line: how a Kafka pipeline behaves',
  intro:
    'A simulation of the event-driven systems I build, told as a Japanese rail line. Trains are events, lines are partitions and stations are a consumer group. It shows how the architecture works: every number on this page is a simulation count, not a production figure.',
  back: 'Back to the garden',
  stageTitle: 'Run the line',
  stageHint:
    'Add a rush hour, send a message that always fails, or stop a station, then watch lag, retries and the post office.',
  noscript: 'The moving line needs JavaScript. Everything it shows is explained in the text below.',
  canvasLabel:
    'An illustrated Shinkansen line seen from above. Three tracks (partitions) run from the departure platform (producers) to two stations (a consumer group). Trains are events, coloured by line. A post office holds the dead-letter queue, and a store at the end saves each event once.',
  controls: {
    rush: 'Add a rush hour',
    poison: 'Send a broken message',
    replay: 'Replay the post office',
    step: 'Step forward',
    group: 'Simulation controls',
  },
  counters: {
    produced: 'Departed',
    processed: 'Handled',
    lag: 'Lag',
    retries: 'Retries',
    dlq: 'Post office (DLQ)',
    replayed: 'Replayed',
    dupes: 'Duplicates ignored',
    order: 'Out of order within a key',
    note: 'Simulation counts since this page opened.',
  },
  badges: {
    experience: 'From my work',
    partly: 'Partly mine',
    general: 'General architecture',
  },
  badgeNote:
    'The "When I\'d pick" notes are drafts, still being confirmed. "General architecture" means a well-known design pattern, not my production experience.',
  systemsTitle: 'How the line works',
  systems: [
    {
      id: 'partitions',
      title: 'Lines are partitions',
      body: 'Every event carries a key, such as an account. The key decides the line: the same key always rides the same line, so its events arrive in order. Different lines run in parallel, and that is where throughput comes from. Kafka only promises order inside one partition.',
      basis: 'partly',
    },
    {
      id: 'consumers',
      title: 'Stations are a consumer group',
      body: 'Two station crews share the lines: station A serves lines 0 and 1, station B serves line 2. Each line has exactly one crew at a time. If a crew stops, the group rebalances after a short pause and the other crew takes over its lines. With only one line, the second crew has nothing to do.',
      basis: 'partly',
    },
    {
      id: 'lag',
      title: 'Delays are lag',
      body: 'Lag is the number of trains that have reached a line but have not been handled yet. A rush hour makes it grow, and it drains once the crews catch up.',
      basis: 'experience',
    },
    {
      id: 'retries',
      title: 'Retries with backoff',
      body: 'When a stop fails, the train waits and tries again after 0.5 s, then 1 s, then 2 s (simulation timings). While it waits, the trains behind it on the same line wait too, because order is kept.',
      basis: 'experience',
    },
    {
      id: 'backpressure',
      title: 'Backpressure at the platform',
      body: 'A platform holds only a few trains. When it is full, the station pauses fetching from that line, and new trains wait on the track (that is lag) instead of overwhelming the crew. Fetching resumes when there is room again.',
      basis: 'partly',
    },
    {
      id: 'dlq',
      title: 'The post office is the dead-letter queue',
      body: 'A message that still fails after its retries is set aside at the post office (郵便局), so the line keeps moving. Once the cause is fixed, replay sends it back onto its own line, and idempotent writes make a second delivery harmless.',
      note: 'Replayed messages join the end of their line, so they arrive after newer ones for the same key; the consumer has to accept that, for example with version checks.',
      basis: 'experience',
    },
  ],
  decisionsTitle: 'Decision moments: there is no right answer',
  decisionsIntro:
    'Three short choices with real trade-offs. Picking an option changes the simulation above. Switch between now and a year later, or skip any of them. There is no score.',
  horizonLegend: 'Time horizon',
  horizon: { now: 'Now', later: 'A year later' },
  laterNote: 'Simulated growth: 3× the traffic and 4× the keys.',
  nowLabel: 'Now',
  laterLabel: 'A year later',
  pickLabel: "When I'd pick (draft)",
  running: 'Running in the simulation',
  skip: 'Skip to the next',
  skipAll: 'Skip the decision moments',
  moments: [
    {
      id: 'partitions',
      setting: 'partitions',
      title: 'One line or three?',
      scenario: 'Orders for many accounts arrive on one topic. How many partitions should it have?',
      basis: 'partly',
      defaultValue: '3',
      options: [
        {
          value: '1',
          label: '1 partition',
          now: 'Strict global order, and the simplest setup.',
          later:
            'Only one consumer can read it, so throughput hits a ceiling as traffic grows and lag keeps rising.',
        },
        {
          value: '3',
          label: '3 partitions',
          now: 'Parallel processing, with order kept per key.',
          later:
            'Handles the growth, but the key-to-partition mapping is hard to change later, so plan for growth up front.',
        },
      ],
      pick: 'Several partitions keyed by account or entity, unless the whole stream truly needs one global order.',
    },
    {
      id: 'retries',
      setting: 'policy',
      title: 'Retry, or straight to the post office?',
      scenario:
        'A downstream call fails now and then, and once in a while a message is simply broken.',
      basis: 'experience',
      defaultValue: 'retry',
      options: [
        {
          value: 'retry',
          label: 'Retry with backoff, then the DLQ',
          now: 'Short blips heal themselves, and few messages are set aside.',
          later:
            'A broken message holds up its line while it retries, so lag builds behind it, more often as traffic grows.',
        },
        {
          value: 'dlq',
          label: 'Straight to the DLQ',
          now: 'The line never waits; failures are set aside at once.',
          later:
            'Messages that would have worked on a retry pile up at the post office, and someone has to own and replay them.',
        },
      ],
      pick: 'A few bounded retries with backoff for errors that pass, then the DLQ for messages that keep failing, with an owner, an alert and a replay tool.',
    },
    {
      id: 'delivery',
      setting: 'delivery',
      title: 'At-least-once with idempotency, or exactly-once?',
      scenario:
        'A station can crash after saving a payment but before committing its offset, so the same event can arrive twice.',
      basis: 'experience',
      defaultValue: 'alo',
      options: [
        {
          value: 'alo',
          label: 'At-least-once + idempotent writes',
          now: 'Simple and fast; a second delivery is recognised by its key and ignored.',
          later:
            'Works with any database or API, but the record of keys already seen needs a retention plan.',
        },
        {
          value: 'eos',
          label: 'Exactly-once (Kafka transactions)',
          now: 'No duplicates inside Kafka, at the cost of extra setup and slower processing.',
          later:
            'The slower stations fall behind as traffic grows, and the guarantee stops at the Kafka boundary: emails, payments and other outside calls still need idempotency.',
        },
      ],
      pick: 'At-least-once with idempotent writes by default; exactly-once for Kafka-to-Kafka stream processing, where the extra cost pays off.',
    },
  ],
  nextTitle: 'Next stops',
  next: 'Planned next: the Shibuya crossing (GraphQL Federation), the konbini (payments and idempotency), and districts for other engineering roles. Areas I have not shipped will be marked as general architecture.',
  planLink: 'Read the plan',
  canvas: {
    producers: 'Departures',
    line: 'Line {n}',
    station: 'Station {n}',
    postOffice: 'Post office · DLQ',
    store: 'Store',
    paused: 'fetch paused',
    idle: 'idle',
    rebalancing: 'rebalancing',
    down: 'stopped',
    retry: 'retry {n}/3',
    more: '+{n}',
    play: 'Play',
    pause: 'Pause',
    stop: 'Stop station B',
    restart: 'Restart station B',
    expand: 'Open the line full screen',
    collapse: 'Close full screen',
    fullTitle: 'The Shinkansen line, full screen',
    fullOn: 'Full screen. Press Escape to close.',
    fullOff: 'Full screen closed.',
    sayRebalance:
      'Station B stopped. The group is rebalancing, and station A takes over its lines.',
    sayBack: 'Station B is back. The group rebalances and the lines are shared again.',
    sayDlq: 'A message failed after its retries and went to the post office ({n} waiting).',
    sayReplay: 'Replayed {n} messages from the post office onto their own lines.',
    sayReplayNone: 'The post office is empty; there is nothing to replay.',
    sayBackpressure:
      'Platform full on line {line}: the station paused fetching until there is room.',
    sayDuplicate: 'A duplicate delivery arrived, and the idempotent write ignored it.',
    sayRush: 'Rush hour: more trains for a few seconds.',
    sayPoison: 'A broken message is on line {line}.',
    sayChoice: '{n}: now running in the simulation.',
    sayHorizonNow: 'Back to today’s traffic.',
    sayHorizonLater: 'A year later: 3× the traffic and 4× the keys.',
    sayPaused: 'Paused.',
    sayPlaying: 'Playing.',
  },
};

const ja: WorldCopy = {
  title: '新幹線で見る Kafka：イベント基盤のインタラクティブなシミュレーション | Suvam Adhikary',
  description:
    '私が作っている Kafka パイプラインのふるまいを、日本の鉄道にたとえたシミュレーションです。路線はパーティション、駅はコンシューマーグループ。ラグ、リトライ、バックプレッシャー、郵便局（DLQ）と再送、そして3つのトレードオフの選択を体験できます。',
  eyebrow: 'ポートフォリオの世界 · 鉄道',
  heading: '新幹線で見る、Kafka パイプラインのふるまい',
  intro:
    '私が作っているイベント駆動のシステムを、日本の鉄道にたとえたシミュレーションです。列車はイベント、路線はパーティション、駅はコンシューマーグループです。アーキテクチャのしくみを示すもので、このページの数字はすべてシミュレーション上のカウントです。本番環境の数値ではありません。',
  back: '庭に戻る',
  stageTitle: '路線を動かす',
  stageHint:
    'ラッシュを追加したり、必ず失敗するメッセージを送ったり、駅を止めたりして、ラグ・リトライ・郵便局の様子を見てください。',
  noscript:
    '動く路線の表示には JavaScript が必要です。表示される内容は、すべて下の本文で説明しています。',
  canvasLabel:
    '新幹線の路線を上から見たイラストです。3本の線路（パーティション）が発車ホーム（プロデューサー）から2つの駅（コンシューマーグループ）へ延びています。列車はイベントで、路線ごとに色分けされています。郵便局がデッドレターキューを預かり、終点の保存先は各イベントを一度だけ保存します。',
  controls: {
    rush: 'ラッシュを追加',
    poison: '壊れたメッセージを送る',
    replay: '郵便局から再送する',
    step: '1ステップ進める',
    group: 'シミュレーションの操作',
  },
  counters: {
    produced: '発車',
    processed: '処理済み',
    lag: 'ラグ',
    retries: 'リトライ',
    dlq: '郵便局（DLQ）',
    replayed: '再送',
    dupes: '無視した重複',
    order: 'キー内の順序違反',
    note: 'このページを開いてからのシミュレーション上のカウントです。',
  },
  badges: {
    experience: '実務経験',
    partly: '一部が実務経験',
    general: '一般的なアーキテクチャ',
  },
  badgeNote:
    '「私ならこう選ぶ」のメモは、確認中の下書きです。「一般的なアーキテクチャ」は広く知られた設計パターンを示すもので、私の本番経験ではありません。',
  systemsTitle: '路線のしくみ',
  systems: [
    {
      id: 'partitions',
      title: '路線はパーティションです',
      body: 'どのイベントにも、口座などのキーがあります。キーで路線が決まり、同じキーはいつも同じ路線を走るので、そのイベントは順番どおりに届きます。路線どうしは並行して走り、これがスループットの源になります。Kafka が順序を保証するのは、1つのパーティションの中だけです。',
      basis: 'partly',
    },
    {
      id: 'consumers',
      title: '駅はコンシューマーグループです',
      body: '2つの駅の係が路線を分担します。駅 A が0番線と1番線、駅 B が2番線を受け持ち、1本の路線を担当する係は常に1つだけです。係が止まると、短い停止のあとでグループがリバランスし、残った係がその路線を引き継ぎます。路線が1本だけなら、2つ目の係には仕事がありません。',
      basis: 'partly',
    },
    {
      id: 'lag',
      title: '遅れはラグです',
      body: 'ラグは、路線に着いたものの、まだ処理されていない列車の数です。ラッシュアワーには増え、係が追いつくと減っていきます。',
      basis: 'experience',
    },
    {
      id: 'retries',
      title: 'バックオフ付きのリトライ',
      body: '処理に失敗した列車は、0.5秒、1秒、2秒と間隔を空けて再試行します（シミュレーション上の時間です）。順序を守るため、待っている間は同じ路線の後ろの列車も待ちます。',
      basis: 'experience',
    },
    {
      id: 'backpressure',
      title: 'ホームでのバックプレッシャー',
      body: 'ホームに停められる列車は数本だけです。満杯になると、駅はその路線からの取り込みを一時停止し、新しい列車は線路上で待ちます（これがラグです）。空きができると取り込みを再開します。',
      basis: 'partly',
    },
    {
      id: 'dlq',
      title: '郵便局はデッドレターキューです',
      body: 'リトライしても失敗するメッセージは郵便局に預け、路線を止めずに流し続けます。原因を直したら、再送で元の路線に戻します。書き込みが冪等なので、二重に届いても問題ありません。',
      note: '再送したメッセージは路線の最後尾に並ぶため、同じキーの新しいメッセージより後に届きます。コンシューマー側で、バージョン確認などの対応が必要です。',
      basis: 'experience',
    },
  ],
  decisionsTitle: '決断の瞬間：正解はありません',
  decisionsIntro:
    '実際のトレードオフがある、3つの短い選択です。選ぶと上のシミュレーションが変わります。「今」と「1年後」を切り替えたり、飛ばしたりできます。点数はありません。',
  horizonLegend: '時間軸',
  horizon: { now: '今', later: '1年後' },
  laterNote: 'シミュレーション上の成長：トラフィック3倍、キー4倍。',
  nowLabel: '今',
  laterLabel: '1年後',
  pickLabel: '私ならこう選ぶ（下書き）',
  running: 'シミュレーションで実行中',
  skip: '次へ飛ばす',
  skipAll: '決断の瞬間を飛ばす',
  moments: [
    {
      id: 'partitions',
      setting: 'partitions',
      title: '路線は1本か、3本か',
      scenario: '多くの口座の注文が、1つのトピックに届きます。パーティションはいくつにしますか。',
      basis: 'partly',
      defaultValue: '3',
      options: [
        {
          value: '1',
          label: '1パーティション',
          now: '全体の順序が厳密に保たれ、構成もいちばんシンプルです。',
          later:
            '読めるコンシューマーは1つだけなので、トラフィックが増えると処理量が頭打ちになり、ラグが増え続けます。',
        },
        {
          value: '3',
          label: '3パーティション',
          now: '並行して処理でき、順序はキーごとに保たれます。',
          later:
            '成長に対応できますが、キーとパーティションの対応は後から変えにくいため、最初から成長を見込んで決める必要があります。',
        },
      ],
      pick: '全体でひとつの順序が本当に必要な場合を除き、口座などのエンティティをキーにして複数のパーティションにします。',
    },
    {
      id: 'retries',
      setting: 'policy',
      title: 'リトライするか、すぐ郵便局へ送るか',
      scenario: '下流の呼び出しがときどき失敗し、まれにメッセージそのものが壊れています。',
      basis: 'experience',
      defaultValue: 'retry',
      options: [
        {
          value: 'retry',
          label: 'バックオフ付きでリトライし、その後 DLQ へ',
          now: '一時的な失敗は自然に回復し、郵便局に預けるメッセージはわずかです。',
          later:
            '壊れたメッセージがリトライしている間は路線が止まり、その後ろでラグが増えます。トラフィックが増えるほど起こりやすくなります。',
        },
        {
          value: 'dlq',
          label: 'すぐに DLQ へ',
          now: '路線は待たず、失敗はすぐに脇へ移されます。',
          later:
            'リトライすれば通ったはずのメッセージが郵便局にたまり、誰かが責任を持って再送する必要があります。',
        },
      ],
      pick: '一時的なエラーには回数を限ったバックオフ付きのリトライ、失敗し続けるメッセージは DLQ へ送ります。DLQ には担当者、アラート、再送の仕組みを用意します。',
    },
    {
      id: 'delivery',
      setting: 'delivery',
      title: '少なくとも1回＋冪等性か、ちょうど1回か',
      scenario:
        '駅が決済を保存したあと、オフセットをコミットする前に落ちることがあります。そのため、同じイベントが2回届く可能性があります。',
      basis: 'experience',
      defaultValue: 'alo',
      options: [
        {
          value: 'alo',
          label: '少なくとも1回＋冪等な書き込み',
          now: 'シンプルで速く、2回目の配信はキーで見分けて無視します。',
          later:
            'どのデータベースや API とも組み合わせられますが、処理済みキーをいつまで保存するかを決める必要があります。',
        },
        {
          value: 'eos',
          label: 'ちょうど1回（Kafka のトランザクション）',
          now: 'Kafka の中では重複がなくなりますが、設定が増え、処理は遅くなります。',
          later:
            'トラフィックが増えると処理の遅い駅が追いつけなくなります。また、保証は Kafka の境界までです。メール送信や決済など外部への呼び出しには、やはり冪等性が必要です。',
        },
      ],
      pick: '基本は少なくとも1回＋冪等な書き込みにします。追加コストに見合う Kafka から Kafka へのストリーム処理では、ちょうど1回を使います。',
    },
  ],
  nextTitle: '次の駅',
  next: '次に予定しているのは、渋谷のスクランブル交差点（GraphQL Federation）、コンビニ（決済と冪等性）、そしてほかの職種向けの地区です。私が本番で扱っていない分野は、一般的なアーキテクチャとして明記します。',
  planLink: '計画を読む',
  canvas: {
    producers: '発車ホーム',
    line: '{n}番線',
    station: '駅 {n}',
    postOffice: '郵便局・DLQ',
    store: '保存先',
    paused: '取り込み停止',
    idle: '待機中',
    rebalancing: 'リバランス中',
    down: '停止中',
    retry: '再試行 {n}/3',
    more: '+{n}',
    play: '再生',
    pause: '一時停止',
    stop: '駅 B を止める',
    restart: '駅 B を再開する',
    expand: '路線を全画面で開きます',
    collapse: '全画面を閉じます',
    fullTitle: '新幹線の路線（全画面）',
    fullOn: '全画面表示にしました。Esc キーで閉じます。',
    fullOff: '全画面表示を終了しました。',
    sayRebalance: '駅 B が停止しました。グループがリバランスし、駅 A がその路線を引き継ぎます。',
    sayBack: '駅 B が戻りました。グループがリバランスし、再び路線を分担します。',
    sayDlq: 'リトライしても失敗したメッセージが郵便局に預けられました（{n}件が待機中）。',
    sayReplay: '郵便局から{n}件のメッセージを元の路線へ再送しました。',
    sayReplayNone: '郵便局は空です。再送するものはありません。',
    sayBackpressure:
      '{line}番線のホームが満杯です。空きができるまで、駅は取り込みを一時停止します。',
    sayDuplicate: '重複した配信が届きましたが、冪等な書き込みで無視しました。',
    sayRush: 'ラッシュアワーです。しばらく列車が増えます。',
    sayPoison: '壊れたメッセージが{line}番線に入りました。',
    sayChoice: '「{n}」でシミュレーションを実行中です。',
    sayHorizonNow: '今のトラフィックに戻しました。',
    sayHorizonLater: '1年後：トラフィック3倍、キー4倍です。',
    sayPaused: '一時停止しました。',
    sayPlaying: '再生しています。',
  },
};

export const worldText: Record<Locale, WorldCopy> = { en, ja };
