{
/* ===================== OUTILS DATE ===================== */
const pad = n => String(n).padStart(2,"0");
const fmt = d => d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate());
// La journée de révision commence à 4 h : une session de 23 h qui déborde après minuit compte pour la veille.
const DAY_START_HOUR = 4;
const today = () => { const d = new Date(); if(d.getHours() < DAY_START_HOUR) d.setDate(d.getDate()-1); return fmt(d); };
const parse = s => { const [y,m,d]=s.split("-").map(Number); return new Date(y,m-1,d); };
const addDays = (s,n) => { const d=parse(s); d.setDate(d.getDate()+n); return fmt(d); };
const diffDays = (a,b) => Math.round((parse(b)-parse(a))/86400000);
const frDate = s => { try{ return parse(s).toLocaleDateString("fr-FR",{day:"numeric",month:"long"}); }catch(e){ return s; } };
const $ = id => document.getElementById(id);

/* ===================== ÉTAT (stocké uniquement sur l'appareil) ===================== */
// Ne jamais changer LS_KEY : c'est là qu'est rangée la progression des élèves. Les mises à jour de contenu la conservent.
const LS_KEY = "st2s-revisions-v1";
const DEFAULT_EXAM = "2027-06-15"; // hypothèse, réglable dans l'appli
const MAX_INTERVAL = 21; // aucune carte ne disparaît plus de 3 semaines
let state = {v:1, cards:{}, history:{}, settings:{newPerDay:20, examDate:DEFAULT_EXAM}, profile:{name:"",cls:""}, updatedAt:0};

function lsRead(){ try{ const s=localStorage.getItem(LS_KEY); return s?JSON.parse(s):null; }catch(e){ return null; } }
let lsOk = true;
function save(){
  state.updatedAt = Date.now();
  try{ localStorage.setItem(LS_KEY, JSON.stringify(state)); lsOk = true; }catch(e){ lsOk = false; }
  setSaveState();
}
function setSaveState(){ $("save-state").textContent = lsOk ? "Progression enregistrée sur cet appareil." : "Attention : ce navigateur n'enregistre pas la progression (navigation privée ?)."; }
const cs = id => state.cards[id];
const themeOf = id => THEMES.find(x=>x.id===id);
const groupOf = th => GROUPS.find(g=>g.id===th.g);
const colOf = th => groupOf(th).col;
const hasCards = tid => CARDS.some(k=>k.t===tid);
const hasCourse = tid => !!document.getElementById("cours-"+tid);
// Classe de l'élève : "bph1" (première), "bphT" (terminale) ou "all". Filtre les nouvelles cartes, le diagnostic et les listes.
const lvl = () => state.settings.level;
const inLevel = th => !lvl() || lvl()==="all" || th.g===lvl();
const LEVEL_NAMES = {bph1:"première", bphT:"terminale", all:"première et terminale"};
// Programme officiel : grand thème > sous-thème > notion (BO, dans data.js). Chaque carte porte sa notion (k.n).
const NOTIONS = {};
BO.forEach((gt,gi)=>gt.subs.forEach(st=>st.notions.forEach(([id,name])=>{ NOTIONS[id] = {id, name, st, gt, num:gi+1}; })));
const cardsOfNotions = ids => { const set = new Set(ids); return CARDS.filter(k=>set.has(k.n)); };
const gtInLevel = gt => !lvl() || lvl()==="all" || gt.g===lvl();

/* ===================== PLANIFICATION (SM-2 simplifié) ===================== */
function nextInterval(c, g){
  const reps = c ? c.reps : 0, ease = c ? c.ease : 2.5, iv = c ? c.interval : 0;
  if(g===0) return 0;
  let n;
  if(reps===0) n = [0,1,2,4][g];
  else if(reps===1) n = [0,2,4,7][g];
  else n = Math.round(iv * (g===1 ? 1.2 : g===2 ? ease : ease*1.3));
  if(reps>0 && n<=iv && g>1) n = iv+1;
  return Math.max(1, Math.min(MAX_INTERVAL, n));
}
function applyGrade(id, g, day){
  const t0 = day || today();
  const c = state.cards[id] || {reps:0, ease:2.5, interval:0, due:t0, lapses:0};
  const iv = nextInterval(c, g);
  if(g===0){ c.reps=0; c.lapses++; c.ease=Math.max(1.3, c.ease-0.2); c.interval=0; c.due=t0; }
  else { c.ease = Math.max(1.3, c.ease + [0,-0.15,0,0.15][g]); c.reps++; c.interval=iv; c.due=addDays(t0, iv); }
  c.last = t0;
  state.cards[id] = c;
}
const isMastered = c => c && c.reps>=3 && c.interval>=10;

/* ===================== SESSION ===================== */
const DAILY_CAP = 30;
function diagScore(tid){ const r = state.diag && state.diag.scores[tid]; return r ? r[0] : null; }
function themesByPriority(){
  const withCards = THEMES.filter(th => hasCards(th.id) && inLevel(th));
  if(!state.diag) return withCards;
  return withCards.slice().sort((a,b)=>(diagScore(a.id)??9)-(diagScore(b.id)??9));
}
function level(sc){ return sc<=1 ? ["p","Prioritaire"] : sc===2 ? ["m","À consolider"] : ["s","Solide"]; }
function buildDaily(){
  const t = today();
  const h = state.history[t] || {};
  const room = Math.max(0, DAILY_CAP - (h.dailyCards || 0));
  const due = CARDS.filter(k => cs(k.id) && cs(k.id).due <= t)
    .sort((a,b)=>cs(a.id).due.localeCompare(cs(b.id).due) || cs(b.id).interval-cs(a.id).interval)
    .slice(0, room);
  const doneToday = h.newSeen || 0;
  const newLimit = Math.min(Math.max(0, state.settings.newPerDay - doneToday), room - due.length);
  const byTheme = [];
  for(const th of themesByPriority()){
    const l = CARDS.filter(k => k.t===th.id && !cs(k.id));
    byTheme.push(l); if(state.diag && (diagScore(th.id)??9)<=1) byTheme.push(l);
  }
  const fresh = [];
  while(fresh.length < newLimit && byTheme.some(l=>l.length)){
    for(const l of byTheme){ if(l.length && fresh.length<newLimit) fresh.push(l.shift()); }
  }
  return [...fresh, ...due];
}
function buildTheme(tid){
  const t = today();
  const list = CARDS.filter(k=>k.t===tid);
  const due = list.filter(k=>cs(k.id) && cs(k.id).due<=t);
  const fresh = list.filter(k=>!cs(k.id));
  const rest = list.filter(k=>cs(k.id) && cs(k.id).due>t).sort((a,b)=>cs(a.id).due.localeCompare(cs(b.id).due));
  return [...due, ...fresh, ...rest].slice(0,15);
}

