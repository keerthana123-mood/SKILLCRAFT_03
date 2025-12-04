// NTX — script.js (complete)
// Uses Firebase DB if window.firebaseConfig is filled; otherwise uses fallback BroadcastChannel/localStorage
// This is the complete script (drop into script.js)

const state = {
  board: ["","","","","","","","",""],
  turn: "X",
  active: false,
  history: [],
  stats: { x:0, o:0, d:0 },
  avatarX: "🙂",
  avatarO: "🤖",
  theme: "classic",
  mode: "pvp", // pvp | ai_easy | ai_med | ai_hard | online
  online: {
    roomId: null,
    playerId: null,
    symbol: null,
    isHost: false,
    channel: null,
    listening: false,
    fallbackKey: null
  }
};

// DOM
const cells = Array.from(document.querySelectorAll('.cell'));
const avatars = Array.from(document.querySelectorAll('.avatar'));
const themeSelect = document.getElementById('themeSelect');
const modeSelect = document.getElementById('modeSelect');
const startBtn = document.getElementById('startBtn');
const undoBtn = document.getElementById('undoBtn');
const resetBtn = document.getElementById('resetBtn');
const resetScoresBtn = document.getElementById('resetScores');
const turnDisplay = document.getElementById('turnDisplay');
const xWinsEl = document.getElementById('xWins');
const oWinsEl = document.getElementById('oWins');
const drawsEl = document.getElementById('draws');
const selectedAvatarEl = document.getElementById('selectedAvatar');
const resultEl = document.getElementById('result');
const confettiCanvas = document.getElementById('confetti');
const createRoomBtn = document.getElementById('createRoomBtn');
const joinRoomBtn = document.getElementById('joinRoomBtn');
const roomInput = document.getElementById('roomInput');
const roomLink = document.getElementById('roomLink');

// Firebase optional init
let firebaseEnabled = false, db = null;
(function initFirebase(){
  try{
    const cfg = window.firebaseConfig || {};
    if(cfg && cfg.apiKey){
      firebase.initializeApp(cfg);
      db = firebase.database();
      firebaseEnabled = true;
      console.log("Firebase enabled");
    } else {
      firebaseEnabled = false;
      console.log("Firebase not configured — using local fallback.");
    }
  }catch(e){ firebaseEnabled = false; console.warn(e); }
})();

// helpers & render
const wins = [[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]];
function markFor(p){ if(state.theme==='emoji') return p==='X'?'🙂':'😈'; if(state.theme==='neon') return p==='X'?'✖️':'🔵'; return p==='X'?state.avatarX:state.avatarO; }
function colorFor(p){ if(state.theme==='emoji') return p==='X'?'#ffd34d':'#ff6fb5'; if(state.theme==='neon') return p==='X'?'#00eaff':'#7b61ff'; return p==='X'?'#00eaff':'#7b61ff'; }

function renderBoard(){
  cells.forEach((c,i) => {
    c.classList.remove('x','o','win');
    c.textContent = '';
    c.style.color = '';
    if(state.board[i]){
      const pl = state.board[i];
      c.textContent = markFor(pl);
      c.classList.add(pl === 'X' ? 'x' : 'o');
      c.style.color = colorFor(pl);
    }
  });
}
function renderScores(){
  xWinsEl.textContent = state.stats.x;
  oWinsEl.textContent = state.stats.o;
  drawsEl.textContent = state.stats.d;
}
function renderSelectedAvatar(){
  selectedAvatarEl.textContent = state.avatarX;
  avatars.forEach(a => a.classList.toggle('selected', a.dataset.emoji === state.avatarX));
}
function syncUI(){
  renderBoard();
  renderScores();
  renderSelectedAvatar();
  themeSelect.value = state.theme;
  if(state.mode === 'pvp') modeSelect.value = 'pvp';
  else if(state.mode === 'ai_easy') modeSelect.value = 'ai_easy';
  else if(state.mode === 'ai_med') modeSelect.value = 'ai_med';
  else if(state.mode === 'ai_hard') modeSelect.value = 'ai_hard';
  else modeSelect.value = 'online';
  turnDisplay.textContent = state.active ? `${markFor(state.turn)} — ${state.turn}'s turn` : 'Ready — press Start';
  resultEl.textContent = '';
  roomLink.textContent = state.online.roomId ? `Room: ${state.online.roomId} — ${location.origin + location.pathname}?room=${state.online.roomId}` : '';
}

