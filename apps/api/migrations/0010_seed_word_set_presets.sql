-- 最初のプリセット。このあとの変更は、本番の DB を SQL で直接編集する（docs/presets.md）。
-- フランス語は発音の読み上げが未対応のため、非公開で入れておく。
INSERT INTO `word_set_preset` (`id`, `symbol`, `name`, `description`, `visible_fields`, `is_published`, `sort_order`) VALUES
	('english', 'Aa', '英単語', '英語 → 日本語', '["meaning","partOfSpeech","phonetic","example","collocation","synonym","etymology","source"]', 1, 10),
	('japanese', 'あ', '日本語', 'きれいな言葉・語彙', '["meaning","example","synonym","etymology","source"]', 1, 20),
	('kanji', '漢', '漢字', '読み・書き', '["meaning","example","etymology"]', 1, 30),
	('hobby', '✎', '趣味の言葉', '専門用語など', '["meaning","example","etymology","source"]', 1, 40),
	('french', 'Fr', 'フランス語', 'フランス語 → 日本語', '["meaning","partOfSpeech","phonetic","example","collocation","synonym","etymology","source"]', 0, 50);
--> statement-breakpoint
INSERT INTO `word_set_preset_example` (`preset_id`, `position`, `text`, `meaning`, `part_of_speech`, `phonetic`, `example`, `collocation`, `synonym`, `etymology`) VALUES
	('english', 1, 'serendipity', '思いがけず良いものに出会うこと', '名詞', '/ˌser.ənˈdɪp.ə.ti/', 'Finding this café was pure serendipity.', 'pure serendipity', 'chance, fluke', '物語『セレンディップの 3 人の王子』から'),
	('english', 2, 'resilient', '立ち直りが早い、しなやかで強い', '形容詞', '/rɪˈzɪl.i.ənt/', 'Children are often more resilient than we think.', 'remain resilient', 'tough, hardy', 'ラテン語 resilire（跳ね返る）'),
	('english', 3, 'ephemeral', 'つかの間の、はかない', '形容詞', '/ɪˈfem.ər.əl/', 'Fame in the internet age is ephemeral.', 'ephemeral beauty', 'fleeting, transient', 'ギリシャ語 ephēmeros（一日だけの）'),
	('japanese', 1, '木漏れ日', '木の葉の間からもれてくる日の光', NULL, NULL, '木漏れ日の中を歩く。', NULL, '日差し', '「木」＋「漏れる」＋「日」'),
	('japanese', 2, 'たおやか', 'しなやかで優しく、美しいさま', NULL, NULL, 'たおやかな身のこなし。', NULL, 'しとやか、しなやか', '「たわむ」と同じ源といわれる'),
	('japanese', 3, '面映ゆい', '照れくさい、きまりが悪い', NULL, NULL, '人前で褒められて面映ゆい。', NULL, '照れくさい、気恥ずかしい', '「面（顔）」＋「映ゆい（まばゆい）」'),
	('kanji', 1, '齟齬', '食い違って、かみ合わないこと', NULL, NULL, '説明に齟齬が生じる。', NULL, NULL, '上下の歯がかみ合わないことから'),
	('kanji', 2, '忖度', '相手の気持ちを推し量ること', NULL, NULL, '上司の意向を忖度する。', NULL, NULL, '「忖」も「度」も、はかるという意味'),
	('kanji', 3, '矜持', '自分の力を信じて持つ誇り', NULL, NULL, '職人としての矜持を守る。', NULL, NULL, '「矜」は誇る、「持」は保つ'),
	('hobby', 1, 'ボケ味', '写真で、ピントの外れた部分のぼけ方の美しさ', NULL, NULL, 'このレンズはボケ味がやわらかい。', NULL, NULL, '日本語の「ぼけ」から。英語でも bokeh'),
	('hobby', 2, 'テロワール', 'ワインの味を決める、畑の土や気候などの個性', NULL, NULL, 'テロワールを感じる一本。', NULL, NULL, 'フランス語 terroir（土地）'),
	('hobby', 3, 'フィネス', 'ワインの繊細さや上品さ', NULL, NULL, 'フィネスのある味わい。', NULL, NULL, 'フランス語 finesse（繊細さ）'),
	('french', 1, 'flâner', 'あてもなく、ぶらぶら歩く', '動詞', '/flɑ.ne/', 'J''aime flâner dans les rues de Paris.', 'flâner dans les rues', 'se promener, se balader', '古ノルド語 flana に由来するとされる'),
	('french', 2, 'dépaysement', '見知らぬ土地にいるときの、いつもと違う感覚', '名詞（男性）', '/de.pɛ.iz.mɑ̃/', 'Ce voyage m''a offert un vrai dépaysement.', 'un dépaysement total', 'changement d''air', '「dé-（離れる）」＋「pays（土地）」'),
	('french', 3, 'retrouvailles', '久しぶりの再会', '名詞（女性・複数）', '/ʁə.tʁu.vaj/', 'Nos retrouvailles ont été joyeuses.', 'des retrouvailles familiales', 'réunion', 'retrouver（再び見つける）から');
