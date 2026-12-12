// Run: node prototypes/vanilla-js/tests/engine.test.js
'use strict';
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const heroes=[
 {id:'a',hp:1000,atk:100,def:100,spd:100,crit:0,comboId:'ab',skill:{name:'A skill',target:'enemy_all',damageMult:1,effects:[]}},
 {id:'b',hp:1000,atk:100,def:100,spd:90,crit:0,comboId:'ab',skill:{name:'B skill',target:'enemy_all',damageMult:1,effects:[]}},
 {id:'c',hp:1000,atk:100,def:100,spd:80,crit:0,skill:{name:'C skill',target:'enemy_all',damageMult:1,effects:[]}}
];
const combos=[{id:'ab',pair:['a','b'],name:'AB combo',target:'enemy_all',damageMult:1,effects:[]}];
const stratagems=['tu_kham','du_du','vo_dich_thuan','tram_mac','hut_mau','truy_kich'].map(id=>({id}));
const ctx={GAME_CONFIG:{MAX_RAGE:4,MAX_TURNS:1,RAGE_ON_HIT:1,RAGE_ON_ATTACK:2,CRIT_MULTIPLIER:1.5,FRONT_ROW:[0,1,2],BACK_ROW:[3,4,5],COLUMNS:[[0,3],[1,4],[2,5]]},
 HEROES:heroes,COMBOS:combos,STRATAGEMS:stratagems,localStorage:{setItem(){},getItem(){return null;}},Math:Object.create(Math)};
ctx.Math.random=()=>0.99;ctx.window=ctx;
vm.runInNewContext(fs.readFileSync('prototypes/vanilla-js/engine.js','utf8'),ctx);
const api=ctx.BattleEngine;
const unit=(id,side='player',slot=0,stratagemId=null)=>api.__test.createUnit({heroId:id,level:1,stratagemId},side,slot);
const battle=()=>({turnNumber:1,steps:[],pendingCounters:[],damageBySlot:{player:[0,0,0,0,0,0],enemy:[0,0,0,0,0,0]}});

// Fully shielded direct hit still grants target rage.
{
 const a=unit('a'),t=unit('c','enemy');t.statuses.shieldAmount=500;
 const b=battle(),info=api.__test.infoFor(t);
 api.__test.computeDamage(a,t,1,{isBasic:true},info,b);
 assert.equal(t.hp,1000);assert.equal(t.rage,1);assert.equal(t.statuses.shieldAmount,450);
}
// Burn bypasses DEF, consumes shield first, and grants no rage.
{
 const t=unit('c','enemy');t.statuses.burnTurns=1;t.statuses.burnAtkRatio=.5;t.statuses.burnSourceAtk=100;t.statuses.shieldAmount=100;
 const b=battle();api.__test.processBurn(t,b);
 assert.equal(t.hp,1000);assert.equal(t.statuses.shieldAmount,50);assert.equal(t.rage,0);
}
// First incoming damage is negated once for the entire battle.
{
 const t=unit('c','enemy',0,'vo_dich_thuan'),b=battle();
 assert.equal(api.__test.receiveDamage(t,100,b,unit('a')).negated,true);
 assert.equal(api.__test.receiveDamage(t,100,b,unit('a')).hpDamage,100);
}
// Row targeting uses GAME_CONFIG arrays and falls back to back row.
{
 const a=unit('a'),back=unit('c','enemy',3);
 const b={player:[a,null,null,null,null,null],enemy:[null,null,null,back,null,null]};
 assert.equal(api.__test.resolveTargets('enemy_front_single',a,b)[0],back);
}
// Ally front-row targeting falls back to the back row when the front is empty.
{
 const actor=unit('a','player',3),enemy=unit('c','enemy');
 const b={player:[null,null,null,actor,null,null],enemy:[enemy]};
 const targets=api.__test.resolveTargets('ally_front_all',actor,b);
 assert.deepEqual(targets.map(u=>u.slot),[3]);
}
// If only the back row is deployed, ally front targeting returns every living back-row ally.
{
 const actor=unit('a','player',3),backAlly=unit('b','player',4),enemy=unit('c','enemy');
 const b={player:[null,null,null,actor,backAlly,null],enemy:[enemy]};
 const targets=api.__test.resolveTargets('ally_front_all',actor,b);
 assert.deepEqual(targets.map(u=>u.slot),[3,4]);
}
// A combo cannot be selected without a living partner.
{
 const a=unit('a'),partner=unit('b','player',1);partner.alive=false;a.rage=4;
 const b={player:[a,partner,null,null,null,null],enemy:[unit('c','enemy')],comboUsedThisRound:{player:Object.create(null),enemy:Object.create(null)}};
 assert.equal(api.__test.determineAction(a,b).type,'skill');
}
// Counter is a separate step and does not grant rage or chain.
{
 const counter=unit('c','enemy'),attacker=unit('a');
 counter.statuses.counterStanceTurns=1;counter.statuses.counterStanceAtkRatio=.6;
 const b=battle();api.__test.queueCounter(counter,attacker,b);api.__test.flushCounters(b);
 assert.equal(b.steps[0].actionType,'counter');assert.equal(b.steps[0].targets[0].dmg,30);assert.equal(attacker.rage,0);assert.equal(counter.rage,0);
}

