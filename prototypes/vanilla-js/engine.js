// Battle Engine v2.1 - Vanilla JS combat prototype
// Loads after data.js. Sandbox/reference implementation only; not the selected production runtime.
(function (root) {
  'use strict';
  var GAME_CONFIG=root.GAME_CONFIG, HEROES=root.HEROES, COMBOS=root.COMBOS, STRATAGEMS=root.STRATAGEMS;
  if (!GAME_CONFIG || !HEROES || !COMBOS || !STRATAGEMS) throw new Error('BattleEngine requires GAME_CONFIG, HEROES, COMBOS and STRATAGEMS from data.js');
  var PLAYER_KEY='3q_player_team_v2', ENEMY_KEY='3q_enemy_team_v2';
  var FRONT_ROW=GAME_CONFIG.FRONT_ROW || [0,1,2], BACK_ROW=GAME_CONFIG.BACK_ROW || [3,4,5];
  var COLUMNS=GAME_CONFIG.COLUMNS || [[0,3],[1,4],[2,5]];

  function heroById(id){return HEROES.find(function(x){return x.id===id;})||null;}
  function stratagemById(id){return id?STRATAGEMS.find(function(x){return x.id===id;})||null:null;}
  function comboById(id){return id?COMBOS.find(function(x){return x.id===id;})||null:null;}
  function rage(unit,n){if(unit&&unit.alive)unit.rage=Math.max(0,Math.min(GAME_CONFIG.MAX_RAGE,unit.rage+n));}
  function getDefaultTeams(){return {
    playerTeam:[
      {heroId:'luu_bi',level:1,stratagemId:'tu_kham'},
      {heroId:'quan_vu',level:1,stratagemId:'hut_mau'},
      {heroId:'gia_cat_luong',level:1,stratagemId:null},
      {heroId:'chu_du',level:1,stratagemId:'du_du'},
      {heroId:'tieu_kieu',level:1,stratagemId:null},
      {heroId:'hoa_da',level:1,stratagemId:'truy_kich'}],
    enemyTeam:[
      {heroId:'tao_thao',level:1,stratagemId:null},
      {heroId:'ha_hau_don',level:1,stratagemId:'vo_dich_thuan'},
      {heroId:'quach_gia',level:1,stratagemId:'tram_mac'},
      {heroId:'lu_bo',level:1,stratagemId:null},
      {heroId:'dieu_thuyen',level:1,stratagemId:null},
      {heroId:'ton_quyen',level:1,stratagemId:null}]
  };}
  function saveTeams(p,e){try{root.localStorage.setItem(PLAYER_KEY,JSON.stringify(p));root.localStorage.setItem(ENEMY_KEY,JSON.stringify(e));return true;}catch(_){return false;}}
  function loadTeams(){try{var p=JSON.parse(root.localStorage.getItem(PLAYER_KEY)||'null'),e=JSON.parse(root.localStorage.getItem(ENEMY_KEY)||'null');if(Array.isArray(p)&&Array.isArray(e)&&p.length===6&&e.length===6)return{playerTeam:p,enemyTeam:e};}catch(_){}return getDefaultTeams();}
  function inheritHero(team,slot,id){if(!Array.isArray(team)||slot<0||slot>=6||!team[slot])return team;team[slot]={heroId:id,level:team[slot].level,stratagemId:team[slot].stratagemId};return team;}
  function emptyStatuses(){return{armorBreakTurns:0,armorBreakAmount:0,silenceTurns:0,stunTurns:0,burnTurns:0,burnAtkRatio:0,burnSourceAtk:0,shieldAmount:0,shieldTurns:0,counterStanceTurns:0,counterStanceAtkRatio:0,buffTurns:0,buffAtkRatio:0,buffDefRatio:0,critBonusTurns:0,critBonus:0,appliedAtAction:Object.create(null)};}
  function createUnit(slotData,side,slot){
    if(!slotData)return null;var h=heroById(slotData.heroId);if(!h)return null;
    var level=Math.max(1,Number(slotData.level)||1),f=1+(level-1)*0.05,s=stratagemById(slotData.stratagemId);
    return{side:side,slot:slot,heroId:h.id,hero:h,level:level,maxHp:Math.round(h.hp*f),hp:Math.round(h.hp*f),
      atk:Math.round(h.atk*f),def:Math.round(h.def*f),spd:h.spd,crit:h.crit,rage:0,alive:true,
      stratagemId:s?s.id:null,stratagem:s,stratagemState:{tramMacAttemptedTurn:-1,tuKhamTriggeredRound:-1,negateUsed:false},actionCount:0,statuses:emptyStatuses()};
  }
  function atk(u){return u.atk*(u.statuses.buffTurns>0?1+u.statuses.buffAtkRatio:1);}
  function def(u){var n=u.def;if(u.statuses.armorBreakTurns>0)n*=1-u.statuses.armorBreakAmount;if(u.statuses.buffTurns>0)n*=1+u.statuses.buffDefRatio;return n;}
  function living(side,b){return b[side].filter(function(u){return!!u&&u.alive;});}
  function enemies(side,b){return living(side==='player'?'enemy':'player',b);}
  function bySlots(list,slots){return list.filter(function(u){return slots.indexOf(u.slot)!==-1;});}
  function resolveTargets(type,actor,b){
    var es=enemies(actor.side,b),as=living(actor.side,b),r,i;
    switch(type){
      case'enemy_front_single':r=bySlots(es,FRONT_ROW);if(!r.length)r=bySlots(es,BACK_ROW);return r.length?[r[0]]:[];
      case'enemy_front_all':r=bySlots(es,FRONT_ROW);return r.length?r:bySlots(es,BACK_ROW);
      case'enemy_back_all':r=bySlots(es,BACK_ROW);return r.length?r:bySlots(es,FRONT_ROW);
      case'enemy_all':return es.slice();
      case'enemy_column':r=bySlots(es,COLUMNS[actor.slot%3]||[]);if(r.length)return r;for(i=0;i<COLUMNS.length;i++){r=bySlots(es,COLUMNS[i]);if(r.length)return r;}return[];
      case'enemy_top2_hp':return es.slice().sort(function(a,b){return b.hp-a.hp||a.slot-b.slot;}).slice(0,2);
      case'enemy_highest_atk':return es.slice().sort(function(a,b){return atk(b)-atk(a)||a.slot-b.slot;}).slice(0,1);
      case'ally_all':return as.slice();
      case'ally_front_all':r=bySlots(as,FRONT_ROW);return r.length?r:bySlots(as,BACK_ROW);
      case'ally_lowest_hp':return as.slice().sort(function(a,b){return a.hp-b.hp||a.slot-b.slot;}).slice(0,1);
      case'self':return[actor];
      default:return[];
    }
  }
  function effectTargets(effect,actor,primary,b){if(!effect.applyTo)return primary;if(effect.applyTo==='self')return[actor];return resolveTargets(effect.applyTo,actor,b);}
  function heal(u,n){if(!u||!u.alive)return 0;var old=u.hp;u.hp=Math.min(u.maxHp,u.hp+n);return u.hp-old;}
  function infoFor(u){return{side:u.side,slot:u.slot,dmg:0,heal:0,shield:0,isCrit:false,negated:false,statusApplied:[],hpAfter:u.hp,maxHp:u.maxHp,rageAfter:u.rage};}
  function absorbShield(u,n){var used=Math.min(u.statuses.shieldAmount,n);u.statuses.shieldAmount-=used;if(u.statuses.shieldAmount<=0){u.statuses.shieldAmount=0;u.statuses.shieldTurns=0;}return n-used;}
  // Shared incoming-damage path: first-hit immunity, then shield pool, then HP.
  function receiveDamage(target,amount,b,source){
    if(!target||!target.alive)return{hpDamage:0,negated:false,shieldDamage:0};
    if(target.stratagemId==='vo_dich_thuan'&&!target.stratagemState.negateUsed){target.stratagemState.negateUsed=true;return{hpDamage:0,negated:true,shieldDamage:0};}
    var afterShield=absorbShield(target,Math.max(0,amount)),hpDamage=Math.min(afterShield,target.hp);
    target.hp-=hpDamage;if(target.hp<=0){target.hp=0;target.alive=false;}
    if(source&&hpDamage>0)b.damageBySlot[source.side][source.slot]+=hpDamage;
    return{hpDamage:hpDamage,negated:false,shieldDamage:amount-afterShield};
  }
  function computeDamage(source,target,mult,opts,info,b){
    if(!target.alive)return{defenderAlive:false,hasCounter:false,negated:false};
    var chase=source.stratagemId==='truy_kich'&&target.hp/target.maxHp<0.35?0.30:0;
    var du=(opts.isSkill||opts.isCombo)&&source.stratagemId==='du_du'?0.15:0;
    var raw=Math.max(1,atk(source)*mult*(1+chase+du)*(100/(100+def(target))));
    var critChance=source.crit+(opts.bonusCrit||0)+(source.statuses.critBonusTurns>0?source.statuses.critBonus:0),critical=Math.random()<critChance;
    var amount=Math.max(1,Math.round(critical?raw*GAME_CONFIG.CRIT_MULTIPLIER:raw));
    var got=receiveDamage(target,amount,b,source);
    // A negated damage instance is still a landed hit: it grants rage and
    // consumes Tram Mac's once-per-turn trigger attempt.
    rage(target,GAME_CONFIG.RAGE_ON_HIT);
    if(!got.negated&&source.stratagemId==='hut_mau'&&got.hpDamage>0)heal(source,Math.round(got.hpDamage*0.2));
    if((opts.isSkill||opts.isCombo)&&source.stratagemId==='tram_mac'&&source.stratagemState.tramMacAttemptedTurn!==b.turnNumber){
      source.stratagemState.tramMacAttemptedTurn=b.turnNumber;
      if(Math.random()<0.35){target.statuses.silenceTurns=Math.max(target.statuses.silenceTurns,1);target.statuses.appliedAtAction.silenceTurns=target.actionCount;info.statusApplied.push('silence');}
    }
    info.dmg+=got.hpDamage;if(critical)info.isCrit=true;if(got.negated)info.negated=true;
    return{defenderAlive:target.alive,hasCounter:target.statuses.counterStanceTurns>0,negated:got.negated};
  }
  function queueCounter(countering,target,b){
    if(!countering.alive||!target.alive||countering.statuses.counterStanceTurns<=0)return;
    var raw=atk(countering)*countering.statuses.counterStanceAtkRatio*(100/(100+def(target)));
    var got=receiveDamage(target,Math.max(1,Math.round(raw)),b,countering);
    b.pendingCounters.push({actor:countering,target:target,damage:got.hpDamage,negated:got.negated});
  }
  function flushCounters(b){while(b.pendingCounters.length){var c=b.pendingCounters.shift();b.steps.push({
    turn:b.turnNumber,actorSide:c.actor.side,actorSlot:c.actor.slot,actorId:c.actor.heroId,actionType:'counter',skillName:'Phản Đòn',comboId:null,quote:'',
    targets:[{side:c.target.side,slot:c.target.slot,dmg:c.damage,heal:0,shield:0,isCrit:false,negated:c.negated,statusApplied:[],hpAfter:c.target.hp,maxHp:c.target.maxHp,rageAfter:c.target.rage}],
    actorRageAfter:c.actor.rage});}}
  function applyEffect(e,source,target,info){
    var n,actual;switch(e.type){
      case'heal':actual=heal(target,Math.round(atk(source)*e.atkRatio));info.heal+=actual;break;
      case'heal_pct_max_hp':actual=heal(target,Math.round(target.maxHp*e.ratio));info.heal+=actual;break;
      case'rage':rage(target,e.amount);break;
      case'rage_drain':target.rage=Math.max(0,target.rage-e.amount);info.statusApplied.push('rage_drain');break;
      case'armor_break':target.statuses.armorBreakTurns=e.duration;target.statuses.armorBreakAmount=e.amount;target.statuses.appliedAtAction.armorBreakTurns=target.actionCount;info.statusApplied.push('armor_break');break;
      case'shield':n=Math.round((e.source==='self_max_hp'?source.maxHp:target.maxHp)*e.hpRatio);target.statuses.shieldAmount+=n;target.statuses.shieldTurns=Math.max(target.statuses.shieldTurns,e.duration||999);target.statuses.appliedAtAction.shieldTurns=target.actionCount;info.shield+=n;break;
      case'counter_stance':source.statuses.counterStanceTurns=e.duration;source.statuses.counterStanceAtkRatio=e.counterAtkRatio;source.statuses.appliedAtAction.counterStanceTurns=source.actionCount;info.statusApplied.push('counter_stance');break;
      case'silence':if(Math.random()<e.chance){target.statuses.silenceTurns=Math.max(target.statuses.silenceTurns,e.duration);target.statuses.appliedAtAction.silenceTurns=target.actionCount;info.statusApplied.push('silence');}break;
      case'buff_atk_def':target.statuses.buffTurns=e.duration;target.statuses.buffAtkRatio=e.atkRatio;target.statuses.buffDefRatio=e.defRatio;target.statuses.appliedAtAction.buffTurns=target.actionCount;info.statusApplied.push('buff_atk_def');break;
      case'burn':target.statuses.burnTurns=e.duration;target.statuses.burnAtkRatio=e.atkRatio;target.statuses.burnSourceAtk=atk(source);info.statusApplied.push('burn');break;
      case'crit_chance':if(e.timing!=='before_damage'){target.statuses.critBonusTurns=e.duration||1;target.statuses.critBonus=e.amount;target.statuses.appliedAtAction.critBonusTurns=target.actionCount;info.statusApplied.push('crit_chance');}break;
      case'stun':if(Math.random()<e.chance){target.statuses.stunTurns=Math.max(target.statuses.stunTurns,e.duration);target.statuses.appliedAtAction.stunTurns=target.actionCount;info.statusApplied.push('stun');}break;
      case'cleanse':target.statuses.silenceTurns=0;target.statuses.armorBreakTurns=0;target.statuses.burnTurns=0;target.statuses.stunTurns=0;info.statusApplied.push('cleanse');break;
      default:break;
    }
  }
  function applyStartStratagems(b){['player','enemy'].forEach(function(side){var list=living(side,b),has=list.some(function(u){return u.stratagemId==='tu_kham';});if(has)list.forEach(function(u){if(u.stratagemId==='du_du')rage(u,1);});});}
  function applyTuKham(caster,b){if(caster.stratagemId!=='tu_kham'||caster.stratagemState.tuKhamTriggeredRound===b.turnNumber)return;var ally=living(caster.side,b).find(function(u){return u!==caster&&u.stratagemId==='du_du';});if(ally){rage(ally,1);caster.stratagemState.tuKhamTriggeredRound=b.turnNumber;}}
  function comboKey(c){return c.pair.slice().sort().join('|');}
  function determineAction(u,b){
    if(u.statuses.silenceTurns>0||u.rage<GAME_CONFIG.MAX_RAGE)return{type:'basic'};
    var c=comboById(u.hero.comboId);
    if(c&&c.pair&&c.pair.length>=2){
      var partner=living(u.side,b).some(function(x){return x!==u&&c.pair.indexOf(x.heroId)!==-1;});
      if(partner&&!b.comboUsedThisRound[u.side][comboKey(c)])return{type:'combo',combo:c};
    }
    return{type:'skill',skill:u.hero.skill};
  }
  function makeStep(u,type,name,id){return{turn:0,actorSide:u.side,actorSlot:u.slot,actorId:u.heroId,actionType:type,skillName:name,comboId:id||null,quote:u.hero.quote||'',targets:[],actorRageAfter:0};}
  function executeBasic(u,b){
    var targets=resolveTargets('enemy_front_single',u,b),step=makeStep(u,'basic','Đánh Thường'),hits=[];
    targets.forEach(function(t){var info=infoFor(t),result=computeDamage(u,t,1,{isBasic:true},info,b);hits.push({target:t,result:result,info:info});});
    hits.forEach(function(h){if(h.result.defenderAlive&&h.result.hasCounter&&!h.result.negated)queueCounter(h.target,u,b);});
    hits.forEach(function(h){h.info.hpAfter=h.target.hp;h.info.rageAfter=h.target.rage;step.targets.push(h.info);});
    if(hits.length)rage(u,GAME_CONFIG.RAGE_ON_ATTACK);
    step.turn=b.turnNumber;step.actorRageAfter=u.rage;b.steps.push(step);flushCounters(b);
  }
  function executeAbility(u,ability,type,b){
    u.rage=Math.max(0,u.rage-GAME_CONFIG.MAX_RAGE);
    var step=makeStep(u,type,ability.name,type==='combo'?ability.id:null),map=Object.create(null);
    function ensure(t){var k=t.side+'-'+t.slot;if(!map[k])map[k]={unit:t,info:infoFor(t)};return map[k].info;}
    var primary=resolveTargets(ability.target,u,b),bonus=0;primary.forEach(ensure);
    (ability.effects||[]).forEach(function(e){if(e.type==='crit_chance'&&e.timing==='before_damage')bonus+=e.amount;});
    var hits=[];
    if(ability.damageMult>0)primary.forEach(function(t){if(!t.alive)return;var result=computeDamage(u,t,ability.damageMult,{isSkill:type==='skill',isCombo:type==='combo',bonusCrit:bonus},ensure(t),b);hits.push({target:t,result:result});});
    // AoE damage is fully applied before counter processing.
    hits.forEach(function(h){if(h.result.defenderAlive&&h.result.hasCounter&&!h.result.negated)queueCounter(h.target,u,b);});
    (ability.effects||[]).forEach(function(e){effectTargets(e,u,primary,b).forEach(function(t){applyEffect(e,u,t,ensure(t));});});
    applyTuKham(u,b);
    Object.keys(map).forEach(function(k){var x=map[k];x.info.hpAfter=x.unit.hp;x.info.rageAfter=x.unit.rage;step.targets.push(x.info);});
    if(type==='combo')b.comboUsedThisRound[u.side][comboKey(ability)]=true;
    step.turn=b.turnNumber;step.actorRageAfter=u.rage;b.steps.push(step);flushCounters(b);
  }
  function execute(u,action,b){if(action.type==='basic')executeBasic(u,b);else executeAbility(u,action.type==='combo'?action.combo:action.skill,action.type,b);}
  function decrement(u){var s=u.statuses;['silenceTurns','stunTurns','armorBreakTurns','buffTurns','critBonusTurns','counterStanceTurns','shieldTurns'].forEach(function(k){if(s[k]>0&&s.appliedAtAction[k]!==u.actionCount){s[k]--;if(k==='shieldTurns'&&s[k]===0)s.shieldAmount=0;}});}
  function processBurn(u,b){
    var s=u.statuses;if(!u.alive||s.burnTurns<=0)return;
    var amount=Math.max(1,Math.round(s.burnSourceAtk*s.burnAtkRatio));
    // Burn ignores DEF, but shield and first-incoming-hit immunity still apply.
    var got=receiveDamage(u,amount,b,null);
    b.steps.push({turn:b.turnNumber,actorSide:u.side,actorSlot:u.slot,actorId:u.heroId,actionType:'burn',skillName:'Bỏng',comboId:null,quote:'',
      targets:[{side:u.side,slot:u.slot,dmg:got.hpDamage,heal:0,shield:0,isCrit:false,negated:got.negated,statusApplied:[],hpAfter:u.hp,maxHp:u.maxHp,rageAfter:u.rage}],actorRageAfter:u.rage});
    s.burnTurns--;
  }
  function processTurn(u,b){if(!u.alive)return;u.actionCount=(u.actionCount||0)+1;processBurn(u,b);if(!u.alive)return;if(u.statuses.stunTurns>0){decrement(u);return;}execute(u,determineAction(u,b),b);decrement(u);}
  function order(b){return living('player',b).concat(living('enemy',b)).sort(function(a,c){return c.spd-a.spd||(a.side===c.side?a.slot-c.slot:(a.side==='player'?-1:1));});}
  function winner(b){var p=living('player',b).length,e=living('enemy',b).length;if(p&&!e)return'player';if(!p&&e)return'enemy';if(!p&&!e)return'draw';return null;}
  function maxTurnWinner(b){
    function sum(list){var max=0,hp=0;list.forEach(function(u){if(u){max+=u.maxHp;if(u.alive)hp+=u.hp;}});return{hp:hp,pct:max?hp/max:0};}
    var p=sum(b.player),e=sum(b.enemy);if(Math.abs(p.pct-e.pct)>0.0001)return p.pct>e.pct?'player':'enemy';if(p.hp!==e.hp)return p.hp>e.hp?'player':'enemy';return'draw';
  }
  function simulateBattle(pTeam,eTeam){
    var b={player:[],enemy:[],steps:[],pendingCounters:[],turnNumber:0,comboUsedThisRound:{player:Object.create(null),enemy:Object.create(null)},damageBySlot:{player:[0,0,0,0,0,0],enemy:[0,0,0,0,0,0]}};
    for(var i=0;i<6;i++){b.player.push(createUnit(pTeam&&pTeam[i],'player',i));b.enemy.push(createUnit(eTeam&&eTeam[i],'enemy',i));}
    applyStartStratagems(b);var win=winner(b),reason=win?'ko':null;
    for(var round=1;!win&&round<=GAME_CONFIG.MAX_TURNS;round++){
      b.turnNumber=round;b.comboUsedThisRound={player:Object.create(null),enemy:Object.create(null)};
      var sequence=order(b);for(var j=0;j<sequence.length;j++){if(!sequence[j].alive)continue;processTurn(sequence[j],b);win=winner(b);if(win){reason='ko';break;}}
    }
    if(!win){win=maxTurnWinner(b);reason='max_turns';b.turnNumber=GAME_CONFIG.MAX_TURNS;}
    return{winner:win,endReason:reason,totalTurns:b.turnNumber,summary:{playerDmgBySlot:b.damageBySlot.player,enemyDmgBySlot:b.damageBySlot.enemy},steps:b.steps};
  }
  root.BattleEngine={getDefaultTeams:getDefaultTeams,saveTeams:saveTeams,loadTeams:loadTeams,inheritHero:inheritHero,simulateBattle:simulateBattle,
    __test:{createUnit:createUnit,receiveDamage:receiveDamage,computeDamage:computeDamage,infoFor:infoFor,processBurn:processBurn,resolveTargets:resolveTargets,determineAction:determineAction,queueCounter:queueCounter,flushCounters:flushCounters,applyEffect:applyEffect,applyTuKham:applyTuKham,applyStartStratagems:applyStartStratagems,executeAbility:executeAbility,decrement:decrement,processTurn:processTurn,maxTurnWinner:maxTurnWinner,atk:atk,def:def}};
})(typeof window!=='undefined'?window:globalThis);
