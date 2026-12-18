// Preview site (เว็บทดลอง, 18 Dec 2026): stands in for supabase-js. No network at all: reads give sample answers,
// every write answers with an error the app shows as a toast, so nothing real can change.
(function () {
  const NO = { message: 'โหมดทดลอง: ไม่ได้บันทึกจริง' };
  const WRITE = new Set(['insert', 'update', 'upsert', 'delete']);
  // RPCs that change data (the rest are reads and answer empty / sample data)
  const RPC_WRITE = /(save|set|action|delete|update|send|mark|clear|import|approve|answer|submit|issue|close|open|review|restore|rename|ping|push|subscribe|pair|retake|ack|follow|vital|cancel|claim|link|seen|request|log|note|start|take|result|add)/i;
  const RPC_READ = /(_list|_now|_board|_view|_stats|_bundle|_roster|_heads|_days|_mine|_apps|_compact|_json|_report|_score|_alert|_find|_progress|_people|_seen)$/i;
  const read = (name, single) => {
    const r = window.PREVIEW_READ ? window.PREVIEW_READ(name, single) : undefined;
    return { data: r !== undefined ? r : single ? null : [], error: null, count: Array.isArray(r) ? r.length : 0 };
  };
  const chain = (name, write) => {
    let w = !!write, single = false;
    const p = new Proxy(function () {}, {
      get: (_, k) => k === 'then'
        ? (res, rej) => Promise.resolve(w ? { data: null, error: NO } : read(name, single)).then(res, rej)
        : (...a) => { if (WRITE.has(k)) w = true; if (k === 'single' || k === 'maybeSingle') single = true; return p; },
      apply: () => p,
    });
    return p;
  };
  const err = async () => ({ data: { session: null, user: null }, error: NO });
  // a role picked on the preview's picker = a made-up session (this tab only); no role = signed out
  const sess = () => { const r = sessionStorage.getItem('pv-role'); if (!r) return null; const user = { id: 'u1', email: 'preview@example.com' }; return { user, access_token: 'preview' }; };
  const auth = new Proxy({}, { get: (_, k) => k === 'getSession' || k === 'getUser' ? async () => ({ data: { session: sess(), user: sess() && sess().user }, error: null })
    : k === 'onAuthStateChange' ? () => ({ data: { subscription: { unsubscribe() {} } } }) : err });
  const bucket = () => new Proxy({}, { get: (_, k) => k === 'createSignedUrls' || k === 'list' ? async () => ({ data: [], error: null })
    : k === 'getPublicUrl' ? () => ({ data: { publicUrl: '' } }) : async () => ({ data: null, error: NO }) });
  const chan = () => { const c = new Proxy({}, { get: (_, k) => k === 'subscribe' ? () => c : () => c }); return c; };
  const client = {
    auth, from: (t) => chain(t), rpc: (fn) => chain('rpc:' + fn, RPC_WRITE.test(fn) && !RPC_READ.test(fn)),
    storage: { from: bucket }, channel: chan, removeChannel: () => {}, removeAllChannels: () => {}, realtime: { setAuth() {} },
    functions: { invoke: async () => ({ data: null, error: NO }) },
  };
  window.supabase = { createClient: () => client };
})();
