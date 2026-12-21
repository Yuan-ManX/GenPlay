const locales = ['en','zh-CN','ja','ko','es'];
const copy = {
  worlds: ["Choose a game world","切换游戏世界","世界を選択","게임 세계 선택","Elegir mundo"],
  random: ["Surprise me","随机试玩","おまかせ","무작위 게임","Al azar"],
  everything: ["All games","全部","すべて","전체","Todos"],
  action: ["Action","动作","アクション","액션","Acción"],
  nextGame: ["Next game","下一款游戏","次のゲーム","다음 게임","Siguiente juego"],
  previous: ["Previous game","上一款游戏","前のゲーム","이전 게임","Juego anterior"],
  best: ["Personal best","个人最佳","自己ベスト","최고 기록","Mejor marca"],
  copy: ["Copy game link","复制游戏链接","ゲームのリンクをコピー","게임 링크 복사","Copiar enlace del juego"],
  copied: ["Game link copied","游戏链接已复制","リンクをコピーしました","링크를 복사했습니다","Enlace copiado"],
  localCopy: ["Local preview link copied","本地预览链接已复制","ローカルのリンクをコピーしました","로컬 미리보기 링크 복사 완료","Enlace local copiado"],
  speed: ["Traffic speed","车流速度","車の速度","차량 속도","Velocidad"],
  lanes: ["Lanes","车道数","車線数","차선 수","Carriles"],
  studio: ["AI Game Studio","AI 游戏创作平台","AIゲームスタジオ","AI 게임 스튜디오","Estudio de juegos con IA"],
  games: ["Games","游戏","ゲーム","게임","Juegos"],
  how: ["How it works","创作流程","使い方","사용 방법","Cómo funciona"],
  faq: ["FAQ","常见问题","よくある質問","자주 묻는 질문","Preguntas"],
  open: ["Open Studio","进入工作台","スタジオへ","스튜디오 열기","Abrir estudio"],
  language: ["Language","语言","言語","언어","Idioma"],
  menu: ["Menu","菜单","メニュー","메뉴","Menú"],
  dream: ["Dream it.","大胆想象，","想像を、","상상하고,","Imagina."],
  play: ["Play it.","即刻开玩。","ゲームに。","플레이해요.","Juega."],
  intro: ["Turn your ideas into playable games with AI. Create, play, and remix right in your browser.","把脑海中的创意变成能玩的游戏。在浏览器中与 AI 一起创作、试玩，再改出自己的版本。","AIと一緒にアイデアを遊べるゲームへ。ブラウザで作って、遊んで、自分流にアレンジ。","AI로 아이디어를 게임으로 만드세요. 브라우저에서 바로 만들고, 즐기고, 새롭게 바꿔 보세요.","Convierte tus ideas en juegos con IA. Crea, juega y haz tu propia versión en el navegador."],
  start: ["Start creating","开始创作","制作を始める","만들기 시작","Empezar a crear"],
  demo: ["Play demo","立即试玩","体験プレイ","체험하기","Probar juego"],
  soundOff: ["Sound off","声音已关","サウンド オフ","소리 끔","Sin sonido"],
  soundOn: ["Sound on","声音已开","サウンド オン","소리 켬","Con sonido"],
  featured: ["Featured games","精选游戏","おすすめゲーム","추천 게임","Juegos destacados"],
  all: ["View all","查看全部","すべて見る","모두 보기","Ver todo"],
  less: ["Show less","收起","閉じる","접기","Ver menos"],
  loop: ["From idea to arcade","让想法变成游戏","ひらめきからゲームへ","아이디어에서 게임까지","De la idea al juego"],
  describe: ["Describe your world","描述你的世界","世界を描く","세계를 그려 보세요","Describe tu mundo"],
  describeText: ["Tell GenPlay who you play as, where you start and what it takes to win.","告诉 GenPlay 你是谁、从哪里出发，怎样才能获胜。","主人公、スタート地点、勝利条件をGenPlayに伝えましょう。","주인공과 출발점, 승리 조건을 GenPlay에 알려 주세요.","Dile a GenPlay quién eres, dónde empiezas y cómo se gana."],
  test: ["Play and refine","边玩边改","遊んで調整する","플레이하며 다듬기","Juega y ajusta"],
  testText: ["Try the first version. Change the speed, adjust the rules and play another round.","先跑一局，再调速度、改规则，亲手试试有什么不同。","まずは試しにプレイ。速さやルールを変えて、もう一度遊びましょう。","첫 버전을 플레이하고 속도와 규칙을 바꿔 다시 도전하세요.","Prueba la primera versión. Cambia la velocidad o las reglas y vuelve a jugar."],
  share: ["Share your game","分享作品","ゲームを届ける","게임 공유하기","Comparte tu juego"],
  shareText: ["Save a snapshot before your next edit. Export a playable HTML file or publish a link from your server.","修改前保存快照。导出可玩的 HTML 文件，或通过自己的服务器发布链接。","編集前の状態を保存。HTMLで書き出すか、自分のサーバーで公開できます。","수정 전에 스냅샷을 저장하세요. HTML로 내보내거나 서버에서 링크를 공유하세요.","Guarda una versión. Exporta un archivo HTML o publica un enlace desde tu servidor."],
  sample0: ["“Build a neon racer. Three lanes, night traffic, one point for every second I survive.”","“做一个霓虹赛车游戏。三条车道，夜色中的车流，每坚持一秒就得一分。”","「夜の街で走るレースゲーム。3車線で車をよけ、1秒ごとに1点。」","“야간 도로에서 차를 피하는 네온 레이싱 게임. 3차선에 1초마다 1점씩.”","«Crea una carrera de neón. Tres carriles, tráfico nocturno y un punto por cada segundo que resista»."],
  sample1: ["“Make traffic faster. Give me less time to switch lanes.”","“让车流再快一点，给我更短的变道时间。”","「車の速度を上げて、車線を変える時間を短くして。」","“다른 차들의 속도를 높여서 차선을 바꿀 시간을 줄여 줘.”","«Acelera el tráfico. Dame menos tiempo para cambiar de carril»."],
  sample2: ["“Save this version as Neon Rush. I want to challenge my friends.”","“把这一版保存为《霓虹疾驰》，我要和朋友比比谁坚持得更久。”","「ネオンラッシュとして保存して。友達と勝負したい。」","“이 버전을 네온 질주로 저장해 줘. 친구들과 겨뤄 볼래.”","«Guarda esta versión como Carrera de neón. Quiero retar a mis amigos»."],
  try: ["Try this game","试玩这一版","プレイする","플레이하기","Probar esta versión"],
  questions: ["Frequently asked questions","常见问题","よくある質問","자주 묻는 질문","Preguntas frecuentes"],
  q1: ["Do I need to know how to code?","需要会写代码吗？","プログラミングの知識は必要ですか？","코딩을 알아야 하나요?","¿Necesito saber programar?"],
  a1: ["No. Describe a goal and a way to play. The studio builds a first version that you can change in conversation.","不用。描述目标和玩法，工作台会生成第一版。你可以通过对话继续修改。","いいえ。目標と遊び方を伝えると、スタジオで最初のゲームができ、会話で変更できます。","아니요. 목표와 플레이 방법을 설명하면 첫 버전이 만들어지고 대화로 수정할 수 있습니다.","No. Describe el objetivo y cómo se juega. El estudio crea una primera versión que puedes ajustar conversando."],
  q2: ["Can I play before installing anything?","安装前可以试玩游戏吗？","インストールなしで遊べますか？","설치 없이 플레이할 수 있나요?","¿Puedo jugar sin instalar nada?"],
  a2: ["Yes. Pick any featured game and use the keyboard or touch controls. These demos run entirely in your browser.","可以。选择任意精选游戏，用键盘或触屏操作。试玩在浏览器内直接运行。","はい。おすすめゲームはブラウザだけで動き、キーボードやタッチ操作で遊べます。","네. 추천 게임은 브라우저에서 바로 실행하며 키보드 또는 터치로 플레이할 수 있습니다.","Sí. Elige un juego destacado y usa el teclado o los controles táctiles. Las demos se ejecutan en el navegador."],
  q3: ["How do I start the studio?","如何启动工作台？","スタジオの起動方法は？","스튜디오는 어떻게 시작하나요?","¿Cómo inicio el estudio?"],
  setup: ["GenPlay Studio runs locally. Install Node.js 22.19 or later and Git, then run these commands in a terminal. Open Studio when the server is ready.","工作台在本地运行。安装 Node.js 22.19 或更高版本及 Git，在终端中运行以下命令，启动后即可进入工作台。","スタジオはローカルで動きます。Node.js 22.19以上とGitをインストールし、ターミナルで以下を実行してから開いてください。","스튜디오는 로컬에서 실행됩니다. Node.js 22.19 이상과 Git을 설치하고 터미널에서 아래 명령을 실행한 후 여세요.","El estudio funciona en tu equipo. Instala Node.js 22.19 o posterior y Git. Ejecuta estos comandos y abre el estudio cuando esté listo."],
  q4: ["Can I keep a copy of my game?","可以保存自己的游戏吗？","ゲームを手元に保存できますか？","게임을 따로 보관할 수 있나요?","¿Puedo guardar mi juego?"],
  a4: ["Yes. Export a playable HTML file for friends, or a JSON project you can import into GenPlay and edit later.","可以。把可玩的 HTML 文件发给朋友，或导出 JSON 项目，日后导入 GenPlay 继续编辑。","はい。友達に渡せるHTMLや、GenPlayで再編集できるJSONを書き出せます。","네. 친구와 공유할 HTML 파일이나 나중에 다시 편집할 JSON 파일로 내보낼 수 있습니다.","Sí. Exporta un HTML para tus amigos o un proyecto JSON que podrás importar y editar en GenPlay."],
  next: ["What will you make?","下一款，你想做什么游戏？","次は何を作る？","어떤 게임을 만들까요?","¿Qué vas a crear?"],
  back: ["Back to top","回到顶部","トップへ","맨 위로","Volver arriba"],
  remix: ["Make your own","制作同款","自分で作る","직접 만들기","Crear mi versión"],
  pause: ["Pause","暂停","一時停止","일시 정지","Pausar"],
  resume: ["Resume","继续","再開","계속","Continuar"],
  restart: ["Play again","重新开始","もう一度","다시 하기","Volver a jugar"],
  close: ["Close","关闭","閉じる","닫기","Cerrar"],
  ready: ["Play","开始游戏","プレイ","시작","Jugar"],
  score: ["Score","得分","スコア","점수","Puntos"],
  won: ["You win!","胜利！","クリア！","성공!","¡Ganaste!"],
  over: ["Game over","游戏结束","ゲーム終了","게임 종료","Fin de partida"],
  jump: ["Jump","跳跃","ジャンプ","점프","Saltar"],
  shoot: ["Fire","射击","発射","발사","Disparar"],
  platformer: ["Move ← → · Jump twice with Space · Collect coins","左右移动 · 空格二段跳 · 收集金币","左右で移動 · スペースで二段ジャンプ · コインを集めよう","좌우 이동 · 스페이스로 2단 점프 · 동전 수집","← → para moverte · Espacio para saltar dos veces y recoger monedas"],
  racing: ["Switch lanes with ← → to dodge traffic","左右切换车道，避开车流","左右で車線変更し車をよけよう","좌우로 차선을 바꿔 차를 피하세요","Cambia de carril con ← → para esquivar coches"],
  adventure: ["Use the arrows to catch coins and avoid monsters","方向键移动，收集金币，躲避怪物","矢印で敵をよけてコインを集めよう","방향키로 적을 피하며 동전을 모으세요","Usa las flechas para recoger monedas y esquivar monstruos"],
  shooter: ["Move with arrows · Hold Space to fire","方向键移动 · 按住空格射击","矢印で移動 · スペース長押しで連射","방향키 이동 · 스페이스로 연사","Flechas para moverte · Mantén espacio para disparar"],
  snake: ["Turn with arrows · Eat the fruit and avoid the walls","方向键转弯 · 吃水果，别撞墙","矢印で曲がり、壁をよけて果物を食べよう","방향키로 회전 · 벽을 피해 과일 먹기","Gira con las flechas · Come fruta y evita las paredes"],
  puzzle: ["Tap tiles next to the gap to put 1–8 in order","点击空位旁的方块，将数字按 1–8 排列","空きマスの隣をタップして1〜8を順に並べよう","빈칸 옆 블록을 눌러 1~8 순서로 정렬하세요","Toca las fichas junto al hueco para ordenar del 1 al 8"],
  maze: ["Use the arrows to reach the star","用方向键找到星星","矢印で星を目指そう","방향키로 별에 도달하세요","Usa las flechas para llegar a la estrella"],
  rhythm: ["Press D F J K as the notes cross the line","音符到达判定线时按 D F J K","音符が線に重なったら D F J K を押そう","음표가 선에 닿을 때 D F J K를 누르세요","Pulsa D F J K cuando las notas lleguen a la línea"],
  a3: ["Start GenPlay on your computer with Node.js 22.19 or later. Run npm run setup once, then npm run dev. Open the studio on port 4399.","安装 Node.js 22.19 或更高版本，在项目中执行 npm run setup，之后用 npm run dev 启动工作台，再访问 4399 端口。","Node.js 22.19以上で npm run setup を実行後、npm run dev で起動し、ポート4399を開きます。","Node.js 22.19 이상에서 npm run setup을 실행한 후 npm run dev로 시작하고 4399 포트에 접속하세요.","Con Node.js 22.19 o posterior, ejecuta npm run setup y luego npm run dev. Abre el estudio en el puerto 4399."],
  game0: ["Cloud Cat","云端猫咪","雲の上の猫","구름 고양이","Gato celeste"],
  tag0: ["Platformer","平台跳跃","アクション","플랫포머","Plataformas"],
  game1: ["Neon Rush","霓虹疾驰","ネオン疾走","네온 질주","Carrera de neón"],
  tag1: ["Racing","竞速","レース","레이싱","Carreras"],
  game2: ["Ruins Guardian","遗迹守卫","遺跡の守護者","유적 수호자","Guardián de ruinas"],
  tag2: ["Adventure","冒险","冒険","모험","Aventura"],
  game3: ["Star Breakout","星际突围","星の突破口","별빛 돌파","Fuga estelar"],
  tag3: ["Shooter","射击","シューティング","슈팅","Disparos"],
  game5: ["Dream Crystals","幻境水晶","夢のクリスタル","꿈의 수정","Cristales de ensueño"],
  tag5: ["Puzzle","益智解谜","パズル","퍼즐","Puzles"],
  game6: ["Snake Rush","贪吃蛇大作战","スネーク大作戦","뱀 대작전","Serpiente veloz"],
  tag6: ["Casual","休闲","カジュアル","캐주얼","Casual"],
  game7: ["Midnight Beats","午夜节拍","真夜中のビート","한밤의 비트","Ritmo nocturno"],
  tag7: ["Rhythm","音乐节奏","リズム","리듬","Ritmo"],
  game10: ["Twilight Maze","暮色迷宫","夕暮れの迷路","황혼의 미로","Laberinto del ocaso"],
  tag10: ["Maze","迷宫探索","迷路","미로","Laberinto"],
};
const key = 'genplay.language';
let preferred = new URLSearchParams(location.search).get('lang');
try {
  if (!preferred) preferred = localStorage.getItem(key);
} catch { /* Browser storage is optional. */ }
export let lang = locales.includes(preferred) ? preferred : 'en';
export const t = name => copy[name][locales.indexOf(lang)];

export function translate(language) {
  lang = locales.includes(language) ? language : 'en';
  try { localStorage.setItem(key,lang); } catch { /* Keep the in-page selection. */ }
  document.documentElement.lang = lang;
  document.title = 'GenPlay — ' + t('studio');
  document.querySelector('meta[name="description"]').content = t('intro');
  document.querySelector('#current').textContent = lang.slice(0,2).toUpperCase();
  document.querySelector('#language').value = lang;
  document.querySelectorAll('[data-t]').forEach(el => el.textContent = t(el.dataset.t));
  document.querySelectorAll('[data-label]').forEach(el => el.setAttribute('aria-label',t(el.dataset.label)));
}
