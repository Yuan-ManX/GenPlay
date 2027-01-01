import { openingProfiles } from '../../../shared/opening.js';
import OpeningStudy from './OpeningStudy.jsx';
import { useI18n } from '../i18n/Language.jsx';
import { runtimeLabel, toolLabel } from '../../../shared/genplay.js';
import { useState, useRef, useEffect, useCallback } from 'react';
import { api } from '../services/api.js';
import { companionGenres } from '../gameplay/companion.js';
import { supportsTrial } from '../gameplay/trials.js';
import events from '../services/events.js';
import PlayEvidence from './PlayEvidence.jsx';
import CreationPlan from './CreationPlan.jsx';
import {Icon,Mark} from './Icons.jsx';

// Follow-up suggestions based on last tool triggered
const SUGGESTION_MAP = {
  create_game: [
    { label: '🎨 赛博朋克风格', message: '应用赛博朋克主题' },
    { label: '📝 太空剧情', message: '添加太空站关卡剧情' },
    { label: '🗺️ 生成关卡', message: '生成3个程序化关卡' },
    { label: '🚀 直接发布', message: '发布上线' },
  ],
  edit_game: [
    { label: '👀 代码变更', message: '查看代码脚本' },
    { label: '🏃 试玩改动', message: '运行游戏' },
    { label: '🎨 樱花主题', message: '应用樱花主题' },
  ],
  tweak_params: [
    { label: '🏃 试玩数值', message: '运行游戏' },
    { label: '🔁 地狱难度', message: '难度调高到地狱' },
    { label: '⚡ 一键优化', message: '快速迭代优化平衡性' },
  ],
  apply_style_theme: [
    { label: '🏃 试玩效果', message: '运行游戏' },
    { label: '📖 加剧情', message: '应用剧情场景' },
    { label: '🎭 角色设计', message: '设计3个NPC角色' },
  ],
  apply_scenario: [
    { label: '🎨 配主题', message: '应用赛博朋克主题' },
    { label: '🏃 运行', message: '运行游戏' },
    { label: '🎵 配乐资产', message: '生成背景音乐和音效资产' },
  ],
  debug_with_diffs: [
    { label: '🏃 验证修复', message: '运行游戏' },
    { label: '📖 看差异', message: '查看代码脚本' },
  ],
  debug_game: [
    { label: '🛠️ 深度修复', message: '深度调试并自动修复' },
    { label: '🏃 再跑一次', message: '运行游戏' },
  ],
  run_game: [
    { label: '📝 调速度', message: '把玩家速度调到 5.5' },
    { label: '🎨 街机主题', message: '应用街机主题' },
    { label: '⚡ 快速迭代', message: '一键快速迭代优化' },
    { label: '🚀 发布上线', message: '发布上线' },
  ],
  view_code: [
    { label: '🛠️ 检查问题', message: '深度调试游戏' },
    { label: '🎨 深海主题', message: '应用深海主题' },
  ],
  creative_ideate: [
    { label: '🎮 立即创建', message: '创建这个游戏创意' },
    { label: '💡 更多创意', message: '给我3个混搭游戏创意' },
  ],
  procedural_level: [
    { label: '🏃 试玩关卡', message: '运行游戏' },
    { label: '🔁 更多关卡', message: '再生成5个关卡' },
  ],
  generate_asset: [
    { label: '🎵 生成音效', message: '生成音效资产' },
    { label: '🏃 试玩效果', message: '运行游戏' },
  ],
  generate_npc: [
    { label: '💬 继续对话', message: '运行游戏查看NPC对白' },
    { label: '➕ 更多角色', message: '再设计3个NPC' },
  ],
  configure_game_meta: [
    { label: '🏃 验证设置', message: '运行游戏' },
    { label: '🚀 发布', message: '发布上线' },
  ],
  rapid_iterate: [
    { label: '🏃 试玩新版', message: '运行游戏' },
    { label: '🎯 再优化', message: '继续快速迭代优化' },
  ],
  search_asset_library: [
    { label: '📥 安装主题', message: '从资产库安装赛博朋克主题' },
    { label: '🔍 搜索更多', message: '搜索关卡预设资产' },
  ],
  edit_node_graph: [
    { label: '🏃 验证逻辑', message: '运行游戏' },
    { label: '📖 节点脚本', message: '查看代码脚本' },
  ],
  publish_game: [
    { label: '🎯 新建游戏', message: '创建一个新游戏' },
    { label: '🌐 浏览社区', message: '浏览社区探索页面' },
  ],
  list_games: [
    { label: '🎮 创建新游戏', message: '创建一个射击游戏' },
    { label: '💡 创意灵感', message: '给我5个游戏创意' },
  ],
  describe_game: [
    { label: '🎨 改主题', message: '应用樱花主题' },
    { label: '📖 加剧情', message: '应用魔幻剧情' },
  ],
  generate_config: [
    { label: '🏃 试玩', message: '运行游戏' },
    { label: '🎚️ 调参', message: '调参预设困难' },
  ],
  delete_game: [
    { label: '🎯 新建游戏', message: '创建一个射击游戏' },
    { label: '📋 查看列表', message: '列出所有游戏' },
  ],
  save_game: [
    { label: '🏃 试玩保存', message: '运行游戏' },
    { label: '🚀 准备发布', message: '发布上线' },
  ],
  explore_community: [
    { label: '🚀 创建地牢', message: '创建一个roguelike游戏' },
    { label: '💡 生成灵感', message: '给我5个游戏创意' },
  ],
  install_snippet: [
    { label: '🏃 验证逻辑', message: '运行游戏' },
    { label: '📖 查看脚本', message: '查看代码脚本' },
  ],
  update_basic_info: [
    { label: '🏃 试玩新版本', message: '运行游戏' },
    { label: '🎨 换主题', message: '应用赛博朋克主题' },
  ],
  dispatch_crew: [
    { label: '🚀 落地蓝图', message: '落地这个创作团蓝图' },
    { label: '💡 再来一版', message: '创作团重新构思一个roguelike游戏' },
  ],
  remix_game: [
    { label: '🎨 换主题', message: '应用赛博朋克主题' },
    { label: '⚡ 一键优化', message: '快速迭代优化平衡性' },
    { label: '🏃 试玩分支', message: '运行游戏' },
  ],
  edit_config_field: [
    { label: '🏃 试玩数值', message: '运行游戏' },
    { label: '📖 查看配置', message: '查看代码配置' },
  ],
  edit_script: [
    { label: '🏃 验证脚本', message: '运行游戏' },
    { label: '🛠️ 深度调试', message: '深度调试游戏' },
  ],
  manage_npc: [
    { label: '🏃 查看NPC对话', message: '运行游戏' },
    { label: '➕ 更多角色', message: '再添加一个NPC' },
  ],
  manage_asset: [
    { label: '🏃 试玩资产', message: '运行游戏' },
    { label: '🎵 生成音乐', message: '添加一个背景音乐资产' },
  ],
  play_test: [
    { label: '🔧 修复问题', message: '深度调试并自动修复' },
    { label: '⚖️ 调整平衡', message: '快速迭代优化平衡性' },
  ],
  ai_suggest: [
    { label: '🏃 模拟测试', message: '运行模拟测试' },
    { label: '⚡ 快速迭代', message: '快速迭代优化' },
  ],
  manage_achievements: [
    { label: '🏆 更多成就', message: '再添加一个成就' },
    { label: '🏃 验证解锁', message: '运行游戏' },
  ],
  manage_scenes: [
    { label: '🗺️ 更多关卡', message: '再添加一个关卡' },
    { label: '🏃 试玩关卡', message: '运行游戏' },
  ],
  manage_leaderboard: [
    { label: '📊 更多榜单', message: '再添加一个排行榜' },
    { label: '🚀 发布', message: '发布上线' },
  ],
  translate_game: [
    { label: '🌐 更多语言', message: '翻译成日语' },
    { label: '🚀 发布', message: '发布上线' },
  ],
  balance_game: [
    { label: '🏃 验证平衡', message: '运行模拟测试' },
    { label: '⚖️ 再调平衡', message: '平衡到困难难度' },
  ],
  manage_audio: [
    { label: '🔊 添加音效', message: '添加一个射击音效' },
    { label: '🏃 试听效果', message: '运行游戏' },
  ],
  generate_story: [
    { label: '🎨 配主题', message: '应用赛博朋克主题' },
    { label: '🎭 设计角色', message: '设计3个NPC角色' },
  ],
  profile_game: [
    { label: '🔧 优化瓶颈', message: '快速迭代优化性能' },
    { label: '🏃 试玩验证', message: '运行游戏' },
  ],
  lint_scripts: [
    { label: '🛠️ 修复问题', message: '深度调试并自动修复' },
    { label: '🏃 验证脚本', message: '运行游戏' },
  ],
  control_runtime: [
    { label: '⏸️ 暂停游戏', message: '暂停游戏' },
    { label: '⚡ 加速', message: '游戏速度调到2倍' },
  ],
  game_analytics: [
    { label: '🔧 降低流失', message: '快速迭代优化留存' },
    { label: '⚖️ 调平衡', message: '自动平衡难度' },
  ],
  version_history: [
    { label: '📷 新快照', message: '创建一个版本快照' },
    { label: '↩️ 回滚', message: '回滚到上一个版本' },
  ],
  agent_explain: [
    { label: '🧰 工具列表', message: '你有哪些工具' },
    { label: '🎮 继续创作', message: '创建一个射击游戏' },
  ],
  audit_accessibility: [
    { label: '🔧 修复问题', message: '快速迭代优化无障碍' },
    { label: '🏃 试玩验证', message: '运行游戏' },
  ],
  design_progression: [
    { label: '🏃 试玩关卡', message: '运行游戏' },
    { label: '➕ 更多关卡', message: '再设计5关' },
  ],
  checkpoint_state: [
    { label: '💾 新存档', message: '保存游戏进度' },
    { label: '📋 存档列表', message: '查看检查点列表' },
  ],
  generate_game_template: [
    { label: '🚀 射击模板', message: '用射击模板创建游戏' },
    { label: '⚔️ RPG模板', message: '用RPG模板创建游戏' },
  ],
  analyze_fun_factor: [
    { label: '🔧 优化建议', message: '快速迭代优化' },
    { label: '♿ 无障碍', message: '检查无障碍' },
  ],
  generate_tutorial: [
    { label: '🏃 试玩验证', message: '运行游戏' },
    { label: '📖 更多步骤', message: '生成8步教程' },
  ],
};