// Tram Mac consumes one attempt per actor turn even when the chance fails.
{
 const actor=unit('a','player',0,'tram_mac'),t1=unit('c','enemy',0),t2=unit('c','enemy',1),b=battle();
 let calls=0;ctx.Math.random=()=>{calls++;return calls===2?0:0.99;};
 api.__test.computeDamage(actor,t1,1,{isSkill:true},api.__test.infoFor(t1),b);
 api.__test.computeDamage(actor,t2,1,{isSkill:true},api.__test.infoFor(t2),b);
 assert.equal(calls,3);assert.equal(t1.statuses.silenceTurns,1);assert.equal(t2.statuses.silenceTurns,0);
 ctx.Math.random=()=>0.99;
}
// A negated skill hit still grants rage and consumes Tram Mac's failed attempt.
{
 const actor=unit('a','player',0,'tram_mac'),immune=unit('c','enemy',0,'vo_dich_thuan'),next=unit('c','enemy',1),b=battle();
 let calls=0;ctx.Math.random=()=>{calls++;return 0.99;};
 const first=api.__test.infoFor(immune);
 api.__test.computeDamage(actor,immune,1,{isSkill:true},first,b);
 assert.equal(first.negated,true);assert.equal(immune.hp,1000);assert.equal(immune.rage,1);
 assert.equal(actor.stratagemState.tramMacAttemptedTurn,1);
 const second=api.__test.infoFor(next);
 api.__test.computeDamage(actor,next,1,{isSkill:true},second,b);
 assert.equal(next.rage,1);assert.equal(next.statuses.silenceTurns,0);
 assert.equal(calls,3); // crit + one failed Tram Mac roll + second crit, no second proc roll
 ctx.Math.random=()=>0.99;
}
// Tu Kham grants Du Du rage only once in the same round.
{
 const caster=unit('a','player',0,'tu_kham'),ally=unit('b','player',1,'du_du');
 const b={turnNumber:1,player:[caster,ally],enemy:[]};
 api.__test.applyTuKham(caster,b);api.__test.applyTuKham(caster,b);
 assert.equal(ally.rage,1);
}
// A combo pair is shared between both partners and locked for the side this round.
{
 const a=unit('a'),partner=unit('b','player',1);a.rage=4;
 const b={player:[a,partner],enemy:[unit('c','enemy')],comboUsedThisRound:{player:Object.create(null),enemy:Object.create(null)}};
 assert.equal(api.__test.determineAction(a,b).type,'combo');
 b.comboUsedThisRound.player['a|b']=true;
 assert.equal(api.__test.determineAction(a,b).type,'skill');
}
// Buffs replace; shields stack and keep the longest duration.
{
 const source=unit('a'),target=unit('c'),info=api.__test.infoFor(target);
 api.__test.applyEffect({type:'buff_atk_def',duration:2,atkRatio:.2,defRatio:.1},source,target,info);
 api.__test.applyEffect({type:'buff_atk_def',duration:1,atkRatio:.5,defRatio:.3},source,target,info);
 assert.equal(target.statuses.buffAtkRatio,.5);assert.equal(target.statuses.buffTurns,1);
 api.__test.applyEffect({type:'shield',hpRatio:.1,duration:2},source,target,info);
 api.__test.applyEffect({type:'shield',hpRatio:.2,duration:5},source,target,info);
 assert.equal(target.statuses.shieldAmount,300);assert.equal(target.statuses.shieldTurns,5);
}
// Top-two targeting uses absolute HP; highest ATK includes buffs.
{
 const actor=unit('a'),low=unit('c','enemy',0),high=unit('c','enemy',1);
 low.hp=400;high.hp=600;
 const b={player:[actor],enemy:[low,high]};
 assert.equal(api.__test.resolveTargets('enemy_top2_hp',actor,b)[0],high);
 low.statuses.buffTurns=2;low.statuses.buffAtkRatio=1;
 assert.equal(api.__test.resolveTargets('enemy_highest_atk',actor,b)[0],low);
}

 // Basic attack rage: actor +2, target +1.
 {
  const result=api.simulateBattle([{heroId:'a',level:1},null,null,null,null,null],[{heroId:'c',level:1},null,null,null,null,null]);
  assert.equal(result.steps[0].actionType,'basic');assert.equal(result.steps[0].actorRageAfter,2);
  assert.equal(result.steps[0].targets[0].rageAfter,1);
 }
 // Skill spends four rage and grants the target one rage on a landed hit.
 {
  const actor=unit('a'),target=unit('c','enemy'),b=battle();actor.rage=4;b.player=[actor];b.enemy=[target];
  api.__test.executeAbility(actor,actor.hero.skill,'skill',b);
  assert.equal(actor.rage,0);assert.equal(target.rage,1);
 }
 // A temporary crit-chance status is included in the current attack calculation.
 {
  const actor=unit('a'),target=unit('c','enemy'),b=battle();
  actor.statuses.critBonusTurns=1;actor.statuses.critBonus=.5;ctx.Math.random=()=>.25;
  const info=api.__test.infoFor(target);
  api.__test.computeDamage(actor,target,1,{isBasic:true},info,b);
  assert.equal(info.isCrit,true);ctx.Math.random=()=>.99;
 }