// Session « à la carte » : notions cochées par l'élève. Cartes à revoir d'abord, puis nouvelles (une notion après l'autre), puis les autres.
const PICK_SIZE = 20;
function buildPick(ids){
  const t = today();
  const list = cardsOfNotions(ids);
  const due = list.filter(k=>cs(k.id) && cs(k.id).due<=t).sort((a,b)=>cs(a.id).due.localeCompare(cs(b.id).due));
  const byNotion = ids.map(n=>list.filter(k=>k.n===n && !cs(k.id))).filter(l=>l.length);
  const fresh = [];
  while(byNotion.some(l=>l.length)) for(const l of byNotion) if(l.length) fresh.push(l.shift());
  const rest = list.filter(k=>cs(k.id) && cs(k.id).due>t).sort((a,b)=>cs(a.id).due.localeCompare(cs(b.id).due));
  const out = [...due, ...fresh, ...rest].slice(0, PICK_SIZE);
  return out.sort(()=>Math.random()-.5);
}

let S = null, qcmGrade = null;
function startSession(cards, label){
  if(!cards.length) return;
  S = {queue: cards.map(c=>({card:c, tries:0})), total: cards.length, done:0, ok:0, ko:0, isNewSeen:new Set(), counted:new Set(), label, scores:{}, day: today()};
  show("session"); renderCard();
}
// Thèmes dont le diagnostic manque (nouveaux thèmes ajoutés après le premier test)
const diagThemes = () => [...new Set(DIAG.map(d=>d.t))].filter(t=>hasCards(t) && inLevel(themeOf(t)));
const missingDiag = () => diagThemes().filter(t=>!(state.diag && state.diag.scores[t]));
function startDiag(all){
  const keep = all ? diagThemes() : missingDiag();
  const cards = DIAG.map((d,i)=>Object.assign({id:"diag-"+i, k:"q"}, d)).filter(d=>keep.includes(d.t));
  startSession(cards, "diag");
}
const current = () => S.queue[0];
function renderCard(){
  qcmGrade = null;
  const k = current().card; const th = themeOf(k.t);
  const tag = $("c-tag"); tag.textContent = NOTIONS[k.n] ? NOTIONS[k.n].name : th.name; tag.className = "tag "+colOf(th);
  $("c-q").innerHTML = k.q;
  const a = $("c-a"); a.innerHTML = k.a; a.hidden = true;
  $("c-verdict").hidden = true;
  const opts = $("c-opts"); opts.innerHTML = "";
  $("grades").hidden = true; $("btn-next").hidden = true;
  const reveal = $("btn-reveal");
  $("btn-idk").hidden = S.label!=="diag";
  if(k.k==="q"){
    reveal.hidden = true; opts.hidden = false;
    const order = k.o.map((_,i)=>i).sort(()=>Math.random()-.5);
    order.forEach(i=>{
      const b = document.createElement("button"); b.className="opt"; b.innerHTML=k.o[i]; b.dataset.i=i;
      b.addEventListener("click", ()=>answerQcm(i));
      opts.appendChild(b);
    });
  } else { reveal.hidden = false; opts.hidden = true; }
  $("c-think").hidden = k.k!=="f";
  $("kbd-hint").textContent = k.k==="q" ? "Clavier : 1 à 4 pour choisir une réponse, Entrée pour continuer." : "Clavier : Espace pour retourner la carte, 1 à 4 pour noter.";
  $("prog").style.width = Math.round(100*S.done/S.total)+"%";
  $("prog-txt").textContent = S.done+"/"+S.total;
}
function reveal(){
  const k = current().card; if(k.k!=="f") return;
  $("c-a").hidden = false; $("c-think").hidden = true; $("btn-reveal").hidden = true;
  const c = cs(k.id);
  document.querySelectorAll(".grade").forEach(b=>{
    const g = +b.dataset.g; const iv = nextInterval(c, g);
    b.querySelector("small").textContent = g===0 ? "aujourd'hui" : iv+" j";
  });
  $("grades").hidden = false;
}
function answerQcm(i){
  const k = current().card; if(qcmGrade!==null) return;
  const right = i===k.c;
  $("btn-idk").hidden = true;
  document.querySelectorAll(".opt").forEach(b=>{
    b.disabled = true;
    if(+b.dataset.i===k.c) b.classList.add("right");
    else if(+b.dataset.i===i) b.classList.add("wrong");
  });
  const v = $("c-verdict");
  v.textContent = right ? "Bonne réponse" : i<0 ? "Voici la réponse" : "Pas tout à fait";
  v.className = "verdict "+(right?"ok":"ko"); v.hidden = false;
  $("c-a").hidden = false; $("btn-next").hidden = false;
  qcmGrade = right ? 2 : 0;
}
function diagAnswer(g){
  const k = current().card;
  const r = S.scores[k.t] || (S.scores[k.t] = [0,0]);
  r[1]++; if(g>0) r[0]++;
  S.queue.shift(); S.done++;
  if(S.queue.length) renderCard(); else endDiag();
}
function endDiag(){
  $("end-flame").hidden = true;
  const old = (state.diag && state.diag.scores) || {};
  state.diag = {date: today(), scores: Object.assign({}, old, S.scores)};
  save();
  const tested = Object.keys(S.scores).map(themeOf).filter(Boolean).sort((a,b)=>S.scores[a.id][0]-S.scores[b.id][0]);
  const total = Object.values(S.scores).reduce((n,r)=>n+r[0],0);
  $("end-title").textContent = "Résultat du test diagnostique";
  $("end-desc").textContent = total+" bonne"+(total>1?"s":"")+" réponse"+(total>1?"s":"")+" sur "+S.total+". Voici tes thèmes, des plus fragiles aux plus solides. Les nouvelles cartes viendront d'abord des thèmes prioritaires, et l'onglet Apprendre les place en tête.";
  const box = $("end-res"); box.innerHTML = ""; box.hidden = false;
  for(const th of tested){
    const sc = S.scores[th.id][0]; const [cl,lab] = level(sc);
    const row = document.createElement("div"); row.className = "res-row";
    row.innerHTML = '<span class="name"></span><span class="num"></span><span class="bar"><i style="width:'+(100*sc/3)+'%;background:var(--'+(cl==="p"?"bad":cl==="m"?"stu":"ok")+')"></i></span>';
    row.querySelector(".name").textContent = th.name;
    row.querySelector(".num").textContent = sc+"/3";
    const chip = document.createElement("span"); chip.className = "chip "+cl; chip.textContent = lab; row.querySelector(".name").appendChild(chip);
    box.appendChild(row);
  }
  S = null; show("end");
}
function grade(g){
  if(S.label==="diag") return diagAnswer(g);
  const item = current(); const k = item.card; const t = S.day || today();
  const wasNew = !cs(k.id);
  applyGrade(k.id, g, t);
  const h = state.history[t] || (state.history[t] = {reviews:0, ok:0, newSeen:0, sessions:0});
  h.reviews++; if(g>0) h.ok++;
  if(wasNew && !S.isNewSeen.has(k.id)){ h.newSeen++; S.isNewSeen.add(k.id); }
  if(S.label==="daily" && !S.counted.has(k.id)){ h.dailyCards = (h.dailyCards||0)+1; S.counted.add(k.id); }
  S.queue.shift();
  if(g===0 && item.tries<2){ item.tries++; S.queue.splice(Math.min(3, S.queue.length), 0, item); S.ko++; }
  else { S.done++; if(g>0) S.ok++; }
  save();
  if(S.queue.length) renderCard(); else endSession();
}
function endSession(){
  $("end-res").hidden = true;
  const t = S.day || today();
  const h = state.history[t] || (state.history[t] = {reviews:0, ok:0, newSeen:0, sessions:0});
  const wasLit = !!h.sessions, wasDailyDone = !!h.dailyDone, oldBest = bestStreak();
  h.sessions++; if(S.label==="daily") h.dailyDone = true;
  save();
  const streak = computeStreak();
  const grew = !wasLit, milestone = grew && MILESTONES.includes(streak), record = grew && streak>1 && streak>oldBest;
  $("end-title").textContent = milestone ? streak+" jours de flamme !" : S.label==="daily" ? "Session du jour terminée" : "Session ciblée terminée";
  $("end-desc").textContent = S.total+" cartes révisées, "+S.ko+" à reprendre pendant la session. " +
    (grew ? (streak>1 ? "Ta flamme grandit : reviens demain pour la garder allumée." : "Ta flamme est allumée : reviens demain pour la faire grandir.")
          : "Ta flamme est déjà allumée pour aujourd'hui.");
  const ef = $("end-flame");
  ef.innerHTML = flameSvg(true)+'<div><b class="num"></b><span class="lab"></span></div>';
  ef.querySelector("b").textContent = streak;
  if(grew && streak>1){ const pl=document.createElement("span"); pl.className="plus"; pl.textContent="+1"; ef.querySelector("b").appendChild(pl); }
  ef.querySelector(".lab").textContent = streak>1 ? "jours de flamme d'affilée" : "jour de flamme";
  if(milestone || record){ const bd=document.createElement("span"); bd.className="badge"; bd.textContent = milestone ? "Nouveau palier" : "Nouveau record"; ef.querySelector("div").appendChild(document.createElement("br")); ef.querySelector("div").appendChild(bd); }
  ef.hidden = false;
  const label = S.label;
  S = null; show("end");
  // Confettis : à la fin de la session du jour (une fois par jour), et pour chaque palier ou record de flamme
  if((label==="daily" && !wasDailyDone) || milestone || record) confetti(milestone || record ? 260 : 150);
}
function quit(){ if(S) save(); S=null; show("home"); }