// persistence
function saveState(){ localStorage.setItem('ntx_state', JSON.stringify({ stats: state.stats, avatarX: state.avatarX, avatarO: state.avatarO, theme: state.theme, mode: state.mode })); }
function loadState(){ try{ const v = JSON.parse(localStorage.getItem('ntx_state') || 'null'); if(v){ state.stats = v.stats || state.stats; state.avatarX = v.avatarX || state.avatarX; state.avatarO = v.avatarO || state.avatarO; state.theme = v.theme || state.theme; state.mode = v.mode || state.mode; } }catch(e){} }
loadState();

// listeners
avatars.forEach(a=> a.addEventListener('click', ()=> { state.avatarX = a.dataset.emoji; if(state.avatarO === state.avatarX) state.avatarO = state.avatarX === '🙂' ? '😎' : '🤖'; saveState(); syncUI(); }));
themeSelect.addEventListener('change', e=> { state.theme = e.target.value; saveState(); syncUI(); });
modeSelect.addEventListener('change', e=> { state.mode = e.target.value; saveState(); syncUI(); });

startBtn.addEventListener('click', ()=> {
  state.board = ["","","","","","","","",""]; state.turn = "X"; state.active = !(state.mode === 'online'); state.history = []; cells.forEach(c=> c.classList.remove('win')); syncUI();
  if(state.active && state.mode.startsWith('ai_') && state.turn === 'O'){ setTimeout(runAI, 300); }
});
resetBtn.addEventListener('click', ()=> { state.board = ["","","","","","","","",""]; state.turn = "X"; state.active = false; state.history = []; cells.forEach(c=> c.classList.remove('win')); syncUI(); });
undoBtn.addEventListener('click', ()=> { if(state.history.length){ const last = state.history.pop(); state.board = last.board; state.turn = last.turn; state.active = true; syncUI(); }});
resetScoresBtn.addEventListener('click', ()=> { state.stats = {x:0,o:0,d:0}; saveState(); renderScores(); });

// cells
cells.forEach((cell, idx) => { cell.addEventListener('click', () => handleCell(idx)); });

// game logic
function handleCell(i){
  if(state.mode === 'online'){
    if(!state.online.roomId){ alert('Create or join a room first'); return; }
    if(!state.online.playerId){ alert('Waiting for room assignment'); return; }
    if(!state.active){ alert('Game not active'); return; }
    if(state.online.symbol !== state.turn){ alert("Not your turn"); return; }
    if(state.board[i]) return;
    submitOnlineMove(i);
    return;
  }
  if(!state.active) return;
  if(state.board[i]) return;
  if(state.mode !== 'pvp' && state.turn === 'O') return;
  state.history.push({ board: state.board.slice(), turn: state.turn });
  state.board[i] = state.turn;
  renderBoard();
  const res = detectWinner(state.board); if(res){ finishRound(res); return; }
  if(state.board.every(Boolean)){ finishRound('draw'); return; }
  state.turn = state.turn === 'X' ? 'O' : 'X';
  turnDisplay.textContent = `${markFor(state.turn)} — ${state.turn}'s turn`;
  if(state.mode.startsWith('ai_') && state.turn === 'O'){ setTimeout(runAI, 320); }
}

function detectWinner(b){ for(const [a,b1,c] of wins) if(b[a] && b[a] === b[b1] && b[b1] === b[c]) return b[a]; if(b.every(Boolean)) return 'draw'; return null; }

function finishRound(result){
  state.active = false;
  if(result === 'draw'){ state.stats.d++; resultEl.textContent = "It's a Draw! 🤝"; }
  else {
    for(const [a,b1,c] of wins){
      if(state.board[a] && state.board[a] === state.board[b1] && state.board[b1] === state.board[c]){
        [a,b1,c].forEach(i => cells[i].classList.add('win')); break;
      }
    }
    if(result === 'X'){ state.stats.x++; resultEl.textContent = `${markFor('X')} — X wins! 🎉`; }
    else { state.stats.o++; resultEl.textContent = `${markFor('O')} — O wins! 🎉`; }
    startConfetti();
  }
  saveState(); renderScores();
  if(state.mode === 'online' && state.online.roomId) { sendLocalMessage({ type: 'finish', winner: result, board: state.board }); }
}

