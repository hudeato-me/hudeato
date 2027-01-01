import type { GeneratedMeaning } from "@hudeato/schema";
import { sense } from "./dictionary-entry";

// ローカル開発用のシードに入れる言葉。
// where は「どこで出会ったか」（場所と出典）で、一部の言葉にだけ付ける。

export interface SeedWord {
	text: string;
	meanings: GeneratedMeaning[];
	where?: { locationLabel?: string; source?: string };
}

export interface SeedSet {
	presetId: string;
	name: string;
	words: SeedWord[];
}

const word = (
	text: string,
	meaning: GeneratedMeaning | GeneratedMeaning[],
	where?: SeedWord["where"],
): SeedWord => ({ text, meanings: [meaning].flat(), where });

const ENGLISH_WORDS: SeedWord[] = [
	word("resilient", sense("立ち直りが早い、しなやかで強い", "形容詞", "/rɪˈzɪl.i.ənt/", "Children are often more resilient than we think.", "remain resilient", "tough, hardy", "ラテン語 resilire（跳ね返る）"), { source: "「Children are often more resilient than we think.」\nThe Science of Bouncing Back\nhttps://example.com/articles/resilience" }),
	word("ephemeral", sense("つかの間の、はかない", "形容詞", "/ɪˈfem.ər.əl/", "Fame in the internet age is ephemeral.", "ephemeral beauty", "fleeting, transient", "ギリシャ語 ephēmeros（一日だけの）"), { locationLabel: "上野の桜並木" }),
	word("mellow", sense("（音や味が）まろやかな、落ち着いた", "形容詞", "/ˈmel.əʊ/", "The café played mellow jazz.", "a mellow voice", "soft, gentle", "中英語 melwe（熟して柔らかい）"), { locationLabel: "神保町の喫茶店" }),
	word("candid", sense("率直な、飾らない", "形容詞", "/ˈkæn.dɪd/", "Thank you for your candid feedback.", "to be candid", "frank, honest", "ラテン語 candidus（白く輝く）")),
	word("ambiguous", sense("あいまいな、二通り以上に取れる", "形容詞", "/æmˈbɪɡ.ju.əs/", "The ending of the film is deliberately ambiguous.", "an ambiguous answer", "vague, unclear", "ラテン語 ambiguus（どちらにも動く）")),
	word("diligent", sense("勤勉な、こつこつと励む", "形容詞", "/ˈdɪl.ɪ.dʒənt/", "She is a diligent student.", "diligent work", "industrious, hardworking", "ラテン語 diligere（大切に選ぶ）")),
	word("vivid", sense("鮮やかな、生き生きとした", "形容詞", "/ˈvɪv.ɪd/", "I have a vivid memory of that summer.", "vivid colors", "bright, graphic", "ラテン語 vividus（活気のある）")),
	word("profound", sense("深い、奥深い", "形容詞", "/prəˈfaʊnd/", "The book had a profound effect on me.", "a profound insight", "deep, far-reaching", "ラテン語 profundus（深い）")),
	word("subtle", sense("かすかな、微妙な", "形容詞", "/ˈsʌt.əl/", "There is a subtle difference between the two.", "a subtle hint", "delicate, faint", "ラテン語 subtilis（細かく織られた）")),
	word("reluctant", sense("気が進まない、しぶしぶの", "形容詞", "/rɪˈlʌk.tənt/", "He was reluctant to leave.", "reluctant to admit", "unwilling, hesitant", "ラテン語 reluctari（抵抗する）")),
	word("inevitable", sense("避けられない、必然の", "形容詞", "/ɪˈnev.ɪ.tə.bəl/", "Change is inevitable.", "an inevitable result", "unavoidable", "ラテン語 in-（否定）と evitare（避ける）")),
	word("genuine", sense("本物の、心からの", "形容詞", "/ˈdʒen.ju.ɪn/", "Her smile was warm and genuine.", "genuine interest", "authentic, sincere", "ラテン語 genuinus（生まれつきの）")),
	word("thrive", sense("よく育つ、栄える", "動詞", "/θraɪv/", "These plants thrive in the shade.", "thrive on challenges", "flourish, prosper", "古ノルド語 þrífask（栄える）"), { locationLabel: "植物園の温室" }),
	word("linger", sense("なかなか消えない、名残惜しくとどまる", "動詞", "/ˈlɪŋ.ɡər/", "The smell of coffee lingered in the room.", "linger over breakfast", "remain, stay", "古英語 lengan（長引かせる）")),
	word("cherish", sense("大切にする、胸に抱く", "動詞", "/ˈtʃer.ɪʃ/", "I cherish the memories of our trip.", "cherish a hope", "treasure, value", "古フランス語 cher（いとしい）")),
	word("contemplate", sense("じっくり考える、見つめる", "動詞", "/ˈkɒn.təm.pleɪt/", "She contemplated the view in silence.", "contemplate a change", "consider, ponder", "ラテン語 contemplari（観察する）")),
	word("embrace", [
		sense("抱きしめる", "動詞", "/ɪmˈbreɪs/", "They embraced at the station.", "embrace warmly", "hug", "古フランス語 embracer（両腕に抱く）"),
		sense("（変化や考えを）進んで受け入れる", "動詞", "/ɪmˈbreɪs/", "We should embrace new ideas.", "embrace change", "accept, welcome", "古フランス語 embracer（両腕に抱く）"),
	]),
	word("flourish", sense("繁栄する、花開く", "動詞", "/ˈflʌr.ɪʃ/", "Art flourished during this period.", "flourishing business", "thrive, bloom", "ラテン語 florere（花が咲く）")),
	word("hinder", sense("妨げる、邪魔する", "動詞", "/ˈhɪn.dər/", "Heavy rain hindered our progress.", "hinder growth", "obstruct, impede", "古英語 hindrian（損なう）")),
	word("unravel", sense("（もつれや謎を）解きほぐす", "動詞", "/ʌnˈræv.əl/", "Scientists are unraveling the mystery.", "unravel a mystery", "untangle, solve", "un- と ravel（もつれる）から")),
	word("obsolete", sense("時代遅れの、すたれた", "形容詞", "/ˈɒb.səl.iːt/", "Fax machines are almost obsolete.", "become obsolete", "outdated", "ラテン語 obsoletus（使い古された）")),
	word("versatile", sense("多才な、用途の広い", "形容詞", "/ˈvɜː.sə.taɪl/", "Rice is a versatile ingredient.", "a versatile actor", "adaptable, all-round", "ラテン語 versatilis（回転できる）")),
	word("frugal", sense("倹約な、質素な", "形容詞", "/ˈfruː.ɡəl/", "He lives a frugal life.", "a frugal meal", "thrifty, economical", "ラテン語 frugalis（つましい）")),
	word("lucid", sense("明快な、わかりやすい", "形容詞", "/ˈluː.sɪd/", "Her explanation was lucid and brief.", "a lucid account", "clear, coherent", "ラテン語 lucidus（明るい）")),
	word("tranquil", sense("静かで穏やかな", "形容詞", "/ˈtræŋ.kwɪl/", "We found a tranquil garden behind the temple.", "a tranquil lake", "calm, peaceful", "ラテン語 tranquillus（静かな）"), { locationLabel: "京都の寺の庭" }),
	word("whim", sense("気まぐれ、ふとした思いつき", "名詞", "/wɪm/", "I bought the ticket on a whim.", "on a whim", "impulse, fancy", "17世紀の whim-wham（奇抜なもの）が縮まったとされる")),
	word("threshold", sense("敷居、物事の始まる境目", "名詞", "/ˈθreʃ.həʊld/", "We are on the threshold of a new era.", "cross the threshold", "doorway, brink", "古英語 þrescold（踏みつける場所）")),
	word("dwindle", sense("だんだん減る、細る", "動詞", "/ˈdwɪn.dəl/", "Our savings began to dwindle.", "dwindle away", "decrease, diminish", "古英語 dwīnan（衰える）")),
	word("gratitude", sense("感謝の気持ち", "名詞", "/ˈɡræt.ɪ.tʃuːd/", "She expressed her gratitude in a letter.", "a sense of gratitude", "thankfulness", "ラテン語 gratus（喜ばしい、感謝する）")),
	word("serene", sense("澄みきって静かな、落ち着いた", "形容詞", "/sɪˈriːn/", "The sea was serene at dawn.", "a serene smile", "calm, placid", "ラテン語 serenus（晴れ渡った）"), { source: "「The sea was serene at dawn.」\nMorning Notes\nhttps://example.com/notes/dawn" }),
];

