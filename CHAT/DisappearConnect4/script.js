// Disappear Connect 4 - main script
// Modular but plain JS. Handles board state, turns, piece lifecycle, animations, and sounds.

const ROWS = 4;
const COLS = 5;
const MAX_PER_PLAYER = 5; // legacy constant (not used for new 7th-rule)

const boardEl = document.getElementById('board');
const overlayEl = document.getElementById('overlay');
const statusEl = document.getElementById('status');
const restartBtn = document.getElementById('restart');
const tray1 = document.getElementById('tray1');
const tray2 = document.getElementById('tray2');

let board = []; // 2D array rows x cols, null|'blue'|'red'
let turn = 'blue';
let moveHistory = { blue: [], red: [] }; // arrays of {r,c,dom,ts}
let sounds = {};
let currentWinner = null;
let currentWinningCells = null; // array of [r,c]
let autoRestartTimer = null;
let startingPlayer = 'blue';
let busy = false; // lock to prevent overlapping actions (drops/removals)
const DEBUG = false; // set true to enable console debug logs for placement/removal/win checks

function scheduleAutoRestart(delay = 3000){
  clearAutoRestart();
  autoRestartTimer = setTimeout(()=>{
    doRestart();
    autoRestartTimer = null;
  }, delay);
}

function clearAutoRestart(){ if(autoRestartTimer){ clearTimeout(autoRestartTimer); autoRestartTimer = null; } }

function doRestart(){
  // alternate starting player each game
  startingPlayer = (startingPlayer === 'blue') ? 'red' : 'blue';
  resetState(); enableInput(); createTrays();
  const banner = document.getElementById('winBanner'); if(banner){ banner.classList.remove('show'); banner.classList.add('hidden'); }
  document.querySelectorAll('.cell.win').forEach(n=>n.classList.remove('win','high'));
}

// Initialize board data and DOM
function init() {
  createGridDom();
  resetState();
  createTrays();
  createColumnOverlays();
  initSounds();
}

function resetState() {
  board = Array.from({length: ROWS}, ()=>Array(COLS).fill(null));
  moveHistory = { blue: [], red: [] };
  turn = startingPlayer;
  statusEl.textContent = `${capitalize(startingPlayer)}'s turn`;
  // remove any pieces in DOM
  document.querySelectorAll('.cell .piece').forEach(n => n.remove());
}

function createGridDom(){
  boardEl.innerHTML = '';
  for(let r=0;r<ROWS;r++){
    for(let c=0;c<COLS;c++){
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = r;
      cell.dataset.col = c;
      // slot visual
      const slot = document.createElement('div');
      slot.className = 'slot';
      cell.appendChild(slot);
      boardEl.appendChild(cell);
    }
  }
}

function createTrays(){
  tray1.innerHTML = '';
  tray2.innerHTML = '';
  for(let i=0;i<MAX_PER_PLAYER;i++){
    const p1 = document.createElement('div'); p1.className='piece blue';
    const p2 = document.createElement('div'); p2.className='piece red';
    tray1.appendChild(p1);
    tray2.appendChild(p2);
  }
}

function createColumnOverlays(){
  // Use a single full-size overlay that calculates column from click X coordinate.
  overlayEl.innerHTML = '';
  overlayEl.style.gridTemplateColumns = '';
  overlayEl.addEventListener('click', onOverlayClick);
}

// Handle clicks on the overlay by computing which column was clicked
function onOverlayClick(e){
  // ignore clicks that originate from controls etc.
  if(busy) return; // ignore input while processing
  const rect = boardEl.getBoundingClientRect();
  const x = e.clientX - rect.left;
  if(x < 0 || x > rect.width) return;
  const col = Math.floor((x / rect.width) * COLS);
  // find lowest empty row
  for(let r=ROWS-1;r>=0;r--){
    if(!board[r][col]){ placePiece(r,col,turn); return; }
  }
  flashColumn(col);
}