// AI
function runAI(){
  let idx = null;
  if(state.mode === 'ai_easy') idx = aiRandom();
  else if(state.mode === 'ai_med') idx = aiMedium();
  else idx = aiHard();
  if(idx == null) return;
  state.history.push({ board: state.board.slice(), turn: state.turn });
  state.board[idx] = 'O';
  renderBoard();
  const res = detectWinner(state.board); if(res){ finishRound(res); return; }
  state.turn = 'X'; turnDisplay.textContent = `${markFor(state.turn)} — ${state.turn}'s turn`;
}
function aiRandom(){ const empt = state.board.map((v,i)=> v===""? i:null).filter(x=> x!==null); return empt.length ? empt[Math.floor(Math.random()*empt.length)] : null; }
function aiMedium(){ for(let i=0;i<9;i++) if(state.board[i]===''){ let c = state.board.slice(); c[i]='O'; if(detectWinner(c)==='O') return i; } for(let i=0;i<9;i++) if(state.board[i]===''){ let c = state.board.slice(); c[i]='X'; if(detectWinner(c)==='X') return i; } if(state.board[4]==='') return 4; return aiRandom(); }
function aiHard(){ const best = minimax(state.board.slice(), 'O'); return (best && typeof best.index !== 'undefined') ? best.index : aiRandom(); }
function minimax(bd, player){
  const avail = bd.map((v,i)=> v===''? i:null).filter(x=> x!==null);
  const win = detectWinner(bd);
  if(win === 'O') return { score: 10 };
  if(win === 'X') return { score: -10 };
  if(!avail.length) return { score: 0 };
  const moves = [];
  for(const idx of avail){
    const move = { index: idx };
    bd[idx] = player;
    const result = minimax(bd, player === 'O' ? 'X' : 'O');
    move.score = result.score;
    bd[idx] = '';
    moves.push(move);
  }
  let bestMove = null;
  if(player === 'O'){ let best = -Infinity; for(const m of moves) if(m.score > best){ best = m.score; bestMove = m; } }
  else { let best = Infinity; for(const m of moves) if(m.score < best){ best = m.score; bestMove = m; } }
  return bestMove;
}

// Online helpers
function makeId(len=6){ const chars='ABCDEFGHJKMNPQRSTUVWXYZ23456789'; let s=''; for(let i=0;i<len;i++) s+=chars.charAt(Math.floor(Math.random()*chars.length)); return s; }
function extractRoomId(text){
  try{ const u = new URL(text); const r = new URL(u).searchParams.get('room'); if(r) return r; }catch(e){}
  const simple = text.trim();
  if(simple.match(/^[A-Z0-9\-]{4,16}$/i)) return simple;
  return null;
}

// Create room (uses Firebase if configured; otherwise fallback)
async function createRoom(){
  if(firebaseEnabled && db){
    const id = makeId(6);
    const ref = db.ref('rooms/' + id);
    const initial = { board: ["","","","","","","","",""], turn: 'X', players: {}, status:'waiting', createdAt: Date.now() };
    await ref.set(initial);
    state.online.roomId = id; state.online.isHost = true; state.online.playerId = Math.random().toString(36).slice(2,10); state.online.symbol = 'X';
    await ref.child('players/' + state.online.playerId).set({ symbol:'X', joinedAt: Date.now() });
    listenFirebaseRoom(id);
    roomLink.textContent = `Room: ${id} — ${location.origin + location.pathname}?room=${id}`;
    // show a friendly card so user sees code and link
    showRoomCard(id);
    return;
  }
  // fallback local
  const id = makeId(6);
  state.online.roomId = id; state.online.isHost = true; state.online.playerId = Math.random().toString(36).slice(2,10); state.online.symbol='X';
  setupLocalChannel(id);
  sendLocalMessage({ type:'created', roomId: id, by: state.online.playerId });
  roomLink.textContent = `Room: ${id} — ${location.origin + location.pathname}?room=${id}`;
  showRoomCard(id);
}