/* ===================== ACCUEIL ===================== */
function computeStreak(){
  let n=0, d=today();
  if(!(state.history[d]||{}).sessions) d = addDays(d,-1);
  while((state.history[d]||{}).sessions){ n++; d=addDays(d,-1); }
  return n;
}
// Flamme : allumée chaque jour où au moins une session est terminée (journée qui commence à 4 h).
const MILESTONES = [3,7,14,21,30,50,75,100,150,200,250,300,365];
const litOn = d => !!(state.history[d]||{}).sessions;
function bestStreak(){
  let best=0, run=0, prev=null;
  for(const d of Object.keys(state.history).filter(litOn).sort()){
    run = (prev && addDays(prev,1)===d) ? run+1 : 1; prev=d; if(run>best) best=run;
  }
  return best;
}
const FLAME_PATH_O = "M12 1c1.2 6 8 9.5 8 18a8 8 0 0 1-16 0c0-4.2 2.2-7 4.4-8.6-.2 3 1.2 5.2 3.2 5.6C10 11.3 9.6 6 12 1z";
const FLAME_PATH_I = "M12.4 16c.9 2.6 4 4 4 7.6a4.4 4.4 0 0 1-8.8 0c0-2.2 1.3-3.6 2.4-4.3.1 1.4.8 2.4 1.8 2.6-.7-2-.4-4 .6-5.9z";
const flameSvg = on => '<svg class="flame-ico'+(on?"":" off")+'" viewBox="0 0 24 32" aria-hidden="true"><path class="fo" d="'+FLAME_PATH_O+'"/><path class="fi" d="'+FLAME_PATH_I+'"/></svg>';
function renderFlame(){
  const t = today(), n = computeStreak(), lit = litOn(t), best = bestStreak();
  $("st-flame").innerHTML = flameSvg(lit);
  $("st-streak").textContent = n;
  $("st-streak-lab").textContent = n>1 ? "jours de flamme" : "jour de flamme";
  $("flame-stat").classList.toggle("lit", lit);
  $("flame-stat").title = lit ? "Flamme allumée aujourd'hui" : "Fais une session aujourd'hui pour allumer ta flamme";
  const week = $("flame-week"); week.innerHTML = "";
  const L = ["D","L","M","M","J","V","S"];
  for(let i=6;i>=0;i--){
    const d = addDays(t,-i), el = document.createElement("div");
    el.className = "flame-day"+(i===0?" is-today":"");
    el.innerHTML = flameSvg(litOn(d))+"<span></span>";
    el.querySelector("span").textContent = i===0 ? "auj." : L[parse(d).getDay()];
    el.title = frDate(d)+(litOn(d)?" : flamme allumée":"");
    week.appendChild(el);
  }
  const hint = $("flame-hint"); let txt, warn = false;
  if(lit){
    const next = MILESTONES.find(m=>m>n);
    txt = "Flamme allumée pour aujourd'hui."+(next ? " Encore "+(next-n)+" jour"+(next-n>1?"s":"")+" pour atteindre "+next+" jours." : "")+(best>1 ? " Record : "+best+" jours." : "");
  } else if(n>0){
    txt = "Ta flamme tient depuis "+n+" jour"+(n>1?"s":"")+". Fais une session aujourd'hui pour qu'elle ne s'éteigne pas !"; warn = true;
  } else if(best>0){
    txt = "Ta flamme s'est éteinte. Rallume-la avec une session aujourd'hui (ton record : "+best+" jour"+(best>1?"s":"")+")."; warn = true;
  } else {
    txt = "Termine une session pour allumer ta flamme, puis reviens chaque jour pour la faire grandir.";
  }
  hint.textContent = txt; hint.classList.toggle("warn", warn);
}

