// Stable public identifiers shared by chat, saved sessions and the studio.
export const runtime = Object.freeze({ local:'genplay-local', online:'genplay-online' });

export function publicRuntime(value) {
  if (value === runtime.online || value === 'online') return runtime.online;
  if (value === 'rules' || value === 'local' || value?.endsWith?.('-local')) return runtime.local;
  return 'genplay';
}

export function runtimeLabel(value) {
  const mode = publicRuntime(value);
  if (mode === runtime.online) return 'GenPlay · 在线创作';
  if (mode === runtime.local) return 'GenPlay · 本地创作';
  return 'GenPlay';
}

const TOOL_ACTION_LABELS = {
  tweak_params: '调整参数', publish_game: '发布上线', run_game: '运行试玩',
  debug_game: '调试', edit_game: '编辑', describe_game: '查看详情',
  apply_style_theme: '应用主题', apply_scenario: '应用剧情', view_code: '查看代码',
  debug_with_diffs: '深度调试', procedural_level: '生成关卡', generate_asset: '生成资源',
  generate_npc: '生成 NPC', configure_game_meta: '配置元信息', rapid_iterate: '快速迭代',
  save_game: '保存', creation_plan: '创作计划', update_basic_info: '修改基本信息',
  export_game: '导出', screenshot_game: '截图', game_analytics: '分析数据',
  version_history: '版本管理', edit_config_field: '修改字段', edit_script: '生成脚本',
  manage_npc: '管理 NPC', manage_asset: '管理资源', play_test: '自动试玩', study_opening:'开局调优', study_branch:'实玩分支', direct_campaign:'战役导演', animate_companion:'动态伙伴', design_rooms:'双相遗迹', design_landing:'落点工坊', design_board:'关卡工坊', design_sprint:'飞驰赛道', compare_feel: '一局三变',
  ai_suggest: '智能建议', manage_achievements: '管理成就', manage_scenes: '管理场景',
  manage_leaderboard: '管理排行榜', translate_game: '翻译', balance_game: '平衡数值',
  manage_audio: '管理音频', generate_story: '生成剧情', profile_game: '性能分析',
  lint_scripts: '检查脚本', control_runtime: '运行时控制', audit_accessibility: '无障碍审查',
  design_progression: '设计成长线', checkpoint_state: '检查点', analyze_fun_factor: '趣味性分析',
  generate_tutorial: '生成教程', chat: '对话', compose_music: '作曲',
  generate_dialogue_tree: '生成对话树', build_playable: '导出可玩版',
  manage_vfx: '管理特效', manage_environment: '管理环境', configure_physics: '配置物理',
  manage_quests: '管理任务', manage_economy: '管理经济', configure_controls: '配置操控',
  configure_presentation: '配置呈现', generate_config: '生成配置', install_snippet: '安装片段',
  edit_node_graph: '编辑节点图', remix_game: '创建分支', run_playbook: '执行创作剧本',
  create_game: '创建游戏', list_games: '查看作品库', creative_ideate: '构思玩法',
  search_asset_library: '搜索素材', delete_game: '删除作品', explore_community: '探索社区',
  dispatch_crew: '编排创作蓝图', import_game: '导入作品', agent_explain: '回顾创作过程',
  forge_resonance: '共鸣分支', weave_world: '编排航路', generate_game_template: '创建玩法草稿', undo_redo: '撤销与重做',
  recall_memory: '查找创作记忆', manage_community: '管理社区',
};

export function toolLabel(name) {
  return Object.hasOwn(TOOL_ACTION_LABELS, name) ? TOOL_ACTION_LABELS[name] : '创作操作';
}
