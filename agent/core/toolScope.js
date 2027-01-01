// The catalog controls what the model sees, never what an action is allowed
// to do. Core tools and new extensions remain available by default.
const groups = [
  [/campaign|战役|多关|跨关|多场景|キャンペーン|캠페인|campaña/i,'direct_campaign'],
  [/landing|platformer|lift|crumble|spring|移动平台|易碎平台|弹簧|落点|平台跳跃|着地|착지|aterrizaje/i,'design_landing'],
  [/snake|breakout|brick|lotus|star forge|贪吃蛇|灵蛇|潮门|打砖块|星炉|弹球|スネーク|ブロック|뱀|벽돌|serpiente|ladrillos/i,'design_board'],
  [/racing|racetrack|race course|sprint|traffic|circuit|lane change|赛车|赛道|飞驰|车道|换道|レース|レーシング|コース|레이싱|레이스|트랙|carrera|circuito|pista/i,'design_sprint'],
  [/patrol|diorama|3d|巡逻|守卫|立体|level|adventure|tile|layout|room|map|ruin|关卡|冒险|地图|布局|房间|机关|遗迹|マップ|遺跡|部屋|유적|모험|방|salas?|ruinas?|mapa|nivel/i,'design_rooms'],
  [/animat|companion|motion|keyframe|pet\b|伙伴|宠物|动画|动效|关键帧|相棒|アニメ|アクション|동료|애니메이션|animaci|compañero/i,
    'animate_companion'],
  [/music|audio|sound|bgm|sfx|beat|melody|音乐|音效|声音|配乐|节奏|音楽|効果音|音声|음악|소리|효과음|música|sonido|ritmo/i,
    'manage_audio compose_music'],
  [/\bart\b|assets?|sprite|image|visual|theme|style|color|background|vfx|particle|美术|素材|资源|图像|图片|画面|风格|主题|特效|场景|背景|粒子|画像|テーマ|素材|アート|이미지|배경|테마|효과|arte|imagen|recurso|estilo|tema|fondo/i,
    'apply_style_theme generate_asset search_asset_library manage_asset manage_vfx manage_environment configure_presentation'],
  [/story|world|narrat|dialog|npc|character|scene|\bquest|branch|剧情|故事|世界|角色|对话|任务|场景|分支|物語|会話|キャラ|シーン|스토리|대화|세계|장면|캐릭터|historia|mundo|personaje|diálogo|escena|misión/i,
    'apply_scenario generate_npc edit_node_graph manage_npc manage_scenes generate_story generate_dialogue_tree manage_quests'],
  [/level|difficulty|balanc|progress|econom|coin|tutorial|achievement|leaderboard|关卡|难度|平衡|成长|经济|金币|教程|成就|排行|迷宫|ステージ|難易度|レベル|레벨|난이도|보상|nivel|dificultad|equilibrio|moneda/i,
    'procedural_level manage_achievements manage_leaderboard balance_game design_progression generate_tutorial manage_economy'],
  [/physics|gravity|colli|control|input|jump|speed|keybind|物理|重力|碰撞|控制|操作|按键|跳|速度|ジャンプ|물리|조작|속도|física|gravedad|velocidad|saltar/i,
    'configure_physics configure_controls control_runtime'],
  [/code|script|debug|bug|error|lint|performance|profile|accessib|audit|review|test|fun\b|代码|脚本|调试|报错|性能|无障碍|验收|测试|好玩|修复|コード|テスト|エラー|코드|테스트|오류|código|prueba|rendimiento/i,
    'view_code debug_game debug_with_diffs edit_script install_snippet profile_game lint_scripts audit_accessibility analyze_fun_factor game_analytics'],
  [/share|community|publish|export|import|html|release|download|screenshot|translate|locali[sz]|分享|社区|发布|验收|导出|导入|下载|截图|翻译|公開|共有|出力|翻訳|배포|공유|번역|내보내기|publica|compartir|exporta|importa|traduc/i,
    'publish_game explore_community export_game import_game screenshot_game translate_game build_playable manage_community'],
  [/version|history|checkpoint|save|delete|remove|rename|metadata|remember|memory|recall|版本|历史|存档|保存|删除|名称|改名|记忆|上次|履歴|削除|기록|저장|삭제|guardar|borrar|versión|recordar/i,
    'save_game delete_game update_basic_info configure_game_meta version_history checkpoint_state recall_memory'],
  [/crew|team|\bplan(?:ning|s)?\b|playbook|workflow|suggest|brainstorm|config|团队|协作|计划|剧本|验收|建议|配置|チーム|提案|계획|제안|equipo|sugerencia/i,
    'dispatch_crew run_playbook generate_config ai_suggest'],
].map(([pattern,names]) => ({pattern,names:names.split(' ')}));

const specialist = new Set(groups.flatMap(g => g.names));
export const catalogName = 'load_tool_catalog';

export function toolScope(tools,{message,history,focusGameId}) {
  const recent = history.findLast(m => m.role === 'assistant')?.meta;
  const active = new Set();
  if (focusGameId && recent?.currentGameId === focusGameId) {
    for (const step of recent.toolTrace || []) if (step.ok) active.add(step.tool);
  }
  function include(brief) {
    for (const {pattern,names} of groups) {
      if (pattern.test(brief) || names.some(name => brief.includes(name))) {
        for (const name of names) active.add(name);
      }
    }
  }
  include(message);
  const selected = () => tools.filter(t => !specialist.has(t.name) || active.has(t.name));
  let expanded = selected().length === tools.length;
  const catalog = {
    name:catalogName,
    description:'If a needed capability is missing, call once to load all game tools, including art, music, story, levels, physics, code, testing, publishing, versions and planning.',
    parameters:{type:'object',properties:{},additionalProperties:false},
  };
  return {
    include,
    schemas:() => expanded ? tools : [...selected(),catalog],
    catalog:{...catalog, label:'创作工具目录', async execute() {
      expanded = true;
      return {content:[{type:'text',text:'All available tools are now listed.'}],details:{catalog:true}};
    }},
    isExpanded:() => expanded,
  };
}