/* ===================== CONFETTIS (sans bibliothèque, fonctionne hors ligne) ===================== */
function confetti(n){
  try{
    if(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const cv = document.createElement("canvas"); cv.className = "confetti"; document.body.appendChild(cv);
    const ctx = cv.getContext("2d"), dpr = Math.min(2, window.devicePixelRatio||1);
    const W = innerWidth, H = innerHeight; cv.width = W*dpr; cv.height = H*dpr; ctx.scale(dpr,dpr);
    const cols = ["#f2a531","#e2541d","#2f7d4f","#1f5e74","#6fb8d1","#e0a167","#b43c3c","#f7d046"];
    const ps = [];
    for(let i=0;i<n;i++){
      const left = i%2===0, a = (left ? -60 : -120) + (Math.random()*40-20);
      const v = 9 + Math.random()*9, r = a*Math.PI/180;
      ps.push({x: left ? -10 : W+10, y: H*0.75, vx: Math.cos(r)*v*(W<500?.75:1), vy: Math.sin(r)*v, w: 6+Math.random()*6, h: 4+Math.random()*5,
        rot: Math.random()*6.28, vr: Math.random()*.3-.15, c: cols[i%cols.length], sh: Math.random()<.25, ph: Math.random()*6.28});
    }
    const t0 = performance.now();
    (function frame(now){
      const el = now - t0; ctx.clearRect(0,0,W,H);
      for(const p of ps){
        p.vy += .28; p.vx *= .985; p.vy *= .985; p.x += p.vx + Math.sin(el/300+p.ph)*.6; p.y += p.vy; p.rot += p.vr;
        ctx.save(); ctx.globalAlpha = Math.max(0, Math.min(1, (3600-el)/800));
        ctx.translate(p.x,p.y); ctx.rotate(p.rot); ctx.fillStyle = p.c;
        if(p.sh){ ctx.beginPath(); ctx.arc(0,0,p.h/1.6,0,6.28); ctx.fill(); }
        else ctx.fillRect(-p.w/2,-p.h/2*Math.abs(Math.cos(el/150+p.ph)),p.w,p.h*Math.abs(Math.cos(el/150+p.ph))+.5);
        ctx.restore();
      }
      if(el < 3600) requestAnimationFrame(frame); else cv.remove();
    })(t0);
  }catch(e){}
}
function chipFor(el, tid){
  const sc = diagScore(tid); if(sc===null) return;
  const [cl,lab]=level(sc); const chip=document.createElement("span"); chip.className="chip "+cl; chip.textContent=lab; el.appendChild(chip);
}
function groupHead(g){
  const head = document.createElement("div"); head.className="group-title";
  head.innerHTML = '<span class="dot" style="background:var(--'+g.col+')"></span><h2></h2>';
  head.querySelector("h2").textContent = g.name; return head;
}
/* ===================== PROGRAMME ET SÉLECTION « À LA CARTE » ===================== */
// Sélection gardée sur l'appareil (state.pick = ids de notions), pour la retrouver d'une fois sur l'autre.
const pickSet = () => new Set((state.pick||[]).filter(id=>NOTIONS[id]));
const openGT = new Set();
function stats(list){
  const m = list.filter(k=>isMastered(cs(k.id))).length, s = list.filter(k=>cs(k.id) && !isMastered(cs(k.id))).length;
  return {m, s, n:list.length};
}
function pickRow(cls, ids, name, st, extra){
  // Dans l'en-tête d'un grand thème, seul le clic sur la case coche : le reste du titre ouvre ou ferme le thème.
  const row = document.createElement(cls==="gt-row" ? "div" : "label"); row.className = "pk "+cls;
  row.innerHTML = '<input type="checkbox"><span class="name"></span><span class="count num"></span>'+(st.n?bar(st.m,st.s,st.n):"");
  const cb = row.querySelector("input"); cb.dataset.ids = ids.join(" "); cb.disabled = !ids.length;
  row.querySelector(".name").textContent = name; if(extra) extra(row.querySelector(".name"));
  row.querySelector(".count").textContent = st.n ? st.m+"/"+st.n : "à venir";
  if(!ids.length) row.classList.add("off");
  return row;
}
function renderPicker(){
  const box = $("themes"); box.innerHTML = "";
  for(const g of GROUPS.slice().reverse().filter(g=>!lvl() || lvl()==="all" || g.id===lvl())){
    box.appendChild(groupHead(g));
    BO.forEach((gt,gi)=>{
      if(gt.g!==g.id) return;
      const allIds = gt.subs.flatMap(st=>st.notions.map(n=>n[0])).filter(id=>cardsOfNotions([id]).length);
      const d = document.createElement("details"); d.className = "gt"; d.dataset.gt = gt.id;
      d.open = openGT.has(gt.id);
      d.addEventListener("toggle", ()=>{ d.open ? openGT.add(gt.id) : openGT.delete(gt.id); });
      const sum = document.createElement("summary");
      const head = pickRow("gt-row", allIds, gt.name, stats(cardsOfNotions(allIds)), el=>{
        const e = document.createElement("span"); e.className = "gt-num"; e.textContent = "Thème "+(gi+1); el.prepend(e);
      });
      sum.appendChild(head); d.appendChild(sum);
      const inner = document.createElement("div"); inner.className = "gt-body";
      for(const st of gt.subs){
        const ids = st.notions.map(n=>n[0]).filter(id=>cardsOfNotions([id]).length);
        const sub = document.createElement("div"); sub.className = "st";
        sub.appendChild(pickRow("st-row", ids, st.name, stats(cardsOfNotions(ids))));
        for(const [id,name] of st.notions){
          const list = cardsOfNotions([id]);
          sub.appendChild(pickRow("nt-row", list.length?[id]:[], name, stats(list), el=>{
            const ts = [...new Set(list.map(k=>k.t))]; if(ts.length===1 && (diagScore(ts[0])??9)<=1) chipFor(el, ts[0]);
          }));
        }
        inner.appendChild(sub);
      }
      d.appendChild(inner); box.appendChild(d);
    });
  }
  box.querySelectorAll("input[data-ids]").forEach(cb=>cb.addEventListener("change", ()=>{
    const sel = pickSet(); const ids = cb.dataset.ids.split(" ").filter(Boolean);
    for(const id of ids) cb.checked ? sel.add(id) : sel.delete(id);
    state.pick = [...sel]; save(); syncPick();
  }));
  syncPick();
  $("btn-pick-open").textContent = openGT.size ? "Tout replier" : "Tout déplier";
}
function syncPick(){
  const sel = pickSet();
  $("themes").querySelectorAll("input[data-ids]").forEach(cb=>{
    const ids = cb.dataset.ids.split(" ").filter(Boolean); const n = ids.filter(id=>sel.has(id)).length;
    cb.checked = !!ids.length && n===ids.length; cb.indeterminate = n>0 && n<ids.length;
  });
  // Ne garder que les notions visibles pour la classe choisie
  const ids = [...sel].filter(id=>gtInLevel(NOTIONS[id].gt) && cardsOfNotions([id]).length);
  const n = cardsOfNotions(ids).length;
  $("pick-bar").hidden = !ids.length;
  $("pick-txt").textContent = ids.length+" notion"+(ids.length>1?"s":"")+" cochée"+(ids.length>1?"s":"")+" · "+n+" carte"+(n>1?"s":"");
  $("btn-pick").textContent = "Réviser ("+Math.min(n,PICK_SIZE)+" cartes)";
}
function startPick(){
  const ids = (state.pick||[]).filter(id=>NOTIONS[id] && gtInLevel(NOTIONS[id].gt));
  startSession(buildPick(ids), "pick");
}

function renderHome(){
  const t = today();
  const left = diffDays(t, state.settings.examDate);
  $("st-countdown").textContent = left>=0 ? "J-"+left : "—";
  renderFlame();
  const daily = buildDaily();
  const nDue = daily.filter(k=>cs(k.id)).length, nNew = daily.length-nDue;
  const done = (state.history[t]||{}).dailyDone;
  const btn = $("btn-start"), desc = $("today-desc");
  $("today-done").hidden = !(done && !daily.length);
  if(daily.length){
    const min = Math.max(1, Math.round(daily.length*25/60));
    const parts = [];
    if(nDue) parts.push(nDue+" carte"+(nDue>1?"s":"")+" à revoir");
    if(nNew) parts.push(nNew+" nouvelle"+(nNew>1?"s":"")+" carte"+(nNew>1?"s":""));
    desc.textContent = parts.join(" et ")+", environ "+min+" min.";
    btn.disabled = false; btn.textContent = done ? "Continuer la session" : "Commencer la session du jour";
  } else {
    const capped = ((state.history[t]||{}).dailyCards||0) >= DAILY_CAP;
    desc.textContent = capped ? "Tes "+DAILY_CAP+" cartes du jour sont faites. La suite est reportée aux prochains jours." : done ? "Rien d'autre à revoir aujourd'hui." : "Aucune carte à revoir aujourd'hui.";
    btn.disabled = true; btn.textContent = "Commencer la session du jour";
  }
  // Diagnostic : premier test, ou mini-test sur les thèmes ajoutés depuis
  // Choix de la classe (nouvel élève), avant tout diagnostic
  $("level-box").hidden = !!lvl();
  const miss = lvl() ? missingDiag() : [];
  $("diag-box").hidden = !miss.length;
  if(miss.length){
    const first = !state.diag;
    $("diag-title").textContent = first ? "Commence par le test diagnostique" : "Nouveaux thèmes : fais le mini-test";
    $("diag-desc").textContent = (first ? "" : miss.map(x=>themeOf(x).name).join(", ")+". ") + miss.length*3+" questions, environ "+Math.max(2,miss.length*2)+" min. Réponds « Je ne sais pas » plutôt que de deviner : le résultat sera plus juste, et l'appli donnera la priorité à tes thèmes les plus faibles.";
    $("btn-diag").textContent = first ? "Faire le test diagnostique" : "Faire le mini-test";
  }
  renderPicker();
  $("set-new").value = String(state.settings.newPerDay);
  $("set-exam").value = state.settings.examDate;
  $("set-level").value = lvl() || "all";
  $("set-name").value = state.profile.name || "";
  $("set-class").value = state.profile.cls || "";
  setSaveState();
}

/* ===================== COURS (inclus dans la page, lisibles hors ligne) ===================== */
let currentCourse = null;
function renderCourses(){
  const box = $("course-list"); box.innerHTML = "";
  for(const g of GROUPS.slice().reverse().filter(g=>!lvl() || lvl()==="all" || g.id===lvl())){
    box.appendChild(groupHead(g));
    BO.forEach((gt,gi)=>{
      if(gt.g!==g.id) return;
      const h = document.createElement("div"); h.className = "course-gt";
      h.innerHTML = '<span class="gt-num"></span><span></span>';
      h.firstChild.textContent = "Thème "+(gi+1); h.lastChild.textContent = gt.name;
      box.appendChild(h);
      const ths = THEMES.filter(th=>th.bo===gt.id && hasCourse(th.id));
      const order = state.diag ? ths.slice().sort((a,b)=>(diagScore(a.id)??9)-(diagScore(b.id)??9)) : ths;
      for(const th of order){
        const b = document.createElement("button"); b.className = "theme";
        b.innerHTML = '<span class="name"></span><span class="count"></span>';
        b.querySelector(".name").textContent = th.name; chipFor(b.querySelector(".name"), th.id);
        b.querySelector(".count").textContent = (state.read||{})[th.id] ? "lu" : "à lire";
        b.addEventListener("click", ()=>openCourse(th.id));
        box.appendChild(b);
      }
      if(!ths.length){ const d = document.createElement("div"); d.className = "soon"; d.textContent = "Cours à venir."; box.appendChild(d); }
    });
  }
}
function openCourse(tid){
  currentCourse = tid;
  const th = themeOf(tid);
  const tag = $("course-tag"); tag.textContent = groupOf(th).name; tag.className = "tag "+colOf(th);
  $("course-title").textContent = th.name;
  $("course-body").innerHTML = document.getElementById("cours-"+tid).innerHTML;
  const n = CARDS.filter(k=>k.t===tid).length;
  $("btn-course-study").textContent = n ? "Réviser ce thème ("+Math.min(n,15)+" cartes)" : "Pas encore de cartes pour ce thème";
  $("btn-course-study").disabled = !n;
  state.read = state.read || {}; state.read[tid] = today(); save();
  show("course");
}

/* ===================== CODE À DONNER AU PROFESSEUR ===================== */
const b64e = str => { const bytes = new TextEncoder().encode(str); let bin=""; bytes.forEach(b=>bin+=String.fromCharCode(b)); return btoa(bin).replace(/\+/g,"-").replace(/\//g,"_").replace(/=+$/,""); };
const b64d = s => { s=s.replace(/-/g,"+").replace(/_/g,"/"); while(s.length%4) s+="="; const bin=atob(s); return new TextDecoder().decode(Uint8Array.from(bin,c=>c.charCodeAt(0))); };
const hash4 = s => { let h=7; for(const ch of s) h=(h*31+ch.charCodeAt(0))%1679616; return h.toString(36).padStart(4,"0"); };
function progressSummary(){
  const t = today(); let a30=0, r7=0, rev30=0, ok30=0;
  for(let i=0;i<30;i++){ const h = state.history[addDays(t,-i)]; if(!h) continue; if(h.sessions||h.reviews) a30++; if(i<7) r7+=h.reviews||0; rev30+=h.reviews||0; ok30+=h.ok||0; }
  const th = {};
  for(const x of THEMES){ const list = CARDS.filter(k=>k.t===x.id); if(!list.length) continue;
    th[x.id] = [list.filter(k=>isMastered(cs(k.id))).length, list.filter(k=>cs(k.id)&&!isMastered(cs(k.id))).length, list.length]; }
  const dg = {}; if(state.diag) for(const [k,v] of Object.entries(state.diag.scores)) dg[k]=v[0];
  return {v:1, n:state.profile.name||"", c:state.profile.cls||"", lv:lvl()||"", d:t, s:computeStreak(), a30, r7, ok:rev30?Math.round(100*ok30/rev30):null, dd:state.diag?state.diag.date:null, dg, th};
}
function makeCode(){ const p = b64e(JSON.stringify(progressSummary())); return "ST2S-"+p+"-"+hash4(p); }
function readCodes(text){
  const out = [], bad = [];
  for(const m of text.matchAll(/ST2S-([A-Za-z0-9_-]+)-([0-9a-z]{4})/g)){
    try{ if(hash4(m[1])!==m[2]) throw 0; const o = JSON.parse(b64d(m[1])); if(!o || o.v!==1 || !o.th) throw 0; out.push(o); }
    catch(e){ bad.push(m[0].slice(0,18)+"…"); }
  }
  return {out, bad};
}

/* ===================== SAUVEGARDE PAR FICHIER ===================== */
function download(name, content, type){
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([content], {type}));
  a.download = name; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); }, 1000);
}