// join room (id can be raw code or URL)
async function joinRoom(raw){
  const txt = raw || (roomInput ? roomInput.value.trim() : '');
  const id = extractRoomId(txt);
  if(!id) return alert('Invalid room code or URL');
  if(firebaseEnabled && db){
    const ref = db.ref('rooms/' + id);
    const snap = await ref.once('value'); const data = snap.val();
    if(!data) return alert('Room not found (Firebase)');
    state.online.roomId = id; state.online.playerId = Math.random().toString(36).slice(2,10);
    const players = data.players||{}; const count = Object.keys(players).length;
    state.online.symbol = count === 0 ? 'X' : 'O';
    await ref.child('players/' + state.online.playerId).set({ symbol: state.online.symbol, joinedAt: Date.now() });
    if(Object.keys(players).length+1 >= 2) ref.update({ status:'playing' });
    listenFirebaseRoom(id);
    showRoomCard(id);
    alert('Joined Firebase room ' + id + '. You are ' + state.online.symbol);
    return;
  }
  // fallback
  state.online.roomId = id; state.online.playerId = Math.random().toString(36).slice(2,10); state.online.symbol='O';
  setupLocalChannel(id); sendLocalMessage({ type:'join', playerId: state.online.playerId });
  showRoomCard(id);
  alert('Joined local room ' + id + '. You are ' + state.online.symbol + '. Share code with friend.');
}

// show small room card in UI
function showRoomCard(id){
  const link = `${location.origin + location.pathname}?room=${id}`;
  roomLink.innerHTML = `
    <div class="roomCreatedBox">
      <h4>Room: <b>${id}</b></h4>
      <div style="display:flex;gap:8px;margin-top:8px">
        <input id="roomLinkInput" style="flex:1;padding:8px;border-radius:8px;border:none;background:#071426;color:#eaf6ff" value="${link}" readonly>
        <button class="copyBtn" onclick="copyRoomLink()">Copy</button>
      </div>
      <div style="margin-top:8px;color:var(--muted)">Share this link or code with your friend.</div>
    </div>
  `;
}

// copy room link
function copyRoomLink(){
  const inp = document.getElementById('roomLinkInput');
  if(!inp) return;
  inp.select();
  document.execCommand('copy');
  alert('Room link copied to clipboard');
}

// BroadcastChannel/localStorage fallback
function setupLocalChannel(id){
  cleanupLocalChannel();
  const name = 'ttt-room-' + id;
  if('BroadcastChannel' in window){
    state.online.channel = new BroadcastChannel(name);
    state.online.channel.onmessage = e => handleLocalMessage(e.data);
  } else {
    state.online.fallbackKey = name;
    window.addEventListener('storage', (e)=> { if(e.key === state.online.fallbackKey && e.newValue) { try{ handleLocalMessage(JSON.parse(e.newValue)); }catch(e){} }});
  }
  state.online.listening = true;
}

function cleanupLocalChannel(){ if(state.online.channel){ state.online.channel.close(); state.online.channel = null; } state.online.listening = false; }

function sendLocalMessage(msg){
  if(!state.online.roomId) return;
  const key = 'ttt-room-' + state.online.roomId;
  if(state.online.channel) state.online.channel.postMessage(msg);
  else { try{ localStorage.setItem(key, JSON.stringify(Object.assign({ts:Date.now()}, msg))); setTimeout(()=> localStorage.removeItem(key), 150); }catch(e){} }
}

function handleLocalMessage(msg){
  if(!msg || !msg.type) return;
  if(msg.type === 'join'){
    if(state.online.isHost){
      sendLocalMessage({ type:'assign', playerId: msg.playerId, symbol:'O' });
      sendLocalMessage({ type:'start', board: state.board, turn: state.turn });
    }
  } else if(msg.type === 'assign'){
    if(msg.playerId === state.online.playerId){ state.online.symbol = msg.symbol; state.active = true; syncUI(); alert('Assigned: ' + msg.symbol); }
  } else if(msg.type === 'start'){
    if(Array.isArray(msg.board)) state.board = msg.board; if(msg.turn) state.turn = msg.turn; state.active = true; syncUI();
  } else if(msg.type === 'move'){
    const idx = Number(msg.index);
    if(!isNaN(idx)){ state.board = msg.board || state.board; state.turn = msg.turn || state.turn; renderBoard(); const w = detectWinner(state.board); if(w) finishRound(w); syncUI(); }
  } else if(msg.type === 'finish'){ if(msg.winner) finishRound(msg.winner); }
  else if(msg.type === 'created'){ /* no-op*/ }
  else if(msg.type === 'state'){ if(Array.isArray(msg.board)) state.board = msg.board; if(msg.turn) state.turn = msg.turn; renderBoard(); syncUI(); }
}

