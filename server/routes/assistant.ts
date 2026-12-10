import { Router } from 'express';
import { db } from '../db/database.js';
import { requireAuth, type AuthRequest } from '../middleware/auth.js';
import { upload } from '../middleware/upload.js';
import { processAssistantTurn } from '../services/agentService.js';

const router = Router();

// List user's assistant conversations
router.get('/conversations', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const rows = db
    .prepare('SELECT id, title, updated_at, created_at FROM conversations WHERE user_id = ? ORDER BY updated_at DESC LIMIT 20')
    .all(u.id);
  res.json({ conversations: rows });
});

// Get messages of a conversation
router.get('/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  const row = db
    .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
    .get(String(req.params.id), u.id) as unknown as Record<string, unknown> | undefined;
  if (!row) {
    res.status(404).json({ error: 'Conversation not found' });
    return;
  }
  res.json({
    conversation: {
      id: row.id,
      title: row.title,
      messages: JSON.parse(String(row.messages || '[]')),
      updated_at: row.updated_at,
    },
  });
});

// Send message (text and/or image, or confirmation action) to RECLAIM AI ASSISTANT
router.post('/message', requireAuth, upload.single('image'), async (req: AuthRequest, res) => {
  try {
    const u = req.user!;
    const conversationId = req.body?.conversationId ? String(req.body.conversationId) : '';
    const message = String(req.body?.message || '').trim();
    const file = req.file;
    let confirmAction: { action: string; payload: Record<string, unknown> } | undefined;

    if (req.body?.confirmAction) {
      try {
        confirmAction =
          typeof req.body.confirmAction === 'string'
            ? JSON.parse(req.body.confirmAction)
            : req.body.confirmAction;
      } catch {
        // ignore invalid JSON
      }
    }

    if (!message && !file && !confirmAction) {
      res.status(400).json({ error: 'Please type a message or attach an image' });
      return;
    }
    if (message.length > 2000) {
      res.status(400).json({ error: 'Message must be 2000 characters or fewer' });
      return;
    }

    const now = new Date().toISOString();
    let convoId = conversationId;
    let history: Array<Record<string, unknown>> = [];

    if (convoId) {
      const existing = db
        .prepare('SELECT * FROM conversations WHERE id = ? AND user_id = ?')
        .get(convoId, u.id) as unknown as { id: string; messages: string } | undefined;
      if (existing) {
        history = JSON.parse(existing.messages || '[]');
      } else {
        convoId = '';
      }
    }

    if (!convoId) {
      convoId = `cnv_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const title = (message || 'Photo Recovery Search').slice(0, 48);
      db.prepare(
        `INSERT INTO conversations (id, user_id, title, messages, created_at, updated_at)
         VALUES (?, ?, ?, '[]', ?, ?)`
      ).run(convoId, u.id, title, now, now);
    }

    const priorTurns = history
      .filter((m) => m.role === 'user' || m.role === 'assistant')
      .map((m) => ({
        role: m.role as 'user' | 'assistant',
        content: String(m.content || ''),
      }));

    const userMsg = {
      id: `m_${Date.now()}_u`,
      role: 'user',
      content: message || (confirmAction ? `Confirmed: ${confirmAction.action.replace(/_/g, ' ')}` : 'Uploaded item photo for analysis'),
      imageUrl: file ? `/uploads/${file.filename}` : null,
      createdAt: now,
    };
    history.push(userMsg);

    const agentReply = await processAssistantTurn({
      user: u,
      message: message || 'Analyze uploaded image',
      history: priorTurns,
      uploadedFilePath: file ? file.path : null,
      uploadedFileName: file?.originalname,
      uploadedImageUrl: file ? `/uploads/${file.filename}` : null,
      confirmAction,
    });

    const assistantMsg = {
      id: `m_${Date.now()}_a`,
      role: 'assistant',
      content: agentReply.content,
      toolCalls: agentReply.toolCalls,
      matches: agentReply.matches,
      reports: agentReply.reports,
      suggestedActions: agentReply.suggestedActions,
      pendingConfirmation: agentReply.pendingConfirmation,
      createdAt: new Date().toISOString(),
    };
    history.push(assistantMsg);

    db.prepare('UPDATE conversations SET messages = ?, updated_at = ? WHERE id = ?').run(
      JSON.stringify(history),
      new Date().toISOString(),
      convoId
    );

    res.json({
      conversationId: convoId,
      userMessage: userMsg,
      assistantMessage: assistantMsg,
    });
  } catch {
    res.status(500).json({ error: 'Assistant could not process your request right now' });
  }
});

router.delete('/conversations/:id', requireAuth, (req: AuthRequest, res) => {
  const u = req.user!;
  db.prepare('DELETE FROM conversations WHERE id = ? AND user_id = ?').run(String(req.params.id), u.id);
  res.json({ ok: true });
});

export default router;