// init basic sounds using AudioContext and oscillator-based dataurls for small footprint
function initSounds(){
  // Using small dataurls might be heavy; instead use simple Audio objects with base64 encoded wavs.
  // For portability we'll synthesize simple beep-like sounds using Oscillator via AudioContext.
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  sounds.click = t=>{ const o=ctx.createOscillator(); const g=ctx.createGain(); o.connect(g); g.connect(ctx.destination); o.type='sine'; o.frequency.value=800; g.gain.value=0.08; o.start(); o.stop(ctx.currentTime+0.06); }
  sounds.disappear = t=>{ const o=ctx.createOscillator(); const g=ctx.createGain(); o.connect(g); g.connect(ctx.destination); o.type='triangle'; o.frequency.value=280; g.gain.value=0.09; o.start(); o.frequency.exponentialRampToValueAtTime(80, ctx.currentTime+0.36); o.stop(ctx.currentTime+0.38); }
  // bigger win sound: sequence of tones then a short chord
  sounds.bigWin = t=>{
    const playTone = (freq, dur, delay, type='sine', vol=0.09)=>{
      setTimeout(()=>{
        const o = ctx.createOscillator(); const g = ctx.createGain(); o.type=type; o.frequency.value=freq; g.gain.value = vol; o.connect(g); g.connect(ctx.destination); o.start(); setTimeout(()=>{ try{ o.stop(); }catch(e){} }, dur*1000);
      }, delay*1000);
    };
    // ascending short tones
    playTone(660, 0.14, 0);
    playTone(880, 0.18, 0.14);
    playTone(1100, 0.22, 0.34);
    // chord
    setTimeout(()=>{
      const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), g = ctx.createGain(); o1.type='sine'; o2.type='sine'; o1.frequency.value=880; o2.frequency.value=660; g.gain.value=0.12; o1.connect(g); o2.connect(g); g.connect(ctx.destination); o1.start(); o2.start(); setTimeout(()=>{ try{ o1.stop(); o2.stop(); }catch(e){} }, 700);
    }, 0.6*1000);
  };
}

// Handle column click: place piece in lowest available row if possible
function onColumnClick(e){
  const col = Number(e.currentTarget.dataset.col);
  // find lowest empty row (largest index)
  for(let r=ROWS-1;r>=0;r--){
    if(!board[r][col]){
      placePiece(r,col,turn);
      return;
    }
  }
  // column full -> ignore or flash
  flashColumn(col);
}

function flashColumn(col){
  const cells = Array.from(document.querySelectorAll(`.cell[data-col='${col}']`));
  cells.forEach(c=>c.classList.add('flash'));
  setTimeout(()=>cells.forEach(c=>c.classList.remove('flash')), 380);
}

// placePiece: updates state, creates DOM, handles oldest-piece removal, checks win, toggles turn
function placePiece(row,col,color){
  if(busy) return; // guard
  busy = true;
  // keep overlay blocked during this move
  overlayEl.style.pointerEvents = 'none';
  // create piece DOM at top of column then animate down to target cell
  const cell = document.querySelector(`.cell[data-row='${row}'][data-col='${col}']`);
  const piece = document.createElement('div');
  piece.className = `piece ${color}`;
  // initial placement: position above board so it appears to drop
  piece.style.top = `${-40}px`;
  piece.style.width = '84%';
  piece.style.height = '84%';
  piece.style.left = '50%';
  piece.style.transform = 'translateX(-50%)';
  // attach to boardEl so absolute coords align
  cell.appendChild(piece);

  // Update logical board
  board[row][col] = color;
  moveHistory[color].push({r:row,c:col,dom:piece,ts:Date.now()});

  // play click sound
  try{ sounds.click(); }catch(_){}

  // animate drop: compute target top inside cell
  requestAnimationFrame(()=>{
    piece.style.top = '50%';
    piece.style.transform = 'translate(-50%,-50%)';
  });

  // after drop settled, check if need to remove oldest piece for this player
  setTimeout(async ()=>{
  if(DEBUG) console.log('placePiece: placed', color, 'at', row, col, 'historyLen=', moveHistory[color].length);
    // New rule: on every 7th piece for a team, removal is due
    const removalDue = moveHistory[color].length > 0 && (moveHistory[color].length % 7) === 0;
  if(DEBUG && removalDue) console.log('placePiece: removalDue for', color);

    // If a removal is due and this move produced a win, and both players have >=7 pieces,
    // and the oldest piece is part of one of the winning lines, remove it first (await) so the win cannot use it.
    if(removalDue){
      const oldest = moveHistory[color][0];
      const bothHave7 = (moveHistory.blue.length >= 7 && moveHistory.red.length >= 7);
      // If this move created a win, locate winning lines
      if(DEBUG){ console.log('placePiece: pre-removal checkWin ->', checkWin(color)); }
      if(checkWin(color) && bothHave7 && oldest){
        const lines = getWinningLines(color);
        const oldestInWin = lines.some(line => line.some(([r,c]) => r===oldest.r && c===oldest.c));
        if(DEBUG) console.log('placePiece: oldestInWin=', oldestInWin, 'lines=', lines);
        // await removal in all cases to avoid race conditions
        await removeOldestPiece(color);
      } else {
        if(DEBUG) console.log('placePiece: awaiting removal (non-special)');
        // await removal to keep state consistent
        await removeOldestPiece(color);
      }
    }

    // check for win (exactly 4 in a row)
    const winNow = checkWin(color);
    if(DEBUG) console.log('placePiece: post-removal checkWin ->', winNow);
    if(winNow){
      // win - highlight and play sound only if a winning line is found
      statusEl.textContent = `${capitalize(color)} wins!`;
      const ok = highlightWinningCells(color);
      if(ok){ try{ sounds.bigWin(); }catch(_){ } disableInput(); scheduleAutoRestart(3000); } else { if(DEBUG) console.log('placePiece: highlight failed despite checkWin true'); }
      // release busy; input remains disabled due to disableInput()
      busy = false;
      return;
    }
    // toggle turn
    turn = (color === 'blue') ? 'red' : 'blue';
    statusEl.textContent = `${capitalize(turn)}'s turn`;
    // re-enable overlay for next player
    busy = false;
    overlayEl.style.pointerEvents = 'auto';
  }, 360);
}