// Firebase listener if used
function listenFirebaseRoom(id){
  if(!firebaseEnabled || !db) return;
  const roomRef = db.ref('rooms/' + id);
  roomRef.on('value', snap => {
    const data = snap.val();
    if(!data) return;
    state.board = data.board || state.board;
    state.turn = data.turn || state.turn;
    if(data.status === 'finished' && data.winner) finishRound(data.winner);
    else { renderBoard(); syncUI(); }
  });
}

// submit move online
async function submitOnlineMove(index){
  if(firebaseEnabled && db && state.online.roomId){
    const ref = db.ref('rooms/' + state.online.roomId);
    const snap = await ref.once('value'); const data = snap.val(); if(!data) return alert('Room not found (Firebase)');
    if(data.turn !== state.online.symbol) return alert('Not your turn (server)');
    const boardArr = data.board || ["","","","","","","","",""]; if(boardArr[index]) return alert('Cell taken');
    boardArr[index] = state.online.symbol; const nextTurn = state.online.symbol === 'X' ? 'O' : 'X'; await ref.update({ board: boardArr, turn: nextTurn });
    const w = detectWinner(boardArr); if(w) await ref.update({ status: 'finished', winner: w });
    return;
  }
  // fallback local: apply and broadcast
  state.board[index] = state.online.symbol;
  state.turn = state.online.symbol === 'X' ? 'O' : 'X';
  renderBoard();
  const w = detectWinner(state.board);
  sendLocalMessage({ type:'move', index, board: state.board, turn: state.turn, by: state.online.playerId });
  if(w) sendLocalMessage({ type:'finish', winner: w });
}

// reset
function resetBoard(){
  state.board = ["","","","","","","","",""];
  state.turn = 'X';
  state.active = false;
  state.history = [];
  cells.forEach(c=> c.classList.remove('win'));
  renderBoard();
  turnDisplay.textContent = 'Ready — press Start';
  resultEl.textContent = '';
  if(state.mode === 'online' && state.online.roomId){
    sendLocalMessage({ type: 'state', board: state.board, turn: state.turn });
    if(firebaseEnabled && db) db.ref('rooms/' + state.online.roomId).update({ board: state.board, turn: 'X', status: 'waiting', winner: null });
  }
}

// confetti
let confettiCtx=null, confettiPieces=[];
function initConfetti(){ if(!confettiCanvas) return; confettiCtx = confettiCanvas.getContext('2d'); confettiCanvas.width = innerWidth; confettiCanvas.height = innerHeight; }
function startConfetti(){ if(!confettiCtx) return; confettiPieces=[]; const colors=['#00eaff','#7b61ff','#ff6fd8','#ffd34d']; for(let i=0;i<120;i++) confettiPieces.push({ x: Math.random()*confettiCanvas.width, y: Math.random()*-confettiCanvas.height, w: Math.random()*10+6, h: Math.random()*6+4, color: colors[Math.floor(Math.random()*colors.length)], speed: Math.random()*3+2, rot: Math.random()*360, rotSpeed: (Math.random()-0.5)*6 }); let frames=0; function frame(){ frames++; confettiCtx.clearRect(0,0,confettiCanvas.width, confettiCanvas.height); confettiPieces.forEach(p=>{ p.y+=p.speed; p.rot+=p.rotSpeed; confettiCtx.save(); confettiCtx.translate(p.x,p.y); confettiCtx.rotate(p.rot*Math.PI/180); confettiCtx.fillStyle=p.color; confettiCtx.fillRect(-p.w/2,-p.h/2,p.w,p.h); confettiCtx.restore(); }); confettiPieces=confettiPieces.filter(p=> p.y < confettiCanvas.height+60); if(confettiPieces.length>0 && frames<420) requestAnimationFrame(frame); else confettiCtx.clearRect(0,0,confettiCanvas.width, confettiCanvas.height); } frame(); }

// init
(function init(){
  syncUI();
  renderBoard();
  renderScores();
  initConfetti();
  // wire create/join buttons now (these are referenced in HTML)
  document.getElementById('createRoomBtn').addEventListener('click', createRoom);
  document.getElementById('joinRoomBtn').addEventListener('click', ()=> joinRoom());
})();
