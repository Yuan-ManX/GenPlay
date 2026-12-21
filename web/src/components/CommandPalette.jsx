import { useI18n } from '../i18n/Language.jsx';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../services/api.js';
import events from '../services/events.js';

/**
 * CommandPalette - Cmd+K / Ctrl+K quick action launcher.
 *
 * Surfaces the full GenPlay agent tool catalog as a fuzzy-searchable
 * command list. Selecting a command either dispatches an editor action
 * directly through the agent tool pipeline (for game-targeted tools)
 * or emits a semantic event the studio already listens to.
 *
 * Warm orange palette with rounded corners and a gentle
 * bounce-in animation, consistent with the chat column aesthetic.
 */

const QUICK_COMMANDS = [
  { id: 'create_game', label: '创建新游戏', hint: '从自然语言搭建可玩项目', icon: '🎮', needsGame: false },
  { id: 'creative_ideate', label: '生成创意灵感', hint: '3 个原创游戏概念', icon: '💡', needsGame: false },
  { id: 'list_games', label: '列出我的游戏', hint: '作品概览', icon: '📋', needsGame: false },
  { id: 'apply_style_theme', label: '应用主题风格', hint: '像素/赛博/樱花…', icon: '🎨', needsGame: true },
  { id: 'apply_scenario', label: '编排剧情场景', hint: '太空/魔幻/赛博', icon: '📝', needsGame: true },
  { id: 'tweak_params', label: '调整参数', hint: '速度/血量/难度', icon: '🎛', needsGame: true },
  { id: 'run_game', label: '运行试玩', hint: '启动当前游戏', icon: '▶', needsGame: true },
  { id: 'debug_game', label: '调试排错', hint: '静态检查问题', icon: '🔍', needsGame: true },
  { id: 'rapid_iterate', label: '一键打磨', hint: '自动优化当前游戏', icon: '✨', needsGame: true },
  { id: 'game_analytics', label: '玩家行为分析', hint: '留存/流失/难度曲线', icon: '📊', needsGame: true },
  { id: 'version_history', label: '创建版本快照', hint: '存档当前状态', icon: '🗂', needsGame: true },
  { id: 'screenshot_game', label: '生成封面截图', hint: 'SVG 预览海报', icon: '🖼', needsGame: true },
  { id: 'publish_game', label: '发布上线', hint: '生成分享链接', icon: '🚀', needsGame: true },
  { id: 'export_game', label: '导出游戏包', hint: 'JSON 备份/迁移', icon: '📦', needsGame: true },
  { id: 'agent_explain', label: '回顾上次创作', hint: '查看操作、结果和耗时', icon: '🧠', needsGame: false },
  { id: 'edit_config_field', label: '修改配置字段', hint: '按路径读写 config', icon: '⚙️', needsGame: true },
  { id: 'edit_script', label: '生成游戏脚本', hint: '自然语言写逻辑', icon: '💻', needsGame: true },
  { id: 'manage_npc', label: '管理 NPC', hint: '添加/修改/删除角色', icon: '👤', needsGame: true },
  { id: 'manage_asset', label: '管理资产', hint: '添加/修改/删除素材', icon: '🎨', needsGame: true },
  { id: 'play_test', label: '模拟运行测试', hint: '无界面玩法模拟', icon: '🧪', needsGame: true },
  { id: 'ai_suggest', label: 'AI 改进建议', hint: '智能优化推荐', icon: '💡', needsGame: true },
  { id: 'manage_achievements', label: '管理成就', hint: '添加/修改/删除成就', icon: '🏆', needsGame: true },
  { id: 'manage_scenes', label: '管理场景关卡', hint: '多场景/多关卡管理', icon: '🗺️', needsGame: true },
  { id: 'manage_leaderboard', label: '管理排行榜', hint: '排行榜榜单管理', icon: '📊', needsGame: true },
  { id: 'translate_game', label: '翻译游戏文本', hint: '多语言本地化', icon: '🌐', needsGame: true },
  { id: 'balance_game', label: '自动平衡难度', hint: '模拟测试后调参', icon: '⚖️', needsGame: true },
  { id: 'manage_audio', label: '管理音频', hint: '背景音乐/音效', icon: '🎵', needsGame: true },
  { id: 'generate_story', label: '生成剧情', hint: 'AI 生成故事大纲', icon: '📖', needsGame: true },
  { id: 'profile_game', label: '性能分析', hint: 'FPS/内存/瓶颈', icon: '📊', needsGame: true },
  { id: 'lint_scripts', label: '检查脚本', hint: 'DSL 语法/最佳实践', icon: '🔍', needsGame: true },
  { id: 'control_runtime', label: '运行时控制', hint: '重启/暂停/无敌/生成', icon: '🎮', needsGame: true },
  { id: 'audit_accessibility', label: '无障碍评估', hint: '对比度/色盲/字幕/键盘', icon: '♿', needsGame: true },
  { id: 'design_progression', label: '设计关卡进度', hint: '难度曲线/Boss 安排', icon: '📈', needsGame: true },
  { id: 'checkpoint_state', label: '检查点存档', hint: '保存/读取运行时状态', icon: '💾', needsGame: true },
  { id: 'generate_game_template', label: '模板创建', hint: '从类型模板快速创建', icon: '🎯' },
  { id: 'analyze_fun_factor', label: '趣味评估', hint: '机制/反馈/进度/重玩', icon: '🎮', needsGame: true },
  { id: 'generate_tutorial', label: '新手教程', hint: '生成引导步骤', icon: '📖', needsGame: true },
];