// A self-applied one-turn counter stance survives the action that applies it.
{
 const actor=unit('a');actor.actionCount=1;
 api.__test.applyEffect({type:'counter_stance',duration:1,counterAtkRatio:.6},actor,actor,api.__test.infoFor(actor));
 api.__test.decrement(actor);
 assert.equal(actor.statuses.counterStanceTurns,1);
}
// A one-turn stun is consumed once, not twice, when its target's turn is skipped.
{
 const target=unit('c');target.actionCount=1;target.statuses.stunTurns=2;
 api.__test.decrement(target);
 assert.equal(target.statuses.stunTurns,1);
}
// A self-applied one-turn buff is not shortened at the end of its casting action.
{
 const actor=unit('a');actor.actionCount=1;
 api.__test.applyEffect({type:'buff_atk_def',duration:1,atkRatio:.2,defRatio:.1},actor,actor,api.__test.infoFor(actor));
 api.__test.decrement(actor);
 assert.equal(actor.statuses.buffTurns,1);
}

// Truy Kich checks pre-hit HP and applies its bonus on every qualifying hit.
{
 const actor=unit('a','player',0,'truy_kich'),target=unit('c','enemy');target.hp=349;
 const b=battle();
 const first=api.__test.infoFor(target);
 api.__test.computeDamage(actor,target,1,{isBasic:true},first,b);
 assert.equal(first.dmg,65);
 const second=api.__test.infoFor(target);
 api.__test.computeDamage(actor,target,1,{isBasic:true},second,b);
 assert.equal(second.dmg,65);
}
// Du Du gets +1 starting rage when an allied Tu Kham is present.
{
 const caster=unit('a','player',0,'tu_kham'),ally=unit('b','player',1,'du_du');
 const b={player:[caster,ally],enemy:[]};
 api.__test.applyStartStratagems(b);
 assert.equal(ally.rage,1);
}
// Du Du's +15% bonus applies to skill damage, not basic attacks.
{
 const actor=unit('a','player',0,'du_du'),normal=unit('c','enemy'),boosted=unit('c','enemy');
 const b1=battle(),b2=battle();
 api.__test.computeDamage(actor,normal,1,{isBasic:true},api.__test.infoFor(normal),b1);
 api.__test.computeDamage(actor,boosted,1,{isSkill:true},api.__test.infoFor(boosted),b2);
 assert.equal(normal.hp,950);
 assert.equal(boosted.hp,943);
}
// AoE resolves every primary hit before any counter step is processed.
{
 const actor=unit('a'),one=unit('b','enemy',0),two=unit('c','enemy',1);
 one.statuses.counterStanceTurns=1;one.statuses.counterStanceAtkRatio=.6;
 two.statuses.counterStanceTurns=1;two.statuses.counterStanceAtkRatio=.6;
 actor.rage=4;
 const b={turnNumber:1,player:[actor],enemy:[one,two],steps:[],pendingCounters:[],
   damageBySlot:{player:[0,0,0,0,0,0],enemy:[0,0,0,0,0,0]},
   comboUsedThisRound:{player:Object.create(null),enemy:Object.create(null)}};
 api.__test.executeAbility(actor,actor.hero.skill,'skill',b);
 assert.equal(one.hp,950);assert.equal(two.hp,950);
 assert.equal(b.steps[0].actionType,'skill');
 assert.equal(b.steps[1].actionType,'counter');assert.equal(b.steps[2].actionType,'counter');
 assert.equal(actor.hp,940);
}
// A combo used by one partner locks the pair for that side until the next round.
{
 const actor=unit('a'),partner=unit('b','player',1),enemy=unit('c','enemy');
 actor.rage=4;
 const b={turnNumber:1,player:[actor,partner],enemy:[enemy],steps:[],pendingCounters:[],
   damageBySlot:{player:[0,0,0,0,0,0],enemy:[0,0,0,0,0,0]},
   comboUsedThisRound:{player:Object.create(null),enemy:Object.create(null)}};
 api.__test.executeAbility(actor,combos[0],'combo',b);
 partner.rage=4;
 assert.equal(api.__test.determineAction(partner,b).type,'skill');
 b.turnNumber=2;b.comboUsedThisRound={player:Object.create(null),enemy:Object.create(null)};
 partner.rage=4;
 assert.equal(api.__test.determineAction(partner,b).type,'combo');
}

// Empty slots remain six-wide in battle summaries; an empty battle is a draw.
{
 const result=api.simulateBattle([null,null,null,null,null,null],[null,null,null,null,null,null]);
 assert.equal(result.winner,'draw');assert.equal(result.summary.playerDmgBySlot.length,6);assert.equal(result.summary.enemyDmgBySlot.length,6);
}
// Max-turn tie-break compares HP percentage, then absolute HP, then draw.
{
 const p=unit('c'),e=unit('c','enemy');p.maxHp=100;p.hp=50;e.hp=100;e.maxHp=200;
 assert.equal(api.__test.maxTurnWinner({player:[p],enemy:[e]}),'enemy');
 e.hp=50;e.maxHp=100;
 assert.equal(api.__test.maxTurnWinner({player:[p],enemy:[e]}),'draw');
}

console.log('Engine v2.1 prototype tests passed.');