// Return list of winning lines (arrays of [r,c]) for color
function getWinningLines(color){
  const lines = [];
  // helper to collect contiguous runs in a direction
  function collectRuns(startR, startC, dr, dc){
    let r = startR, c = startC;
    const run = [];
    while(r>=0 && r<ROWS && c>=0 && c<COLS){
      if(board[r][c]===color){ run.push([r,c]); } else { if(run.length>=4) lines.push(run.slice()); run.length=0; }
      r += dr; c += dc;
    }
    if(run.length>=4) lines.push(run.slice());
  }
  // rows: for each row, scan left->right
  for(let r=0;r<ROWS;r++) collectRuns(r,0,0,1);
  // cols: for each col, scan top->bottom
  for(let c=0;c<COLS;c++) collectRuns(0,c,1,0);
  // diag \ : start at top row and leftmost cols, plus left column for lower starts
  for(let c=0;c<COLS;c++) collectRuns(0,c,1,1);
  for(let r=1;r<ROWS;r++) collectRuns(r,0,1,1);
  // diag / : start at top row and rightmost cols, plus right column for lower starts
  for(let c=0;c<COLS;c++) collectRuns(0,c,1,-1);
  for(let r=1;r<ROWS;r++) collectRuns(r,COLS-1,1,-1);
  return lines;
}

function disableInput(){ overlayEl.style.pointerEvents = 'none'; }
function enableInput(){ overlayEl.style.pointerEvents = 'auto'; }

// Remove the oldest piece of a color and make pieces above slide down
function removeOldestPiece(color){
  return new Promise(resolve => {
    busy = true;
    overlayEl.style.pointerEvents = 'none';
    const rec = moveHistory[color].shift();
    if(!rec){ resolve(); return; }
    const {r,c,dom} = rec;
    // play disappear sound
    try{ sounds.disappear(); }catch(_){ }

    // remove logical board at r,c then shift down pieces above
    board[r][c] = null;
    // remove DOM piece with fade/scale
    dom.style.transition = 'transform 260ms ease, opacity 200ms ease';
    dom.style.opacity = '0';
    dom.style.transform = 'translate(-50%,-30%) scale(0.6)';
    setTimeout(()=>{
      dom.remove();
      // shift down pieces above (rows 0..r-1)
      for(let rr=r-1; rr>=0; rr--){
        const aboveColor = board[rr][c];
        if(aboveColor){
          // move logical
          board[rr+1][c] = aboveColor;
          board[rr][c] = null;
          // find DOM piece in above cell and move it down visually
          const aboveCell = document.querySelector(`.cell[data-row='${rr}'][data-col='${c}']`);
          const targetCell = document.querySelector(`.cell[data-row='${rr+1}'][data-col='${c}']`);
          const moving = aboveCell.querySelector('.piece');
          if(moving){
            // reattach to target cell to preserve absolute coords animation
            targetCell.appendChild(moving);
            // small animation class
            moving.classList.add('fall');
            moving.style.top = '50%';
            moving.style.transform = 'translate(-50%,-50%)';
          }
          // update history item coordinates for that piece
          const list = moveHistory[aboveColor];
          for(const it of list){ if(it.r===rr && it.c===c && it.dom===moving){ it.r = rr+1; } }
        }
      }

  // after shifting, verify any active win is still valid
  verifyActiveWin();

      // after shifting, check if removal created a new win for either player
      const possible = [];
      ['blue','red'].forEach(col => { if(checkWin(col)) possible.push(col); });
  if(possible.length>0){
        // if both have wins (rare), pick the player with the most recent move
        let winner = possible[0];
        if(possible.length>1){
          const lastMoves = possible.map(col=>({col, ts: (moveHistory[col].length? moveHistory[col][moveHistory[col].length-1].ts:0)}));
          lastMoves.sort((a,b)=>b.ts - a.ts);
          winner = lastMoves[0].col;
        }
        // if a win wasn't already active, declare it
        if(!currentWinner){
          statusEl.textContent = `${capitalize(winner)} wins!`;
          const ok = highlightWinningCells(winner);
          if(ok){ try{ sounds.bigWin(); }catch(_){ } disableInput(); scheduleAutoRestart(3000); }
        }
      }

      // finish and clear busy lock
      busy = false;
      overlayEl.style.pointerEvents = 'auto';
      resolve();
    }, 260);
  });
}