const themeKeys = [
  { key: 'cyberpunk', label: '赛博朋克' },
  { key: 'retro_pixel', label: '像素复古' },
  { key: 'sakura', label: '樱花' },
  { key: 'arcade', label: '街机' },
  { key: 'sunset', label: '日落' },
  { key: 'ocean', label: '深海' },
  { key: 'forest', label: '森林' },
];

const scenarioKeys = [
  { key: 'space', label: '太空' },
  { key: 'fantasy', label: '魔幻' },
  { key: 'cyber', label: '赛博都市' },
];

export default function CommandPalette({ open, onClose, selectedGameId, sessionId }) {
  const tr = useI18n();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [subPanel, setSubPanel] = useState(null); // null | 'theme' | 'scenario'
  const inputRef = useRef(null);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSubPanel(null);
      setActiveIndex(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = subPanel === 'theme'
      ? themeKeys.map((t) => ({ id: `theme:${t.key}`, label: t.label, hint: '主题', icon: '🎨' }))
      : subPanel === 'scenario'
        ? scenarioKeys.map((s) => ({ id: `scenario:${s.key}`, label: s.label, hint: '场景', icon: '📝' }))
        : QUICK_COMMANDS.filter((c) => !c.needsGame || selectedGameId);
    if (!q) return list;
    return list.filter((c) =>
      (tr(c.label) + tr(c.hint) + c.id).toLowerCase().includes(q)
    );
  }, [query, subPanel, selectedGameId, tr]);

  useEffect(() => setActiveIndex(0), [query, subPanel]);

  const handleSelect = async (cmd) => {
    if (busy) return;
    const id = cmd.id;

    // Theme sub-panel picks a concrete theme value.
    if (id.startsWith('theme:')) {
      setBusy(true);
      try {
        await api.editorAction('apply_style_theme', { gameId: selectedGameId, theme: id.slice(6) }, sessionId);
        events.emit('studio:refresh-game', { gameId: selectedGameId });
      } catch (e) { console.error('操作未完成'); }
      setBusy(false);
      onClose();
      return;
    }
    // Scenario sub-panel picks a concrete scenario type.
    if (id.startsWith('scenario:')) {
      setBusy(true);
      try {
        await api.editorAction('apply_scenario', { gameId: selectedGameId, scenarioType: id.slice(9) }, sessionId);
        events.emit('studio:refresh-game', { gameId: selectedGameId });
      } catch (e) { console.error('操作未完成'); }
      setBusy(false);
      onClose();
      return;
    }

    // Navigation commands that open sub-panels instead of executing.
    if (id === 'apply_style_theme') { setSubPanel('theme'); return; }
    if (id === 'apply_scenario') { setSubPanel('scenario'); return; }

    // Direct tool execution (bypasses planner, shares semantics with chat).
    setBusy(true);
    try {
      const args = selectedGameId ? { gameId: selectedGameId } : {};
      await api.editorAction(id, args, sessionId);
      if (id === 'list_games') events.emit('sidebar:refresh-list', {});
      else if (selectedGameId) events.emit('studio:refresh-game', { gameId: selectedGameId });
    } catch (e) { console.error('操作未完成'); }
    setBusy(false);
    onClose();
  };

  const onKey = (e) => {
    if (e.key === 'Escape') {
      if (subPanel) setSubPanel(null);
      else onClose();
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((i) => Math.min(i + 1, filtered.length - 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((i) => Math.max(i - 1, 0));
    } else if (e.key === 'Enter' && filtered[activeIndex]) {
      e.preventDefault();
      handleSelect(filtered[activeIndex]);
    }
  };

  if (!open) return null;

  return (
    <div className="cmd-overlay" onMouseDown={onClose}>
      <div
        className={`cmd-modal ${subPanel ? 'has-sub' : ''}`}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="cmd-search">
          <span className="cmd-search-icon">⌕</span>
          <input
            ref={inputRef}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder={subPanel ? tr("选择…") : tr("搜索命令…（Cmd+K 打开 / Esc 关闭）")}
            className="cmd-input"
          />
          {subPanel && (
            <button className="cmd-back" onClick={() => setSubPanel(null)}>{tr("← 返回")}</button>
          )}
        </div>

        <div className="cmd-list">
          {filtered.length === 0 && (
            <div className="cmd-empty">{tr("没有匹配的命令")}</div>
          )}
          {filtered.map((cmd, i) => (
            <button
              key={cmd.id}
              className={`cmd-item ${i === activeIndex ? 'active' : ''}`}
              onMouseEnter={() => setActiveIndex(i)}
              onClick={() => handleSelect(cmd)}
            >
              <span className="cmd-icon">{cmd.icon}</span>
              <span className="cmd-label">{tr(cmd.label)}</span>
              <span className="cmd-hint">{tr(cmd.hint)}</span>
              {cmd.needsGame && !selectedGameId && (
                <span className="cmd-disabled">{tr("需选择游戏")}</span>
              )}
            </button>
          ))}
        </div>

        <div className="cmd-footer">
          <span>{tr("↑↓ 选择 · ↵ 执行 · Esc 关闭")}</span>
          {busy && <span className="cmd-busy">{tr("执行中…")}</span>}
        </div>
      </div>
    </div>
  );
}