// Inspiration prompt gallery for empty state
export default function ChatPanel({ selectedGenre, request, onBusy, sessionId, onSessionChange, onGamesChanged, selectedGameId, onSelectGame }) {
  const tr = useI18n();
  const [messages, setMessages] = useState([]);
  const [suggestions, setSuggestions] = useState([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingChange,setPendingChange]=useState('');
  const [direction,setDirection]=useState(null);
  const [notice,setNotice]=useState('');
  const [sending,setSending]=useState(false);
  const [streamTrace, setStreamTrace] = useState([]); // streaming tool log lines
  const [plan, setPlan] = useState(null); // compound plan card (tool list)
  const [livePlan,setLivePlan] = useState(null);
  const latestPlan = messages.findLastIndex(m=>m.meta?.creationPlan);
  const [crewBlueprint, setCrewBlueprint] = useState(null); // dispatch_crew blueprint
  const [crewSpecialists, setCrewSpecialists] = useState(null); // specialist breakdown
  const [remixInfo, setRemixInfo] = useState(null); // remix_game source info
  const scrollRef = useRef(null);
  const activeRequest = useRef(null);
  useEffect(() => {
    // Release the request on a real unmount, including navigation to a share page.
    const anchor = scrollRef.current;
    return () => queueMicrotask(()=>{if(!anchor?.isConnected) activeRequest.current?.abort();});
  }, []);

  useEffect(() => {
    if (scrollRef.current) {
      const box = scrollRef.current;
      box.scrollTop = box.scrollHeight;
      if (messages.at(-1)?.meta?.creationPlan && !loading) {
        const controls = box.querySelector('.gp-plan-actions');
        if (controls) {
          const offset = controls.getBoundingClientRect().bottom - box.getBoundingClientRect().bottom;
          box.scrollTop += offset + 32;
        }
      }
    }
  }, [messages, suggestions, streamTrace, plan, crewBlueprint, livePlan, loading]);

  // Allow other components (e.g. StudioPanel AI-suggest chips) to send a
  // message into the chat by emitting 'chat:send'.
  useEffect(() => {
    const off = events.on('chat:send', ({ message,display,planEdit }) => {
      if (message) send(message,undefined,display,planEdit);
    });
    return off;
  }, [selectedGameId, sessionId]);

  // Pre-fill input when user has a selected game but no ID in message text
  const buildMessageFor = (raw) => {
    const text = String(raw || '');
    if (selectedGameId && !/game[:\s#_-]|\s#\w/i.test(text) && needsGameId(text)) {
      return `${text} game#${selectedGameId}`;
    }
    return text;
  };

  async function adjust() {
    const run=activeRequest.current;
    const message=input.trim();
    if (!direction || !run || !message || message.length>1500 || run.sending) return;
    setSending(true);
    run.sending=true;
    try {
      // The stream confirms receipt and consumption. Do not echo the POST
      // response into the transcript or replay an ambiguous submission.
      await api.steer(direction.sessionId,direction.turnId,message);
    } catch {
      if (activeRequest.current===run) setNotice('未确认收到调整，请检查当前进度。');
    } finally {
      if (activeRequest.current===run) setSending(false);
      run.sending=false;
    }
  }

  const send = async (rawText, planId, display = rawText, planEdit) => {
    const text = buildMessageFor(rawText);
    if (!text.trim() || activeRequest.current) return;
    const controller = new AbortController();
    activeRequest.current = controller;
    controller.unread=[];
    let streamSession=sessionId;
    setNotice('');
    setDirection(null);
    setMessages((m) => [...m, { role: 'user', content: display }]);
    setInput('');
    setSuggestions([]);
    setStreamTrace([]);
    setPlan(null);
    setLivePlan(null);
    setCrewBlueprint(null);
    setCrewSpecialists(null);
    setRemixInfo(null);
    setLoading(true);

    // Track tool indices so tool_end can update the matching trace line.
    let traceIdx = 0;

    try {
      const res = await api.chatStream(text, sessionId, {
        signal: controller.signal, selectedGameId, planId, planEdit,
        onEvent: (evt) => {
          const { type, data } = evt;
          if (type === 'hello' && data?.sessionId) {
            streamSession=data.sessionId;
            if (!sessionId) onSessionChange(data.sessionId);
          } else if (type==='direction_open') {
            setDirection({sessionId:streamSession,turnId:data.turnId});
            setNotice('可随时补充要求，当前操作会先完成。');
          } else if (type==='direction_queued') {
            controller.unread.push(data.message);
            setPendingChange(data.message);
            setInput(value=>value.trim()===data.message ? '' : value);
            setNotice('调整已排队，等待当前操作完成。');
          } else if (type==='direction_read') {
            controller.unread.splice(0,data.changes.length);
            setPendingChange(controller.unread.at(-1) || '');
            setPlan(null);
            setMessages(prev=>[...(prev.at(-1)?._streaming ? prev.slice(0,-1) : prev),
              ...data.changes.map(content=>({role:'user',content,meta:{direction:true}}))]);
            setNotice(data.skipped ? '已读取调整，跳过旧步骤。' : '已读取调整，正在继续创作。');
            if (!data.remaining) setDirection(null);
          } else if (type==='direction_closed') {
            setDirection(null);
          } else if (type === 'creation_plan' && data?.plan) {
            setLivePlan(data.plan);
          } else if (type === 'plan' && data?.tools?.length) {
            setPlan({ tools: data.tools });
          } else if (type === 'tool_start' && data?.tool) {
            const i = traceIdx++;
            setStreamTrace((prev) => [...prev, {
              idx: i, tool: data.tool, ok: null, status: 'run',
              message: data.args ? _shortArgs(data.args) : '',
            }]);
          } else if (type==='tool_progress' && data?.tool) {
            const stage={campaign:'Agent 试跑',variants:'试算参数',replays:'核对回放',validation:'复测',rooms:'试走房间',patrols:'复测巡逻路线',courses:'试跑候选赛道'}[data.stage];
            if (stage) setStreamTrace(prev=>prev.map(line=>line.tool===data.tool && line.status==='run'
              ? {...line,message:tr(stage)+' '+data.completed+'/'+data.total} : line));
          } else if (type === 'tool_end' && data?.tool) {
            setStreamTrace((prev) => {
              // Update the latest matching 'run' line for this tool.
              for (let j = prev.length - 1; j >= 0; j--) {
                if (prev[j].tool === data.tool && prev[j].status === 'run') {
                  const next = [...prev];
                  next[j] = { ...next[j], ok: data.ok, status: data.ok ? 'ok' : 'bad', message: data.summary || next[j].message };
                  return next;
                }
              }
              return prev;
            });
          } else if (type === 'reply_token' && data?.chunk) {
            // Incremental token streaming: append to the in-progress assistant bubble.
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last?.role === 'assistant' && last._streaming) {
                return [...prev.slice(0, -1), { ...last, content: (last.content || '') + data.chunk }];
              }
              return [...prev, { role: 'assistant', content: data.chunk, _streaming: true }];
            });
          } else if (type === 'reply' && data?.reply) {
            // Final consolidated reply replaces any streamed partial.
            setMessages((prev) => {
              const last = prev[prev.length - 1];
              if (last?.role === 'assistant' && last._streaming) {
                return [...prev.slice(0, -1), { role: 'assistant', content: data.reply, _streaming: false }];
              }
              return [...prev, { role: 'assistant', content: data.reply, _streaming: false }];
            });
          }
        },
      });

      if (!sessionId && res.sessionId) onSessionChange(res.sessionId);

      // Both done and result may contain the same actions. Apply them exactly once.
      dispatchEditorActions(res.editorActions || [], res.currentGameId, onSelectGame);
      if (res.blueprint) setCrewBlueprint(res.blueprint);
      if (res.specialists) setCrewSpecialists(res.specialists);
      if (res.remixOf) setRemixInfo({ remixOf: res.remixOf, sourceTitle: res.remixSourceTitle });
      if (res.creationPlan) {
        setSuggestions(res.creationPlan.status === 'completed'
          ? [{label:'回顾上次创作',message:'回顾上次创作'}] : []);
      } else setSuggestions(res.suggestions?.length ? res.suggestions.slice(0, 6).map(s => ({
        label: `${_suggestIcon(s.category)} ${s.text.slice(0, 18)}`, message: s.followUp,
      })) : buildSuggestions(res.toolResults || []));

      // Ensure the assistant message is present (covers fallback + no 'reply' event).
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        const meta = {
          intent: res.intent, runtime: res.runtime, checks:res.checks, opening:res.opening, creationPlan:res.creationPlan,
          toolTrace: res.toolResults?.map?.((t) => ({ tool: t.tool, ok: t.result.ok })),
          currentGameId: res.currentGameId,
        };
        if (res.blueprint) meta.blueprint = res.blueprint;
        if (res.specialists) meta.specialists = res.specialists;
        if (res.remixOf) meta.remix = { remixOf: res.remixOf, sourceTitle: res.remixSourceTitle };
        if (last?.role === 'assistant') {
          return [...prev.slice(0, -1), { role: 'assistant', content: res.reply || last.content, meta }];
        }
        return [...prev, { role: 'assistant', content: res.reply || '', meta }];
      });
      if (res.intent?.name !== 'chat' && !res.editorActions?.some(a =>
        ['sidebar:refresh-list', 'studio:refresh-game', 'studio:select-game'].includes(a.type))) onGamesChanged?.();
    } catch (err) {
      if (controller.signal.aborted) {
        setSuggestions([{label:"查看计划",message:"查看计划"}]);
        onGamesChanged?.();
        setMessages(prev => [...(prev.at(-1)?._streaming ? prev.slice(0, -1) : prev),
          { role: 'assistant', content: tr("已停止等待。已执行的操作会保留，请检查作品状态。") }]);
        setStreamTrace([]);
        return;
      }
      setMessages((prev) => {
        const last = prev[prev.length - 1];
        if (last?._streaming) return [...prev.slice(0, -1), { role: 'assistant', content: `⚠️ ${err.message}` }];
        return [...prev, { role: 'assistant', content: `⚠️ ${err.message}` }];
      });
      setStreamTrace([{ idx: 0, tool: 'error', ok: false, status: 'bad', message: err.message }]);
    } finally {
      setPendingChange('');
      if (controller.unread.length) {
        setInput(value=>[...controller.unread,value].filter(Boolean).join('\n'));
        setNotice('未处理的调整已放回输入框。');
      } else setNotice('');
      setDirection(null);
      setSending(false);
      activeRequest.current = null;
      setLoading(false);
      setPlan(null);
      setLivePlan(null);

    }
  };

  // Load a past session from the history sidebar: fetch full message list
  // and restore it into the chat view so the user can continue the thread.
  const loadSession = useCallback(async (sid) => {
    if (!sid || activeRequest.current) return;
    try {
      const data = await api.getSession(sid);
      if (handled.current?.sid !== sid || activeRequest.current) return;
      if (data?.ok && data.session) {
        const msgs = (data.session.messages || []).map((m) => ({
          role: m.role,
          content: m.content,
          meta: m.meta,
        }));
        setMessages(msgs);
        setSuggestions([]);
        setStreamTrace([]);
        setPlan(null);
        setCrewBlueprint(null);
        setCrewSpecialists(null);
        setRemixInfo(null);
        onSessionChange(sid);
        if (data.session.currentGameId) onSelectGame?.(data.session.currentGameId);
      }
    } catch (err) {
      console.error('Failed to load session');
    }
  }, [onSessionChange,onSelectGame]);

  const handled=useRef(null);
  useEffect(()=>{
    if(!request || request===handled.current) return;
    handled.current=request;
    setMessages([]);setInput('');setStreamTrace([]);setSuggestions([]);
    setPlan(null);setCrewBlueprint(null);setCrewSpecialists(null);setRemixInfo(null);
    if(request.sid) loadSession(request.sid);
    if(request.message) send(request.message, undefined, request.display);
  },[request]);

  useEffect(()=>{onBusy(loading);},[loading,onBusy]);
  const quickLabels = ['太空射击','创作织境','创意灵感','规划一款游戏','潮门灵蛇','星炉弹球'];
  const prompts = selectedGameId
    ? ['自动试玩 5 秒','对比三种手感','回顾上次创作',Object.hasOwn(openingProfiles,selectedGenre)?'优化开局':'给我改进建议']
    : ['创建一个射击游戏','创建织境「星灯渡口」，晚霞，风铃，点亮获得护盾','给我5个游戏创意','创作计划：创建一个射击游戏，然后自动试玩 5 秒',
      '创建潮门灵蛇，种子 4399','创建星炉弹球，种子 4399'];

  return (
    <div className="chat-panel">
      <header className="panel-header">
        <div className="panel-title-row"><Icon name="create"/><h2>{tr("创作助手")}</h2></div>
        <span className="gp-status">{loading?tr("创作中"):tr("就绪")}</span>
      </header>
      <div className="chat-messages" ref={scrollRef}>
        {messages.length === 0 && (
          <div className="chat-empty">
            <Mark/><p>{selectedGameId?tr("下一步，想怎么改？"):tr("第一局，你想玩什么？")}</p>
            <div className="quick-prompts">
              {prompts.map((prompt,i)=><button className="chip" key={prompt} onClick={()=>send(prompt, undefined, tr(selectedGameId?prompt:quickLabels[i]))}>
                <Icon name={['game','wand','create','plan','sprout','compass'][i]} size={16}/>
                {tr(selectedGameId?prompt:quickLabels[i])}
              </button>)}
            </div>
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`msg ${m.role}`}>
            <div className="msg-avatar" aria-hidden>
              {m.role === 'user' ? tr("我") : 'G'}
            </div>
            <div className="msg-body">
              <div className="msg-bubble">{m.role==='assistant' && (m.meta?.opening || m.meta?.creationPlan || m.meta?.intent?.name==='creation_plan') ? tr(m.content) : m.content}</div>
              {m.meta?.opening && <OpeningStudy study={m.meta.opening}/>}
              {m.meta?.creationPlan && <CreationPlan sessionId={sessionId} plan={m.meta.creationPlan} current={i===latestPlan && !livePlan}
                send={loading ? null : send} selectedGameId={selectedGameId} onSelectGame={onSelectGame} />}
              {m.meta?.checks?.map(check => <PlayEvidence key={check.id} check={check}
                onPlanChange={!loading && i===messages.length-1 && check.id===selectedGameId &&
                  (latestPlan<0 || ['completed','cancelled'].includes(messages[latestPlan].meta.creationPlan.status))
                  ? ()=>send('先规划试跑建议',undefined,tr('预览建议分支')) : undefined}/>)}
              {m.meta?.remix && <RemixBadge remix={m.meta.remix} />}
              {m.meta?.blueprint && <CrewBlueprintCard blueprint={m.meta.blueprint} specialists={m.meta.specialists} onApply={() => send('落地这个创作团蓝图')} />}
              {m.meta?.toolTrace?.length > 0 && (
                <div className="msg-trace">
                  {m.meta.runtime && <span className="trace-tag">{tr(runtimeLabel(m.meta.runtime))}</span>}
                  {m.meta.toolTrace.map((t, ti) => (
                    <span key={ti} className={`trace-tag ${t.ok ? 'ok' : 'bad'}`}>
                      {t.ok ? '✓' : '✗'} {tr(toolLabel(t.tool))}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        ))}
        {loading && (
          <div className="msg assistant">
            <div className="msg-avatar" aria-hidden>G</div>
            <div className="msg-body">
              <div className="msg-bubble typing">
                <span className="dots">
                  <span /><span /><span />
                </span>
                <span className="typing-text">{tr("思考规划中…")}</span>
              </div>
              {livePlan && <CreationPlan plan={livePlan} live />}
              {!livePlan && plan?.tools?.length > 0 && (
                <div className="plan-card bounce-in">
                  <div className="plan-card-title">{tr("📋 执行计划")}</div>
                  <div className="plan-card-tools">
                    {plan.tools.map((t, i) => (
                      <span key={i} className="plan-step">{i + 1}. {tr(toolLabel(t))}</span>
                    ))}
                  </div>
                </div>
              )}
              {streamTrace.length > 0 && (
                <div className="tool-stream">
                  {streamTrace.map((l, i) => (
                    <div key={i} className="tool-stream-line">
                      <span className={`ts-${l.status}`}>
                        {l.status === 'ok' ? '✓' : l.status === 'bad' ? '✗' : '⚙'}
                      </span>
                      <span className="ts-tag">{tr(toolLabel(l.tool))}</span>
                      <span>{l.message}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {suggestions.length > 0 && (
        <div className="suggestions">
          <span className="suggestions-label">{tr("建议操作：")}</span>
          {suggestions.map((s, i) => (
            <button
              key={i}
              className="chip suggest-chip bounce-in"
              style={{ animationDelay: `${i * 40}ms` }}
              onClick={() => send(s.message, undefined, tr(s.label))}
            >
              {tr(s.label)}
            </button>
          ))}
        </div>
      )}

      {notice && <div className="gp-direction-status" role="status">
        {pendingChange && <strong>{pendingChange}</strong>}
        <span aria-hidden="true">↳</span> {tr(direction && input.trim().length>1500 ? '单次补充最多 1500 字。' : notice)}
      </div>}
      <div className="chat-input-row">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (loading) adjust(); else send(input); } }}
          aria-label={tr("游戏创作指令")}
          placeholder={tr(direction?'补充玩法或调整创作方向…':'先规划创建射击游戏，然后自动试玩 5 秒')}
          rows={2}
        />
        {direction && <button type="button" className="gp-direction-send" disabled={!input.trim() || input.trim().length>1500 || sending}
          aria-label={tr('补充要求')} title={tr('补充要求')} onClick={adjust}><Icon name="up" size={20}/></button>}
        <button aria-label={loading?tr("停止"):tr("发送")} className={direction?"gp-stop-turn":"btn-primary"} onClick={() => loading ? activeRequest.current?.abort() : send(input)}>
          {loading ? (direction ? <span aria-hidden="true">■</span> : tr("停止")) : <Icon name="up" size={21}/>}
        </button>
      </div>
    </div>
  );
}

// ---------- Rich content cards ----------

/**
 * CrewBlueprintCard - Visualizes the multi-agent specialist crew's blueprint.
 * Shows each specialist's contribution, the merged blueprint score, and a
 * one-click "apply blueprint" button that dispatches the auto-apply path.
 */
function CrewBlueprintCard({ blueprint, specialists, onApply }) {
  const tr = useI18n();
  if (!blueprint) return null;
  const score = blueprint.critique?.score;
  const specialistList = Array.isArray(specialists) ? specialists : [];
  const ROLE_ICONS = {
    NarrativeArchitect: '📖',
    VisualDirector: '🎨',
    MechanicsEngineer: '⚙️',
    QualityCritic: '🔍',
  };
  return (
    <div className="crew-card bounce-in">
      <div className="crew-card-head">
        <span className="crew-ic">🎭</span>
        <div className="crew-head-text">
          <div className="crew-title">{blueprint.title || tr("创作团蓝图")}</div>
          <div className="crew-genre">{blueprint.genre || ''}</div>
        </div>
        {score != null && (
          <span className={`crew-score ${score >= 0.8 ? 'high' : score >= 0.6 ? 'mid' : 'low'}`}>
            {score.toFixed(2)}
          </span>
        )}
      </div>
      {specialistList.length > 0 && (
        <div className="crew-specialists">
          {specialistList.filter((s) => s.ok).map((s, i) => (
            <div key={i} className="crew-specialist">
              <span className="sp-ic">{ROLE_ICONS[s.role] || '◆'}</span>
              <div className="sp-body">
                <div className="sp-role">{s.role}</div>
                <div className="sp-summary">{s.summary}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="crew-card-foot">
        {blueprint.narrative?.scenarioKey && <span className="crew-tag">📖 {blueprint.narrative.scenarioKey}</span>}
        {blueprint.visual?.themeKey && <span className="crew-tag">🎨 {blueprint.visual.themeKey}</span>}
        {blueprint.mechanics?.summary && <span className="crew-tag">⚙️ {blueprint.mechanics.summary.slice(0, 40)}</span>}
        {onApply && <button className="btn-primary btn-sm" onClick={onApply}>{tr("🚀 落地蓝图")}</button>}
      </div>
    </div>
  );
}

/**
 * RemixBadge - Shows the source game when a remix was created.
 */
function RemixBadge({ remix }) {
  const tr = useI18n();
  if (!remix?.remixOf) return null;
  return (
    <div className="remix-badge">
      {tr("🔄 复刻自「")}{remix.sourceTitle || remix.remixOf}」
    </div>
  );
}

function dispatchEditorActions(actions, currentGameId, onSelectGame) {
  if (!actions || !actions.length) return;
  for (const action of actions) {
    switch (action.type) {
      case 'studio:select-game':
        onSelectGame?.(action.payload?.gameId);
        events.emit('studio:select-game', action.payload || {});
        break;
      case 'sidebar:refresh-list':
        events.emit('sidebar:refresh-list', action.payload || {});
        break;
      case 'studio:refresh-game':
        events.emit('studio:refresh-game', action.payload || {});
        break;
      case 'studio:patch-config':
        events.emit('studio:patch-config', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:set-theme':
        events.emit('studio:set-theme', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:set-scenario':
        events.emit('studio:set-scenario', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:focus-code':
        events.emit('studio:focus-code', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:apply-diff':
        events.emit('studio:apply-diff', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:set-meta':
        events.emit('studio:set-meta', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:add-asset':
        events.emit('studio:add-asset', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:add-npc':
        events.emit('studio:add-npc', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:update-nodes':
        events.emit('studio:update-nodes', { gameId: action.gameId || currentGameId, payload: action.payload });
        break;
      case 'studio:crew-blueprint':
        events.emit('studio:crew-blueprint', { gameId: currentGameId, payload: action.payload });
        break;
      case 'studio:explore-published':
        events.emit('studio:explore-published', { gameId: currentGameId, payload: action.payload });
        break;
      default:
        events.emit(action.type, {
          gameId: action.gameId || currentGameId,
          payload: action.payload,
          ...action,
        });
    }
  }
}

function buildSuggestions(toolResults) {
  if (!toolResults?.length) return [];
  const out = [];
  const seen = new Set();
  const created = toolResults.findLast(t => ['create_game', 'generate_game_template', 'remix_game'].includes(t.tool) && t.result?.ok);
  if (created?.result?.game?.genre==='adventure') out.push({label:'双相遗迹',message:'设计双相遗迹'});
  if (companionGenres.includes(created?.result?.game?.genre)) {
    out.push({label:'动态伙伴',message:'动态伙伴'});
  }
  if (supportsTrial(created?.result?.game?.genre)) {
    out.push({ label:'优化开局',message:'优化开局' }, { label: '录一局', message: '录一局' }, { label: '一局三变', message: '一局三变' });
  }
  for (let i = toolResults.length - 1; i >= 0 && out.length < 4; i--) {
    const last = toolResults[i];
    const arr = SUGGESTION_MAP[last.tool] || [];
    for (const s of arr) {
      if (!seen.has(s.message)) {
        seen.add(s.message);
        out.push(s);
        if (out.length >= 4) break;
      }
    }
  }
  return out;
}

function needsGameId(text) {
  const t = String(text || '').toLowerCase();
  return /(修改|编辑|改|调参|调试|排错|bug|运行|试玩|test|run|发布|上线|publish|deploy|详情|describe|代码|脚本|config|参数|主题|风格|剧情|场景|修复|diff|关卡|资产|npc|角色|成就|多人|节点|逻辑|快速迭代|优化)/i.test(t)
    && !/创建|生成|列出|list|有哪些|你能|帮助|你好|hi|hello|谢谢|创意|灵感|混搭/i.test(t);
}

// Category icon for ai_suggest chips.
function _suggestIcon(category) {
  switch (category) {
    case 'balance': return '⚖️';
    case 'content': return '📦';
    case 'polish': return '✨';
    case 'accessibility': return '♿';
    default: return '💡';
  }
}

// Compact one-line preview of tool args for the streaming trace.
function _shortArgs(args = {}) {
  const entries = Object.entries(args).filter(([k]) => k !== 'gameId');
  if (!entries.length) return '';
  return entries.slice(0, 3).map(([k, v]) => {
    let val = typeof v === 'string' ? v : JSON.stringify(v);
    if (val.length > 24) val = val.slice(0, 22) + '…';
    return `${k}=${val}`;
  }).join(' ');
}
