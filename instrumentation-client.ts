import { initBotId } from 'botid/client/core';

// Runs before hydration so every browser write carries a BotID challenge.
// Keep the level in sync with the server checks. Basic is the free tier.
initBotId({
  protect: [
    { path: '/api/board/pipeline/edits', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/board/pipeline', method: 'PATCH', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/board/opportunities', method: 'PATCH', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/reminders', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/reminders', method: 'PATCH', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/session', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/messages', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/attachments', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/attachments', method: 'DELETE', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/runtime', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/studio', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/review', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/board', method: 'POST', advancedOptions: { checkLevel: 'basic' } },
    { path: '/api/board', method: 'PATCH', advancedOptions: { checkLevel: 'basic' } },
  ],
});
