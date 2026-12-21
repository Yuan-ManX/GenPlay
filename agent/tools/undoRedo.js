/**
 * undo_redo - Revert or reapply the last game modification.
 * Actions:
 *   undo    - pop the last snapshot, restore game state, push current to future
 *   redo    - pop from future, restore game state, push current to past
 *   peek    - return undo/redo availability without changing state
 *   history - return full past/future timeline for UI display
 *
 * The orchestrator pushes snapshots automatically before modifying tools run,
 * so the user simply says "撤销" or "重做" and this tool does the rest.
 */

export function undoRedoTool({ gameService, undoManager }) {
  return {
    name: 'undo_redo',
    description: 'Undo or redo the last game modification. Supports undo, redo, peek (check availability), and history (full timeline). Snapshots are captured automatically before each modifying action.',
    parameters: {
      type: 'object',
      properties: {
        gameId: { type: 'string', description: 'Target game id' },
        action: { type: 'string', description: 'undo | redo | peek | history (default: undo)' },
      },
      required: ['gameId'],
    },
    async execute({ gameId, action, sessionId }) {
      if (!gameService) return { ok: false, error: 'Game service not ready' };
      if (!gameId) return { ok: false, error: 'gameId is required' };
      if (!undoManager) return { ok: false, error: 'Undo manager not initialized' };

      const act = (action || 'undo').toLowerCase();
      const game = await gameService.getById(gameId);
      if (!game) return { ok: false, error: `Game not found: ${gameId}` };

      if (act === 'peek') {
        const status = undoManager.peek(gameId);
        return {
          ok: true,
          status,
          summary: `可撤销 ${status.pastCount} 步，可重做 ${status.futureCount} 步`,
          editorActions: [{ type: 'studio:undo-status', gameId, payload: status }],
        };
      }

      if (act === 'history') {
        const hist = undoManager.history(gameId);
        return {
          ok: true,
          history: hist,
          summary: `历史记录：${hist.past.length} 步可撤销，${hist.future.length} 步可重做`,
          editorActions: [{ type: 'studio:undo-history', gameId, payload: hist }],
        };
      }

      if (act === 'undo' || act === 'redo') {
        const undo = act === 'undo';
        const snapshot = undoManager[act](gameId);
        const label = undo ? '撤销' : '重做';
        if (!snapshot) return { ok:false, error:'没有可' + label + '的操作' };
        const { __label, __action, __ts, ...restore } = snapshot;
        const current = { ...structuredClone(game), __label, __action, __ts };
        let restored;
        try {
          restored = await gameService.update(gameId,{ ...restore, _configReplace:true });
          if (!restored) throw new Error('未能恢复作品');
        } catch (err) {
          if (undo) undoManager.pushPast(gameId,snapshot);
          else undoManager.pushFuture(gameId,snapshot);
          throw err;
        }
        if (undo) undoManager.pushFuture(gameId,current);
        else undoManager.pushPast(gameId,current);
        return {
          ok:true, game:restored, restored:true, label:__label || '上一操作',
          summary:'已' + label + '「' + (__label || '上一操作') + '」',
          editorActions:[
            { type:'studio:refresh-game', gameId, payload:{ gameId, restored } },
            { type:'studio:undo-status', gameId, payload:undoManager.peek(gameId) },
          ],
        };
      }

      return { ok: false, error: `Unknown action: ${act}. Use undo | redo | peek | history` };
    },
  };
}
