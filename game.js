(() => {
  'use strict';
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  const W = 1000, H = 620, GROUND = 500, PLAYER_X = 190, GOAL = 12000;
  const $ = id => document.getElementById(id);
  const overlay = $('overlay'), overlayTitle = $('overlayTitle'), overlayCopy = $('overlayCopy');
  const playButton = $('playButton'), playLabel = $('playLabel'), overlayStamp = $('overlayStamp');
  const topHud = $('topHud'), levPanel = $('leveragePanel'), pauseChip = $('pauseChip');
  let state = 'ready', lastTime = 0, worldTime = 0, progress = 0, speed = 250, elapsed = 0;
  let coins = 0, best = Number(localStorage.getItem('degen-night-best') || 0), heat = 0, boosting = false;
  let player, platforms = [], hazards = [], pickups = [], particles = [], toastTimer = 0, eventMessage = '';
  let soundOn = true, audio;

  function rngFactory(seed) { let n = seed >>> 0; return () => { n = (n * 1664525 + 1013904223) >>> 0; return n / 4294967296; }; }
  function buildWorld() {
    platforms = [{x:-300, w:970}]; hazards = []; pickups = [];
    const rnd = rngFactory(74129); let x = 670, index = 0;
    while (x < GOAL + 1800) {
      const gap = 66 + rnd() * 48, width = 390 + rnd() * 190;
      x += gap; platforms.push({x, w:width});
      const threatCount = rnd() < .33 ? 2 : 1;
      for (let t=0; t<threatCount; t++) {
        const hx = x + 145 + rnd() * Math.max(55, width - 230);
        const kind = rnd() < .5 ? 'spike' : 'crate';
        hazards.push({x:hx, type:kind, w:kind === 'spike' ? 38 : 34, h:kind === 'spike' ? 30 : 43});
      }
      if (index % 4 === 2) hazards.push({x:x + width * .58, type:'drone', w:47, h:27, phase:rnd()*6.3});
      const cx = x + 75 + rnd() * Math.max(70,width-155), arc = rnd() < .55;
      for (let i=0; i<4; i++) pickups.push({x:cx+i*31, y:arc ? 385-Math.sin(i/3*Math.PI)*60 : 433, got:false, phase:rnd()*6});
      index++; x += width;
    }
  }
  function reset() {
    buildWorld(); progress = 0; elapsed = 0; worldTime = 0; speed = 250; coins = 0; heat = 0; boosting = false; particles = [];
    player = {y:GROUND-48, vy:0, w:35, h:48, grounded:true, coyote:.1, anim:0};
    state = 'running'; lastTime = performance.now();
    overlay.classList.add('hidden'); topHud.hidden = false; levPanel.hidden = false; pauseChip.hidden = true;
    $('coinHud').textContent = '00'; $('timeHud').textContent = '60'; $('distanceHud').textContent = '0'; $('levFill').style.width = '0%';
    announce('RUN IT UP'); sound('start');
  }
  function finish(win) {
    if (state !== 'running') return;
    state = win ? 'won' : 'lost'; boosting = false;
    best = Math.max(best, coins); localStorage.setItem('degen-night-best', String(best));
    topHud.hidden = true; levPanel.hidden = true; pauseChip.hidden = true;
    overlayTitle.innerHTML = win ? 'BELL<br><em>RINGER</em>' : 'REKT<br><em>ON CAMPUS</em>';
    overlayCopy.textContent = win
      ? `You made it through after-hours with ${coins} campus coin${coins === 1 ? '' : 's'}. A degree in questionable risk management is yours.`
      : `${eventMessage || 'The market waits for no one.'} You banked ${coins} campus coin${coins === 1 ? '' : 's'} and made it ${Math.floor(progress).toLocaleString()} meters.`;
    $('playLabel').textContent = win ? 'RUN IT BACK' : 'RETRY RUN';
    overlayStamp.innerHTML = `BEST RUN<br><b>${best}<br>COINS</b><span>NO REFUNDS</span>`;
    overlay.classList.remove('hidden'); sound(win ? 'win' : 'hit');
  }
  function announce(text) { eventMessage = text; toastTimer = 1.2; const el = $('eventToast'); el.textContent=text; el.classList.add('show'); }
  function sound(type) {
    if (!soundOn) return;
    try {
      audio ||= new (window.AudioContext || window.webkitAudioContext)();
      if (audio.state === 'suspended') audio.resume();
      const o=audio.createOscillator(), g=audio.createGain(); o.connect(g);g.connect(audio.destination);
      const now=audio.currentTime, notes={jump:[410,620],coin:[790,1120],hit:[180,75],start:[360,720],win:[523,880],overheat:[280,130],lever:[220,390]};
      const ns=notes[type]||[350,500];o.type=type==='hit'||type==='overheat'?'sawtooth':'triangle';o.frequency.setValueAtTime(ns[0],now);o.frequency.exponentialRampToValueAtTime(ns[1],now+.13);g.gain.setValueAtTime(.055,now);g.gain.exponentialRampToValueAtTime(.001,now+.17);o.start(now);o.stop(now+.18);
    } catch (_) {}
  }
  function jump() {
    if (state !== 'running') return;
    if (player.grounded || player.coyote > 0) { player.vy=-660; player.grounded=false; player.coyote=0; sound('jump'); burst(PLAYER_X+17,player.y+player.h,5,'#d7ff42'); }
  }
  function togglePause() {
    if (state === 'running') { state='paused'; boosting=false; pauseChip.hidden=false; }
    else if (state === 'paused') { state='running'; pauseChip.hidden=true; lastTime=performance.now(); }
  }
  function kill(text) { eventMessage=text; burst(PLAYER_X+18,player.y+22,18,'#ff4d8d'); finish(false); }
  function burst(x,y,n,color) { for(let i=0;i<n;i++) particles.push({x,y,vx:(Math.random()-.5)*220,vy:(Math.random()-.7)*220,life:.5+Math.random()*.5,color,size:2+Math.random()*4}); }
  function setBoost(on) { if (state==='running' && boosting!==on) { boosting=on; if(on) sound('lever'); } }
  function update(dt) {
    if (state!=='running') return;
    dt=Math.min(dt,.035); worldTime+=dt; elapsed+=dt;
    if (elapsed>=60) { eventMessage='THE BELL RANG. YOU RAN OUT OF TIME.'; finish(false); return; }
    speed=250+Math.min(55,progress/GOAL*55);
    if (boosting) {
      heat=Math.min(1,heat+dt*.39);
      if(heat>=.999){ announce('LIQUIDATED!'); kill('LEVERAGE WENT TOO FAR.'); sound('overheat'); return; }
    } else heat=Math.max(0,heat-dt*.67);
    const actualSpeed=speed*(boosting?1+heat*.25:1);
    progress+=actualSpeed*dt;
    player.anim+=dt*(actualSpeed/40);
    player.coyote=Math.max(0,player.coyote-dt);
    if (!player.grounded) { player.vy+=1580*dt; player.y+=player.vy*dt; }
    const worldPlayer=progress+PLAYER_X, feet=player.y+player.h;
    const onPlatform=platforms.some(p=>worldPlayer+player.w*.55>p.x && worldPlayer+player.w*.25<p.x+p.w);
    if(!player.grounded && player.vy>=0 && feet>=GROUND && onPlatform){player.y=GROUND-player.h;player.vy=0;player.grounded=true;player.coyote=.1;}
    else if(player.grounded && !onPlatform){player.grounded=false;player.coyote=0;}
    if(player.y>GROUND+85){kill('YOU FELL OFF THE BOOKSHELF.');return;}
    const px=worldPlayer+5, py=player.y+5, pw=player.w-10, ph=player.h-8;
    for(const h of hazards){
      if(h.x < worldPlayer-100 || h.x > worldPlayer+W) continue;
      const hy=h.type==='drone'?GROUND-102+Math.sin(worldTime*2+h.phase)*22:GROUND-h.h;
      const hw=h.type==='drone'?h.w:h.w, hh=h.h;
      if(px < h.x+hw-4 && px+pw > h.x+4 && py < hy+hh-3 && py+ph > hy+3){kill(h.type==='drone'?'CAMPUS SECURITY FOUND YOU.':'YOU ATE A RED CANDLE.');return;}
    }
    for(const c of pickups){
      if(c.got || Math.abs(c.x-worldPlayer)>80)continue;
      const cy=c.y+Math.sin(worldTime*3+c.phase)*5;
      if(Math.abs((worldPlayer+player.w/2)-c.x)<24 && Math.abs((player.y+player.h/2)-cy)<36){
        c.got=true;const value=1+Math.floor(heat*2);coins+=value;$('coinHud').textContent=String(coins).padStart(2,'0');sound('coin');burst(PLAYER_X+17,player.y+10,6,'#d7ff42');if(value>1)announce(`×${value} LEVERAGED COIN`);
      }
    }
    for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=250*dt;p.life-=dt;}
    particles=particles.filter(p=>p.life>0);
    $('distanceHud').textContent=Math.floor(progress).toLocaleString();$('timeHud').textContent=String(Math.ceil(60-elapsed));
    $('levFill').style.width=`${Math.min(100,heat*100)}%`;$('levReadout').textContent=`${(1+heat*2).toFixed(1)}×`;
    $('riskText').textContent=heat>.75?'RISK: MAX':heat>.4?'RISK: HIGH':heat>.05?'RISK: UP':'RISK: LOW';
    $('riskText').style.color=heat>.75?'#ff4d8d':heat>.4?'#ffb12a':'#d7ff42';
    if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('eventToast').classList.remove('show');}
    if(progress>=GOAL)finish(true);
  }
  function drawBackground() {
    const grad=ctx.createLinearGradient(0,0,0,H);grad.addColorStop(0,'#111a35');grad.addColorStop(.58,'#18203a');grad.addColorStop(1,'#111528');ctx.fillStyle=grad;ctx.fillRect(0,0,W,H);
    ctx.fillStyle='#f3f5ff';for(let i=0;i<55;i++){const x=(i*193+17)%W,y=(i*83+23)%300;ctx.globalAlpha=.25+((i*7)%7)*.09;ctx.fillRect(x,y,1.5,1.5);}ctx.globalAlpha=1;
    ctx.fillStyle='#fff5c8';ctx.globalAlpha=.11;ctx.beginPath();ctx.arc(786,125,48,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;ctx.fillStyle='#f7edc8';ctx.beginPath();ctx.arc(786,125,29,0,Math.PI*2);ctx.fill();ctx.fillStyle='#242d49';ctx.beginPath();ctx.arc(800,115,27,0,Math.PI*2);ctx.fill();
    drawBuildings(.17,355,'#202844',175);drawBuildings(.32,425,'#171f38',95);
    ctx.fillStyle='#b0d4ff';ctx.globalAlpha=.11;for(let i=0;i<22;i++){let x=((i*137-progress*.24)%1100+1100)%1100-50,y=355+(i%4)*17;ctx.fillRect(x,y,22,2);}ctx.globalAlpha=1;
    ctx.fillStyle='#192139';ctx.fillRect(0,455,W,45);ctx.strokeStyle='#303c5b';ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,455);ctx.lineTo(W,455);ctx.stroke();
    for(let i=0;i<10;i++){const x=((i*129-progress*.6)%1200+1200)%1200-100;ctx.fillStyle='#34415d';ctx.fillRect(x,444,3,11);ctx.fillStyle='#ff4d8d';ctx.fillRect(x-4,440,11,5);}
    ctx.fillStyle='#11182b';ctx.fillRect(0,GROUND,W,H-GROUND);
    ctx.fillStyle='#d7ff42';ctx.fillRect(0,GROUND,W,3);
    ctx.globalAlpha=.14;ctx.strokeStyle='#53627e';ctx.lineWidth=1;for(let x=-((progress*.6)%44);x<W;x+=44){ctx.beginPath();ctx.moveTo(x,GROUND+3);ctx.lineTo(x-38,H);ctx.stroke();}for(let y=530;y<H;y+=32){ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(W,y);ctx.stroke();}ctx.globalAlpha=1;
  }
  function drawBuildings(factor,base,color,width){
    const offset=progress*factor;ctx.fillStyle=color;
    for(let i=-1;i<9;i++){const bx=i*width-(offset%width), seed=(i+9);const bh=55+(seed*37%95);ctx.fillRect(bx,base-bh,width-7,bh);
      ctx.fillStyle='#d7ff42';for(let row=0;row<Math.floor(bh/20);row++)for(let col=0;col<3;col++)if((seed*11+row*3+col)%5===0)ctx.fillRect(bx+10+col*17,base-bh+12+row*20,5,7);ctx.fillStyle=color;
      if(i%3===0){ctx.fillRect(bx+width*.35,base-bh-17,6,17);ctx.fillStyle='#ff4d8d';ctx.fillRect(bx+width*.35-2,base-bh-20,10,4);ctx.fillStyle=color;}
    }
  }
  function drawWorld(){
    for(const p of platforms){const x=p.x-progress;if(x>W+50||x+p.w< -50)continue;ctx.fillStyle='#23304c';ctx.fillRect(x,GROUND,p.w,H-GROUND);ctx.fillStyle='#d7ff42';ctx.fillRect(x,GROUND,p.w,3);ctx.fillStyle='#35425f';for(let t=x+15;t<x+p.w;t+=34){ctx.fillRect(t,GROUND+13,17,2);}}
    for(const h of hazards){const x=h.x-progress;if(x < -70 || x>W+80)continue;
      if(h.type==='spike'){ctx.fillStyle='#ff426f';ctx.shadowColor='#ff426f';ctx.shadowBlur=10;ctx.beginPath();ctx.moveTo(x,GROUND);ctx.lineTo(x+h.w*.5,GROUND-h.h);ctx.lineTo(x+h.w,GROUND);ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#ffc1d3';ctx.fillRect(x+h.w*.48,GROUND-h.h+7,2,11);}
      else if(h.type==='crate'){ctx.fillStyle='#a64062';ctx.shadowColor='#ff4d8d';ctx.shadowBlur=9;ctx.fillRect(x,GROUND-h.h,h.w,h.h);ctx.shadowBlur=0;ctx.strokeStyle='#ff88ad';ctx.lineWidth=2;ctx.strokeRect(x+3,GROUND-h.h+3,h.w-6,h.h-6);ctx.beginPath();ctx.moveTo(x+6,GROUND-h.h+7);ctx.lineTo(x+h.w-6,GROUND-7);ctx.moveTo(x+h.w-6,GROUND-h.h+7);ctx.lineTo(x+6,GROUND-7);ctx.stroke();}
      else {const y=GROUND-102+Math.sin(worldTime*2+h.phase)*22;ctx.fillStyle='#ff4d8d';ctx.shadowColor='#ff4d8d';ctx.shadowBlur=13;ctx.fillRect(x,y,h.w,h.h);ctx.shadowBlur=0;ctx.fillStyle='#ffe9f0';ctx.fillRect(x+11,y+9,6,6);ctx.fillRect(x+31,y+9,6,6);ctx.strokeStyle='#ffa7c1';ctx.beginPath();ctx.moveTo(x+9,y-5);ctx.lineTo(x+15,y);ctx.moveTo(x+38,y-5);ctx.lineTo(x+32,y);ctx.stroke();}
    }
    for(const c of pickups){if(c.got)continue;const x=c.x-progress;if(x < -30||x>W+30)continue;const y=c.y+Math.sin(worldTime*3+c.phase)*5;ctx.save();ctx.translate(x,y);ctx.rotate(worldTime*1.7+c.phase);ctx.fillStyle='#d7ff42';ctx.shadowColor='#d7ff42';ctx.shadowBlur=13;ctx.beginPath();ctx.moveTo(0,-10);ctx.lineTo(8,0);ctx.lineTo(0,10);ctx.lineTo(-8,0);ctx.closePath();ctx.fill();ctx.shadowBlur=0;ctx.fillStyle='#28351a';ctx.fillRect(-1, -4,2,8);ctx.restore();}
  }
  function drawPlayer(){
    const bob=player.grounded?Math.abs(Math.sin(player.anim*2.1))*3:0, x=PLAYER_X,y=player.y+bob;
    if(boosting){ctx.globalAlpha=.28+heat*.35;ctx.fillStyle='#d7ff42';ctx.beginPath();ctx.ellipse(x+18,y+25,29,33,0,0,Math.PI*2);ctx.fill();ctx.globalAlpha=1;}
    // legs, jacket and head
    const stride=player.grounded?Math.sin(player.anim*2.1)*5:0;
    ctx.strokeStyle='#b9c6dc';ctx.lineWidth=6;ctx.lineCap='round';ctx.beginPath();ctx.moveTo(x+12,y+37);ctx.lineTo(x+10+stride,y+47);ctx.moveTo(x+24,y+37);ctx.lineTo(x+25-stride,y+47);ctx.stroke();
    ctx.fillStyle='#d7ff42';ctx.fillRect(x+7,y+16,23,24);ctx.fillStyle='#b8e52e';ctx.fillRect(x+10,y+19,17,4);ctx.fillStyle='#131a2b';ctx.font='bold 9px monospace';ctx.fillText('DU',x+12,y+32);
    ctx.fillStyle='#e9c6a5';ctx.beginPath();ctx.arc(x+19,y+10,10,0,Math.PI*2);ctx.fill();
    ctx.fillStyle='#ff4d8d';ctx.beginPath();ctx.moveTo(x+7,y+7);ctx.lineTo(x+10,y-1);ctx.lineTo(x+29,y-1);ctx.lineTo(x+32,y+7);ctx.closePath();ctx.fill();ctx.fillStyle='#ff80aa';ctx.fillRect(x+10,y+4,20,3);
    ctx.fillStyle='#182039';ctx.fillRect(x+23,y+10,3,2);
    if(boosting){ctx.fillStyle='#fff';ctx.font='bold 9px monospace';ctx.fillText(`${(1+heat*2).toFixed(1)}×`,x-3,y-8);}
  }
  function draw(){
    ctx.clearRect(0,0,W,H);drawBackground();drawWorld();
    if(player){drawPlayer();}
    for(const p of particles){ctx.globalAlpha=Math.max(0,p.life);ctx.fillStyle=p.color;ctx.fillRect(p.x,p.y,p.size,p.size); }ctx.globalAlpha=1;
    // decorative level marker
    if(state==='running'&&progress>0){const pct=Math.min(1,progress/GOAL);ctx.fillStyle='#29334a';ctx.fillRect(W-124,H-24,105,3);ctx.fillStyle='#d7ff42';ctx.fillRect(W-124,H-24,105*pct,3);ctx.fillStyle='#a9b4c8';ctx.font='8px monospace';ctx.fillText('BELL',W-162,H-20);}
  }
  function frame(now){const dt=lastTime?Math.max(0,(now-lastTime)/1000):0;lastTime=now;update(dt);draw();requestAnimationFrame(frame);}
  playButton.addEventListener('click',reset);
  $('resumeButton').addEventListener('click',togglePause);
  $('soundToggle').addEventListener('click',()=>{soundOn=!soundOn;$('soundToggle').classList.toggle('off',!soundOn);$('soundToggle').querySelector('b').textContent=soundOn?'ON':'OFF';});
  window.addEventListener('keydown',e=>{
    if(['Space','ArrowUp','ArrowDown'].includes(e.code))e.preventDefault();
    if(e.code==='Escape'){if(state==='running'||state==='paused')togglePause();return;}
    if(e.code==='Space'||e.code==='ArrowUp'||e.code==='KeyW'){if(!e.repeat)jump();}
    if(e.code==='KeyX'||e.code==='ShiftLeft'||e.code==='ShiftRight'){if(!e.repeat)setBoost(true);}
    if(e.code==='Enter'&&(state==='ready'||state==='lost'||state==='won'))reset();
  });
  window.addEventListener('keyup',e=>{if(['KeyX','ShiftLeft','ShiftRight'].includes(e.code))setBoost(false);});
  window.addEventListener('blur',()=>{if(state==='running')togglePause();});
  function bindTouch(button,down,up){button.addEventListener('pointerdown',e=>{e.preventDefault();button.classList.add('active');button.setPointerCapture(e.pointerId);down();});for(const ev of ['pointerup','pointercancel','lostpointercapture'])button.addEventListener(ev,e=>{button.classList.remove('active');up();});}
  bindTouch($('touchJump'),jump,()=>{});bindTouch($('touchLeverage'),()=>setBoost(true),()=>setBoost(false));
  canvas.addEventListener('pointerdown',e=>{if(state==='running'&&e.pointerType==='touch')jump();});
  buildWorld();player={y:GROUND-48,vy:0,w:35,h:48,grounded:true,coyote:.1,anim:0};requestAnimationFrame(frame);
})();
