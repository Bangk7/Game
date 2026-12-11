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
 assert.equal(t.hp,1000);assert.equal(t.rage,1);assert.equal(t.statuses.shieldAmount,400);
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
 assert.equal(b.steps[0].actionType,'counter');assert.equal(attacker.rage,0);assert.equal(counter.rage,0);
}
console.log('Engine v2.1 prototype tests passed.');
