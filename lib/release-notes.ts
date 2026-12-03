// User-facing notes for the named release. Routine fixes do not advance the
// version automatically; update availability is owned by release.mjs.
export const releaseNotes={
 date:'2026-12-03',
 dateLabel:'3 December 2026',
 items:[
  {title:'Compact agent headers',text:'Collapse the extra header controls in any agent chat. Pipeline Chat and Tracker share your saved preference, including the queue. Pending changes are marked on account rows and re-sort into their requested stage; confirmed source facts remain visible until verification.'},
  {title:'Edit your pipeline',text:'Change a stage or add a company from Pipeline Ryan’s tracker. Network updates the Contact Map and verifies the result before HQ marks it applied. Requests wait for your connected Mac; the shared Sales Pipeline stays unchanged. Sort, filter, hide and restore accounts in HQ.'},
  {title:'Refresh without signing in again',text:'Use Refresh HQ in the dock or Settings to reload saved live data while keeping your sign-in, chat and drafts. A normal browser reload still locks the office. This does not load a new site version.'},
  {title:'Pipeline Ryan',text:'Your existing Proposal agent now covers the commercial pipeline as well. Open Chat or Pipeline tracker for a source-backed account grid: proposals, quotations, invoices and next actions, with unknown amounts and source check times made explicit. Chat history and Proposal Studio stay available.'},
  {title:'Glass controls that stay out of the way',text:'Collapse the sidebar beside the workspace name, or drag its bottom edge taller. Your layout stays saved, including while chatting. The clock shows time and timezone; hover, focus or tap it for options. Panels share the translucent glass finish.'},
  {title:'A clearer daily board',text:'A crisp clock supports Singapore or automatic device time. Use the left-side Calendar, Active deals and Tasks shortcuts. Add, edit or remove deals on this board; manual changes survive Manager snapshots. Dated Manager tasks keep your Done status and edits. Calendar scheduling remains in Singapore time.'},
  {title:'A cosier HQ',text:'A fullscreen office with four desks downstairs and two upstairs. Manager’s glass suite is on the left, with Jenn by the fireplace; Research stays beside Designer. Day and night have matching window light.'},
  {title:'Opportunities on the blackboard',text:'Browse the dated Manager opportunity snapshot and your own additions. Star priorities and flag items for your attention; tags stay on this board and do not send or schedule anything.'},
  {title:'Workspace preview',text:'The HQ menu now includes a clearly labelled New Workspace preview. Your current office stays selected; workspace creation is coming later.'},
  {title:'Research Ryan',text:'Open your existing Research chat beside Designer, with a white lab coat and the same saved chat history.'},
  {title:'Low usage',text:'Slow idle browser checks independently of your saved animation setting. Check and control the runtime on your paired Mac; saved and applied states are shown separately. Source automation schedules remain read-only.'},
  {title:'Calendar catch-up',text:'The board refreshes while HQ is open and catches up when you return. Source checks are scheduled daily at 00:00, 08:00, 12:00, 15:00 and 18:00 Singapore time. The board shows the actual last read and flags overdue updates.'},
  {title:'Images for Designer',text:'Attach, drop or paste up to four images into Designer chat, then open them again from your history.'},
  {title:'Jenn reminders',text:'Save exact-time reminders in Singapore time. They appear while HQ is open; overdue reminders remain available when you return.'},
  {title:'Email follow-ups',text:'See scheduled follow-ups, availability reviews and undated holds on the board. Done acknowledges the board only—it does not send or cancel an email.'},
 ],
} as const;

// Canonical public roadmap: pangeaagents/docs/DEVLOG.md at 5d6585239830993097cf78989f098bc825d65504.
export const roadmapNotes={
 title:'Planned — after the pause',
 introduction:'tethr development is paused while we prioritise efficiency. These directions are planned or exploratory, not shipped features.',
 items:[
  {title:'Playful mascots',text:'Use connected creative tools for more expressive mascots.'},
  {title:'Consistent characters',text:'Create baseline character models for the public Agent HQ.'},
  {title:'Cloud runtime exploration',text:'Explore cloud sandboxes for persistent agent runtime.'},
  {title:'Executable workflows',text:'Develop workflows that carry out the connections shown in the editor.'},
  {title:'Broader low-usage controls',text:'Build on the browser and paired-Mac controls already in Ryan HQ, extending efficiency controls across private HQ and the public app.'},
 ],
} as const;
