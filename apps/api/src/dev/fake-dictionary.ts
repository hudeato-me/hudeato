import type { GeneratedMeaning } from "@hudeato/schema";
import { sense } from "./dictionary-entry";

// 偽の AI が本物らしく答える言葉。シードに入れない言葉にして、
// 手元で「新しく集める」を試せるようにしておく。
export const FAKE_DICTIONARY: Record<string, GeneratedMeaning[]> = {
	serendipity: [
		sense("思いがけず素敵なものに出会うこと、偶然の幸運", "名詞", "/ˌser.ənˈdɪp.ə.ti/", "Finding this little bookshop was pure serendipity.", "pure serendipity", "fluke, good fortune", "おとぎ話『セレンディップの3人の王子』にちなんだ造語"),
	],
	petrichor: [
		sense("雨が降り始めたときに立ちのぼる土の匂い", "名詞", "/ˈpet.rɪ.kɔːr/", "The petrichor after the shower made me stop and breathe.", "the smell of petrichor", "earthy scent", "ギリシャ語 petra（石）と ichor（神々の血）から"),
	],
	wanderlust: [
		sense("あちこちへ旅に出たいという強い憧れ", "名詞", "/ˈwɒn.də.lʌst/", "Old maps always awaken my wanderlust.", "a sense of wanderlust", "itchy feet", "ドイツ語 wandern（歩き回る）と Lust（欲求）から"),
	],
	eloquent: [
		sense("言葉が巧みで説得力のある、雄弁な", "形容詞", "/ˈel.ə.kwənt/", "She gave an eloquent speech about kindness.", "an eloquent speaker", "articulate, fluent", "ラテン語 eloqui（はっきり述べる）"),
		sense("言葉がなくても気持ちが伝わる", "形容詞", "/ˈel.ə.kwənt/", "His silence was more eloquent than words.", "eloquent silence", "expressive", "ラテン語 eloqui（はっきり述べる）"),
	],
	meticulous: [
		sense("細部まで行き届いた、几帳面な", "形容詞", "/məˈtɪk.jə.ləs/", "He keeps meticulous notes on every plant.", "meticulous attention", "thorough, careful", "ラテン語 meticulosus（臆病な）から。恐れるほど注意深い、の意に"),
	],
	luminous: [
		sense("自ら光を放つような、明るく輝く", "形容詞", "/ˈluː.mɪ.nəs/", "The luminous moon hung over the harbor.", "luminous paint", "radiant, glowing", "ラテン語 lumen（光）"),
	],
	solitude: [
		sense("ひとりでいること、心地よい孤独", "名詞", "/ˈsɒl.ɪ.tʃuːd/", "I enjoy the solitude of early mornings.", "in solitude", "seclusion", "ラテン語 solus（ひとりの）"),
	],
	ubiquitous: [
		sense("どこにでもある、至る所に存在する", "形容詞", "/juːˈbɪk.wɪ.təs/", "Smartphones have become ubiquitous.", "ubiquitous presence", "omnipresent, everywhere", "ラテン語 ubique（いたるところに）"),
	],
	nostalgia: [
		sense("過ぎ去った時や場所を懐かしむ気持ち", "名詞", "/nɒˈstæl.dʒə/", "The song filled me with nostalgia.", "a wave of nostalgia", "longing, wistfulness", "ギリシャ語 nostos（帰郷）と algos（痛み）から"),
	],
	run: [
		sense("走る", "動詞", "/rʌn/", "I run along the river every morning.", "run a marathon", "jog, sprint", "古英語 rinnan（流れる、走る）"),
		sense("（店や会社を）経営する、運営する", "動詞", "/rʌn/", "My aunt runs a small café.", "run a business", "manage, operate", "古英語 rinnan（流れる、走る）"),
		sense("（水などが）流れる", "動詞", "/rʌn/", "Tears ran down her cheeks.", "run down", "flow", "古英語 rinnan（流れる、走る）"),
	],
	light: [
		sense("光、明かり", "名詞", "/laɪt/", "The morning light filled the room.", "natural light", "brightness", "古英語 lēoht（光）"),
		sense("軽い", "形容詞", "/laɪt/", "This jacket is light and warm.", "light luggage", "lightweight", "古英語 līht（軽い）"),
		sense("火をつける、明かりをともす", "動詞", "/laɪt/", "She lit a candle for dinner.", "light a fire", "ignite, kindle", "古英語 līhtan（照らす）"),
	],
	present: [
		sense("贈り物", "名詞", "/ˈprez.ənt/", "I wrapped the present in blue paper.", "a birthday present", "gift", "ラテン語 praesentare（目の前に置く）"),
		sense("現在の、出席している", "形容詞", "/ˈprez.ənt/", "Everyone present agreed.", "the present situation", "current, existing", "ラテン語 praesens（目の前にある）"),
		sense("発表する、贈呈する", "動詞", "/prɪˈzent/", "He presented his findings to the team.", "present a report", "introduce, award", "ラテン語 praesentare（目の前に置く）"),
	],
	木漏れ日: [
		sense("木の葉の間から差し込む日の光", "名詞", "こもれび", "木漏れ日の中を、ゆっくりと歩いた。", "木漏れ日が揺れる", "葉漏れ日", "「木」から「漏れる」「日」の光"),
	],
	一期一会: [
		sense("一生に一度の出会いと考え、その時を大切にすること", "名詞", "いちごいちえ", "一期一会の心で、客を迎える。", "一期一会の出会い", "千載一遇", "茶の湯の心得に由来する"),
	],
	侘び寂び: [
		sense("質素で静かなものの中に、深い味わいや美を見いだす感覚", "名詞", "わびさび", "苔むした庭に侘び寂びを感じる。", "侘び寂びの世界", "閑寂, 幽玄", "「わび（質素の趣）」と「さび（古びた趣）」から"),
	],
	薫風: [
		sense("若葉の香りを運ぶ、初夏の穏やかな風", "名詞", "くんぷう", "薫風に誘われて、窓を開けた。", "薫風の季節", "風薫る, 若葉風", "漢語。香りをふくむ南風を指した"),
	],
	花筏: [
		sense("水面に散った花びらが、連なって流れていくさま", "名詞", "はないかだ", "川面の花筏を橋の上から眺めた。", "花筏が流れる", "花の浮橋", "花びらの連なりを筏に見立てた語"),
	],
	泡沫: [
		sense("水に浮かぶ泡。はかなく消えやすいもののたとえ", "名詞", "うたかた", "泡沫の夢のような一夜だった。", "泡沫の恋", "水泡, 束の間", "古くは『方丈記』の書き出しにも見える"),
	],
	黄昏: [
		sense("日が暮れて薄暗くなるころ、夕暮れ", "名詞", "たそがれ", "黄昏の街に灯りがともり始めた。", "黄昏時", "夕暮れ, 逢魔が時", "薄暗くて「誰そ彼（あれは誰か）」と尋ねたことから"),
		sense("盛りを過ぎて衰えていくころ", "名詞", "たそがれ", "人生の黄昏を穏やかに過ごす。", "人生の黄昏", "晩年, 斜陽", "夕暮れの意味からの比喩"),
	],
	邂逅: [
		sense("思いがけなく出会うこと、めぐりあい", "名詞", "かいこう", "旅先で旧友との邂逅を果たした。", "運命の邂逅", "遭遇, 巡り合い", "中国最古の詩集『詩経』にも見える漢語"),
	],
	玉響: [
		sense("ほんのしばらくの間、かすかなさま", "副詞", "たまゆら", "玉響の静けさが部屋を包んだ。", "玉響の夢", "束の間, 刹那", "勾玉が触れ合うかすかな音から生まれたとされる"),
	],
	朧月: [
		sense("春の夜の、霞んでぼんやりと見える月", "名詞", "おぼろづき", "朧月の下を並んで帰った。", "朧月夜", "淡月", "「朧（ぼんやり）」と「月」から"),
	],
};