// Check for exactly 4 in a row for the given color
function checkWin(color){
  // helper to test a direction
  function countFrom(r,c,dr,dc){
    let cnt=0; for(let k=0;;k++){ const rr=r+dr*k, cc=c+dc*k; if(rr<0||cc<0||rr>=ROWS||cc>=COLS) break; if(board[rr][cc]===color) cnt++; else break; } return cnt; }

  for(let r=0;r<ROWS;r++){
    for(let c=0;c<COLS;c++){
      if(board[r][c]!==color) continue;
      // check directions; a win occurs when contiguous count >= 4
      if(countFrom(r,c,0,1)+countFrom(r,c,0,-1)-1 >= 4) return true; // horizontal
      if(countFrom(r,c,1,0)+countFrom(r,c,-1,0)-1 >= 4) return true; // vertical
      if(countFrom(r,c,1,1)+countFrom(r,c,-1,-1)-1 >= 4) return true; // diag 
      if(countFrom(r,c,-1,1)+countFrom(r,c,1,-1)-1 >= 4) return true; // diag /
    }
  }
  return false;
}

function highlightWinningCells(color){
  // Use getWinningLines which returns contiguous runs (length >= 4)
  const lines = getWinningLines(color);
  if(!lines || lines.length === 0) return false;
  const run = lines[0]; // run is an array of [r,c]
  currentWinner = color;
  currentWinningCells = run.slice();
  for(const [r,c] of currentWinningCells){
    const cell = document.querySelector(`.cell[data-row='${r}'][data-col='${c}']`);
    if(cell) cell.classList.add('win','high');
  }
  showWinBanner(color);
  return true;
}

function clearWin(){
  // preserve who had the win so we can hand turn to the opponent
  const prevWinner = currentWinner;
  currentWinner = null;
  currentWinningCells = null;
  const banner = document.getElementById('winBanner'); if(banner){ banner.classList.remove('show'); banner.classList.add('hidden'); }
  document.querySelectorAll('.cell.win').forEach(n=>n.classList.remove('win','high'));
  enableInput();
  clearAutoRestart();
  // Do not play any win sound here. Pass turn to the other player so play continues.
  if(prevWinner){
    turn = (prevWinner === 'blue') ? 'red' : 'blue';
    statusEl.textContent = `${capitalize(turn)}'s turn`;
  } else {
    statusEl.textContent = "Game resumed";
  }
}

function verifyActiveWin(){
  if(!currentWinner || !currentWinningCells) return;
  // if any winning cell no longer has the winner color, clear the win
  for(const [r,c] of currentWinningCells){ if(board[r][c] !== currentWinner){ clearWin(); return; } }
}

function showWinBanner(color){
  const banner = document.getElementById('winBanner');
  if(!banner) return;
  banner.textContent = `${capitalize(color)} wins!`;
  banner.classList.remove('hidden');
  banner.classList.add('show');
}

function capitalize(s){ return s.charAt(0).toUpperCase()+s.slice(1); }

restartBtn.addEventListener('click', ()=>{ 
  clearAutoRestart();
  // alternate starting player when manually restarting
  startingPlayer = (startingPlayer === 'blue') ? 'red' : 'blue';
  resetState(); enableInput(); createTrays();
  // hide banner and remove win highlights
  const banner = document.getElementById('winBanner'); if(banner){ banner.classList.remove('show'); banner.classList.add('hidden'); }
  document.querySelectorAll('.cell.win').forEach(n=>n.classList.remove('win','high'));
});

// initial run
init();

// Comments:
// - placePiece(row,col,color): Creates a piece DOM, updates board state and moveHistory, animates drop, triggers oldest removal and win check.
// - checkWin(color): Scans the board for exactly four contiguous cells in a line for color.
// - removeOldestPiece(color): Removes the oldest placed piece for player, plays sound, shifts above pieces down both logically and in DOM with animation.