const JAPANESE_WORDS: SeedWord[] = [
	word("夕凪", sense("夕方、海風と陸風が入れ替わるときの無風の状態", "名詞", "ゆうなぎ", "夕凪の浜辺で、しばらく海を見ていた。", "瀬戸の夕凪", "凪", "「夕」と、波風が静まる「凪ぐ」から"), { locationLabel: "尾道の海沿い" }),
	word("時雨", sense("晩秋から初冬に、降ったりやんだりする通り雨", "名詞", "しぐれ", "時雨に降られて、軒下で雨宿りをした。", "時雨が通る", "村雨", "「過ぐる」雨が転じたとする説がある")),
	word("余白", sense("何も書かれていない白い部分。転じて、ゆとり", "名詞", "よはく", "予定に余白をつくっておく。", "余白の美", "空白, ゆとり", "「余った白」を表す漢語")),
	word("面影", sense("記憶に残る顔や姿。昔をしのばせる様子", "名詞", "おもかげ", "その町には昔の面影が残っていた。", "面影をしのぶ", "名残, 俤", "「面（顔）」の「影（姿）」から")),
	word("佇まい", sense("そこにあるものの、かもし出す雰囲気や様子", "名詞", "たたずまい", "古い駅舎の佇まいに足を止めた。", "静かな佇まい", "風情, 趣", "動詞「佇む」から"), { locationLabel: "門司港の駅舎" }),
	word("名残", sense("物事が過ぎたあとに残る気配や余韻", "名詞", "なごり", "夏の名残を惜しむ。", "名残惜しい", "余韻", "波が引いたあとに残る「波残り（なごり）」からとされる")),
	word("淡雪", sense("うっすらと積もって、すぐに溶ける春の雪", "名詞", "あわゆき", "淡雪が手のひらで消えた。", "春の淡雪", "泡雪, 薄雪", "「淡い」と「雪」から")),
	word("陽炎", sense("春の日に、地面から立ちのぼる空気がゆらめいて見える現象", "名詞", "かげろう", "線路の向こうに陽炎が立っていた。", "陽炎が立つ", "糸遊", "光がほのめく意の「かぎろひ」が転じた")),
	word("風花", sense("晴れた空から、花びらのように舞い落ちる雪", "名詞", "かざはな", "青空に風花が舞った。", "風花が舞う", "天泣", "風に舞う雪を花に見立てた語"), { source: "「青空に風花が舞った。」\n冬の歳時記\nhttps://example.com/saijiki/kazahana" }),
	word("宵", sense("日が暮れて間もないころ", "名詞", "よい", "春の宵は、どこか浮き立つ。", "宵の口", "夕刻, 暮れ方", "夜の早い時間を指す古語「よひ」から")),
	word("慈しむ", sense("大切に思い、かわいがる", "動詞", "いつくしむ", "小さな命を慈しむ。", "我が子を慈しむ", "愛おしむ", "古語「うつくしむ」が変化した語とされる")),
	word("心許ない", sense("頼りなく、不安で落ち着かない", "形容詞", "こころもとない", "この装備では心許ない。", "心許ない返事", "不安だ, おぼつかない", "古語「心もとなし」（待ち遠しい、じれったい）から")),
];

export const SEED_SETS: SeedSet[] = [
	{ presetId: "english", name: "英単語", words: ENGLISH_WORDS },
	{ presetId: "japanese", name: "日本語", words: JAPANESE_WORDS },
];

// 偽の AI がシードの言葉を聞かれたときに返す辞書
export const SEED_DICTIONARY: Record<string, GeneratedMeaning[]> =
	Object.fromEntries(
		SEED_SETS.flatMap((set) => set.words).map((w) => [w.text, w.meanings]),
	);