/* ===================== ESPACE PROFESSEUR ===================== */
const PROF_KEY = "st2s-prof-v1";
let prof = {students:{}};
try{ const s = localStorage.getItem(PROF_KEY); if(s) prof = JSON.parse(s); }catch(e){}
const saveProf = () => { try{ localStorage.setItem(PROF_KEY, JSON.stringify(prof)); }catch(e){} };
const stuKey = o => ((o.n||"?")+"|"+(o.c||"")).toLowerCase().trim();
function profMsg(t, err){ const m=$("prof-msg"); m.textContent=t; m.className="msg"+(err?" err":""); m.hidden=!t; }
function bar(m,s,n){ return '<span class="bar"><i style="width:'+(n?100*m/n:0)+'%;background:var(--accent)"></i><i style="width:'+(n?100*s/n:0)+'%;background:var(--accent-soft)"></i></span>'; }
function renderProf(){
  const list = Object.values(prof.students).sort((a,b)=>(a.c||"").localeCompare(b.c||"") || (a.n||"").localeCompare(b.n||""));
  const sum = $("prof-sum"), box = $("prof-list"); sum.innerHTML = ""; box.innerHTML = "";
  $("btn-prof-clear").hidden = $("btn-prof-csv").hidden = $("btn-prof-copy").hidden = !list.length;
  if(!list.length){ box.innerHTML = '<div class="soon">Aucun élève pour l\'instant. Les codes collés apparaîtront ici, avec un bilan de classe par thème.</div>'; return; }
  // Bilan de classe : diagnostic moyen et maîtrise moyenne par thème
  const tids = THEMES.map(t=>t.id).filter(id=>list.some(o=>o.th[id]||o.dg[id]!=null));
  sum.appendChild(groupHead({col:"sv", name:"Bilan de classe ("+list.length+" élève"+(list.length>1?"s":"")+")"}));
  const tbl = document.createElement("div"); tbl.className = "stu";
  for(const id of tids){
    const dgs = list.map(o=>o.dg[id]).filter(v=>v!=null);
    const avg = dgs.length ? dgs.reduce((a,b)=>a+b,0)/dgs.length : null;
    const mast = list.filter(o=>o.th[id]).map(o=>o.th[id][0]/o.th[id][2]);
    const pm = mast.length ? Math.round(100*mast.reduce((a,b)=>a+b,0)/mast.length) : 0;
    const row = document.createElement("div"); row.className = "stu-row";
    row.innerHTML = '<span class="nm"></span><span class="num"></span>'+bar(pm,0,100);
    row.querySelector(".nm").textContent = (themeOf(id)||{name:id}).name;
    row.querySelector(".num").textContent = (avg==null?"diag –":"diag "+avg.toFixed(1).replace(".",",")+"/3")+" · "+pm+" % maîtrisé";
    tbl.appendChild(row);
  }
  sum.appendChild(tbl);
  box.appendChild(groupHead({col:"stu", name:"Par élève"}));
  for(const o of list){
    const card = document.createElement("div"); card.className = "stu";
    card.innerHTML = '<div class="stu-head"><b></b><span class="stu-meta"></span></div><div class="stu-meta reg"></div>';
    card.querySelector("b").textContent = (o.n||"Sans nom")+(o.c?" ("+o.c+")":"");
    card.querySelector(".stu-head .stu-meta").textContent = (o.lv&&LEVEL_NAMES[o.lv]?LEVEL_NAMES[o.lv]+" · ":"")+"code du "+frDate(o.d);
    card.querySelector(".reg").textContent = "Actif "+o.a30+" jour"+(o.a30>1?"s":"")+" sur 30 · série "+o.s+" j · "+o.r7+" cartes cette semaine"+(o.ok!=null?" · "+o.ok+" % de réussite":"")+(o.dd?"":" · diagnostic non fait");
    for(const id of THEMES.map(t=>t.id).filter(id=>o.th[id])){
      const [m,s,n] = o.th[id];
      const row = document.createElement("div"); row.className = "stu-row";
      row.innerHTML = '<span class="nm"></span><span class="num"></span>'+bar(m,s,n);
      const nm = row.querySelector(".nm"); nm.textContent = (themeOf(id)||{name:id}).name;
      if(o.dg[id]!=null){ const [cl,lab]=level(o.dg[id]); const c=document.createElement("span"); c.className="chip "+cl; c.textContent=lab; nm.appendChild(c); }
      row.querySelector(".num").textContent = m+"/"+n;
      card.appendChild(row);
    }
    const del = document.createElement("button"); del.className = "linkbtn"; del.textContent = "Retirer cet élève";
    del.addEventListener("click", ()=>{ if(del.dataset.armed){ delete prof.students[stuKey(o)]; saveProf(); renderProf(); } else { del.dataset.armed="1"; del.textContent="Confirmer le retrait"; } });
    card.appendChild(del);
    box.appendChild(card);
  }
}
function profTable(sep){
  const list = Object.values(prof.students);
  const tids = THEMES.map(t=>t.id).filter(id=>list.some(o=>o.th[id]||o.dg[id]!=null));
  const head = ["Élève","Classe","Date du code","Jours actifs (30 j)","Série (j)","Cartes (7 j)","Réussite (%)"];
  for(const id of tids){ const n=(themeOf(id)||{name:id}).name; head.push(n+" : diagnostic /3", n+" : maîtrisées", n+" : en cours", n+" : total"); }
  const rows = [head];
  for(const o of list){
    const r = [o.n, o.c, o.d, o.a30, o.s, o.r7, o.ok ?? ""];
    for(const id of tids){ const t = o.th[id]||["","",""]; r.push(o.dg[id] ?? "", t[0], t[1], t[2]); }
    rows.push(r);
  }
  const cell = v => { v = String(v ?? ""); return /[";\t\n]/.test(v) ? '"'+v.replace(/"/g,'""')+'"' : v; };
  return rows.map(r=>r.map(cell).join(sep)).join("\r\n");
}

/* ===================== NAVIGATION ===================== */
const VIEWS = ["home","session","end","courses","course","prof"];
function show(v){
  for(const id of VIEWS) $(id).hidden = id!==v;
  $("tabs").hidden = !["home","courses","course"].includes(v);
  $("tab-home").setAttribute("aria-current", v==="home"?"page":"false");
  $("tab-courses").setAttribute("aria-current", (v==="courses"||v==="course")?"page":"false");
  if(v!=="session") qcmGrade = null;
  if(v==="courses") renderCourses();
  if(v==="home") renderHome();
  if(v==="prof") renderProf();
  window.scrollTo(0,0);
}
$("btn-start").addEventListener("click", ()=>startSession(buildDaily(), "daily"));
$("btn-pick").addEventListener("click", startPick);
$("btn-pick-clear").addEventListener("click", ()=>{ state.pick = []; save(); syncPick(); });
$("btn-pick-open").addEventListener("click", ()=>{
  const open = openGT.size===0; $("themes").querySelectorAll("details.gt").forEach(d=>d.open = open);
  $("btn-pick-open").textContent = open ? "Tout replier" : "Tout déplier";
});
$("btn-reveal").addEventListener("click", reveal);
$("btn-diag").addEventListener("click", ()=>startDiag(false));
$("btn-rediag").addEventListener("click", ()=>startDiag(true));
$("btn-idk").addEventListener("click", ()=>answerQcm(-1));
$("card").addEventListener("click", e=>{ if(S && current().card.k==="f" && $("c-a").hidden && !e.target.closest("button")) reveal(); });
document.querySelectorAll(".grade").forEach(b=>b.addEventListener("click", ()=>grade(+b.dataset.g)));
$("btn-next").addEventListener("click", ()=>{ const g=qcmGrade; qcmGrade=null; grade(g); });
$("btn-quit").addEventListener("click", quit);
$("tab-home").addEventListener("click", ()=>show("home"));
$("tab-courses").addEventListener("click", ()=>show("courses"));
$("btn-course-back").addEventListener("click", ()=>show("courses"));
$("btn-course-study").addEventListener("click", ()=>{ if(currentCourse) startSession(buildTheme(currentCourse), "theme"); });
$("btn-home").addEventListener("click", ()=>show("home"));
$("set-new").addEventListener("change", e=>{ state.settings.newPerDay=+e.target.value; save(); renderHome(); });
function setLevel(v){ state.settings.level=v; save(); renderHome(); }
$("set-level").addEventListener("change", e=>setLevel(e.target.value));
document.querySelectorAll("[data-level]").forEach(b=>b.addEventListener("click", ()=>setLevel(b.dataset.level)));
$("set-exam").addEventListener("change", e=>{ if(e.target.value){ state.settings.examDate=e.target.value; save(); renderHome(); } });
$("set-name").addEventListener("change", e=>{ state.profile.name=e.target.value.trim(); save(); });
$("set-class").addEventListener("change", e=>{ state.profile.cls=e.target.value.trim(); save(); });
$("btn-code").addEventListener("click", ()=>{
  state.profile.name=$("set-name").value.trim(); state.profile.cls=$("set-class").value.trim(); save();
  if(!state.profile.name){ $("copy-msg").textContent=""; $("code-box").hidden=false; $("code-out").textContent="Indique d'abord ton prénom et ton nom, pour que ton professeur sache de qui vient le code."; return; }
  $("code-out").textContent = makeCode(); $("code-box").hidden = false; $("copy-msg").textContent = "";
});
$("btn-copy").addEventListener("click", async ()=>{
  const t = $("code-out").textContent;
  try{ await navigator.clipboard.writeText(t); $("copy-msg").textContent = "Code copié. Colle-le dans un message à ton professeur."; }
  catch(e){ const r=document.createRange(); r.selectNodeContents($("code-out")); const s=getSelection(); s.removeAllRanges(); s.addRange(r); $("copy-msg").textContent = "Le code est sélectionné : copie-le avec le menu de ton téléphone."; }
});
$("btn-export").addEventListener("click", ()=>{
  try{ download("revisions-st2s-sauvegarde-"+today()+".json", JSON.stringify(state), "application/json"); $("backup-msg").textContent = "Fichier de sauvegarde téléchargé. Garde-le pour le restaurer sur un autre appareil."; }
  catch(e){ $("backup-msg").textContent = "Le téléchargement n'est pas possible ici."; }
});
$("file-import").addEventListener("change", async e=>{
  const f = e.target.files[0]; if(!f) return;
  try{ const s = JSON.parse(await f.text()); if(!s || s.v!==1 || !s.cards) throw 0; adopt(s); save(); renderHome(); $("backup-msg").textContent = "Progression restaurée."; }
  catch(err){ $("backup-msg").textContent = "Ce fichier n'est pas une sauvegarde de l'appli."; }
  e.target.value = "";
});
$("btn-prof").addEventListener("click", ()=>show("prof"));
$("btn-prof-back").addEventListener("click", ()=>show("home"));
$("btn-prof-add").addEventListener("click", ()=>{
  const {out, bad} = readCodes($("prof-in").value);
  let added = 0;
  for(const o of out){ const k = stuKey(o); const old = prof.students[k]; if(!old || old.d<=o.d){ prof.students[k]=o; added++; } }
  saveProf(); renderProf();
  if(!out.length && !bad.length) profMsg("Aucun code trouvé. Un code commence par ST2S-.", true);
  else profMsg(added+" code"+(added>1?"s":"")+" ajouté"+(added>1?"s":"")+"."+(bad.length?" "+bad.length+" code(s) incomplet(s) ou mal copié(s) : "+bad.join(", "):""), !!bad.length);
  if(out.length && !bad.length) $("prof-in").value = "";
});
$("btn-prof-csv").addEventListener("click", ()=>{
  try{ download("progres-classe-st2s-"+today()+".csv", "﻿"+profTable(";"), "text/csv;charset=utf-8"); profMsg("Fichier téléchargé : il s'ouvre dans Excel."); }
  catch(e){ profMsg("Le téléchargement n'est pas possible ici : utilise « Copier le tableau » puis colle dans Excel.", true); }
});
$("btn-prof-copy").addEventListener("click", async ()=>{
  try{ await navigator.clipboard.writeText(profTable("\t")); profMsg("Tableau copié : colle-le dans une feuille Excel (Ctrl+V)."); }
  catch(e){ profMsg("La copie n'a pas fonctionné sur cet appareil.", true); }
});
$("btn-prof-clear").addEventListener("click", e=>{
  const b = e.currentTarget;
  if(b.dataset.armed){ prof = {students:{}}; saveProf(); b.dataset.armed=""; b.textContent="Effacer tous les élèves"; renderProf(); profMsg(""); }
  else { b.dataset.armed="1"; b.textContent="Confirmer : tout effacer"; }
});
document.addEventListener("keydown", e=>{
  if(!S || e.target.closest("select,input,textarea")) return;
  const k = current().card;
  if(k.k==="f"){
    if((e.key===" "||e.key==="Enter") && !$("btn-reveal").hidden){ e.preventDefault(); reveal(); }
    else if(["1","2","3","4"].includes(e.key) && !$("grades").hidden){ grade(+e.key-1); }
  } else {
    if(["1","2","3","4"].includes(e.key) && qcmGrade===null){ const b=document.querySelectorAll(".opt")[+e.key-1]; if(b) b.click(); }
    else if(e.key==="Enter" && qcmGrade!==null){ e.preventDefault(); $("btn-next").click(); }
  }
});

/* ===================== DÉMARRAGE ===================== */
function adopt(s){
  if(s && s.v===1){
    state = Object.assign(state, s);
    state.settings = Object.assign({newPerDay:20, examDate:DEFAULT_EXAM}, s.settings||{});
    state.profile = Object.assign({name:"",cls:""}, s.profile||{});
    // Élèves qui utilisaient l'appli avant l'ajout de la première : ils étaient en terminale
    if(!state.settings.level && (state.diag || Object.keys(state.cards||{}).length)) state.settings.level = "bphT";
  }
}
adopt(lsRead());
show("home");
// Demande au navigateur de ne pas effacer les données de l'appli
try{ if(navigator.storage && navigator.storage.persist) navigator.storage.persist(); }catch(e){}
// Décompte anonyme (GoatCounter, sans cookie ni donnée personnelle) : un seul signal par appareil
// à la première ouverture, et un autre la première fois que l'appli est lancée depuis l'écran d'accueil.
const GC_CODE = "revisions-st2s"; // code du compte GoatCounter de la professeure ; vide = aucun décompte
function countOnce(flag, path, title){
  try{
    if(!GC_CODE || !/github\.io$/.test(location.hostname) || localStorage.getItem(flag)) return;
    const img = new Image();
    img.onload = ()=>{ try{ localStorage.setItem(flag, today()); }catch(e){} }; // hors ligne : nouvel essai à la prochaine ouverture
    img.src = "https://"+GC_CODE+".goatcounter.com/count?e=true&p="+encodeURIComponent(path)+"&t="+encodeURIComponent(title)+"&rnd="+Math.random().toString(36).slice(2);
  }catch(e){}
}
const standalone = (window.matchMedia && matchMedia("(display-mode: standalone)").matches) || navigator.standalone === true;
countOnce("st2s-count-open", "premiere-ouverture", "Première ouverture sur un appareil");
if(standalone) countOnce("st2s-count-install", "installation", "Lancée depuis l'écran d'accueil");
// Version installée (hors ligne) : le service worker n'existe que sur le site d'hébergement
try{ if("serviceWorker" in navigator && location.protocol==="https:" && !/claude/.test(location.hostname)) navigator.serviceWorker.register("sw.js"); }catch(e){}
}
