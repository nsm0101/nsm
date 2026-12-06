// Run against a local static server. Requires Playwright (development only).
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = process.env.DOGHOUSE_URL || 'http://127.0.0.1:8000';
const screenshotDir = process.env.DOGHOUSE_SCREENSHOTS;
async function enter(page){
  await page.locator('#primary').tap();
  if(await page.locator('#packing').count()){
    await page.getByRole('button',{name:'Crayons',exact:true}).tap();
    await page.getByRole('button',{name:'Cardboard',exact:true}).tap();
    await page.getByRole('button',{name:'Visit Craft Corner',exact:true}).tap();
  }
}

(async () => {
  const browser = await chromium.launch({headless:true, ...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {})});
  try {
    for (const software of [false, true]) {
      const page = await browser.newPage({viewport:{width:393,height:851}, deviceScaleFactor:3, isMobile:true, hasTouch:true});
      const errors=[];
      page.on('pageerror', e=>errors.push(e.message));
      await page.addInitScript(({software})=>{
        window.metrics={buffers:0,deleted:0,reads:0,frames:0,draws:0};
        const get=HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext=function(type,...args){if(software&&type==='webgl')return null;return get.call(this,type,...args)};
        for(const [method,key] of [['createBuffer','buffers'],['deleteBuffer','deleted'],['drawArrays','draws']]) {
          const original=WebGLRenderingContext.prototype[method];
          WebGLRenderingContext.prototype[method]=function(...args){metrics[key]++;return original.apply(this,args)};
        }
        const rect=Element.prototype.getBoundingClientRect;
        Element.prototype.getBoundingClientRect=function(...args){if(this.id==='world')metrics.reads++;return rect.apply(this,args)};
        const raf=window.requestAnimationFrame;
        window.requestAnimationFrame=fn=>raf.call(window,t=>{metrics.frames++;fn(t)});
        window.setHidden=hidden=>{
          Object.defineProperty(document,'hidden',{configurable:true,value:hidden});
          document.dispatchEvent(new Event('visibilitychange'));
        };
      }, {software});
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
      await page.goto(base);await page.waitForTimeout(400);
      const startup=await page.evaluate(()=>({...metrics}));
      if(!software)assert.equal(startup.buffers,2,'one scene and one player at startup');
      const switching=await page.evaluate(()=>{
        const count=metrics.buffers,times=[];
        for(let i=0;i<8;i++){const t=performance.now();World.set(i%2?'front':'back',0);times.push(performance.now()-t)}
        return {newBuffers:metrics.buffers-count,times};
      });
      assert.equal(switching.newBuffers,0,'front/back reuse geometry');
      await page.evaluate(()=>World.set('room',0));await page.waitForTimeout(400);
      const walking=await page.evaluate(async()=>{
        const before={...metrics};World.walk(1.5,0);await new Promise(r=>setTimeout(r,1200));
        return {reads:metrics.reads-before.reads,frames:metrics.frames-before.frames};
      });
      assert.equal(walking.reads,0,'walking must not force layout');assert(walking.frames>1);
      const idle=await page.evaluate(async()=>{const n=metrics.frames;await new Promise(r=>setTimeout(r,200));return metrics.frames-n});
      assert.equal(idle,0,'no idle rendering');
      for(let i=0;i<8;i++){
        await page.evaluate(i=>World.set('room',i),i);await page.waitForTimeout(100);
        if(!software)assert(await page.evaluate(()=>metrics.buffers-metrics.deleted<=6),'bounded GPU cache');
      }
      await page.evaluate(()=>{World.set('front',0);window.rideDone=0;World.ride(0,2,()=>window.rideDone++);setHidden(true)});
      const pausedFrames=await page.evaluate(()=>metrics.frames);await page.waitForTimeout(1800);
      assert.equal(await page.evaluate(()=>metrics.frames),pausedFrames,'no background rendering');
      assert.equal(await page.evaluate(()=>window.rideDone),0);
      await page.evaluate(()=>setHidden(false));await page.waitForTimeout(200);
      assert.equal(await page.evaluate(()=>window.rideDone),0,'lift resumes without jumping to the end');
      await page.waitForFunction(()=>window.rideDone===1);
      if(!software){
        const supported=await page.evaluate(()=>{
          const gl=document.getElementById('world').getContext('webgl');
          window.lose=gl.getExtension('WEBGL_lose_context');
          if(!lose)return false;lose.loseContext();return true;
        });
        assert(supported,'context-loss test extension available');await page.waitForTimeout(100);
        const stopped=await page.evaluate(()=>metrics.frames);
        await page.evaluate(()=>World.walk(.5,0));await page.waitForTimeout(100);
        assert.equal(await page.evaluate(()=>metrics.frames),stopped);
        await page.evaluate(()=>{window.restored=false;document.getElementById('world').addEventListener('webglcontextrestored',()=>window.restored=true,{once:true});lose.restoreContext()});
        await page.waitForFunction(()=>window.restored);await page.waitForTimeout(200);
        assert.equal(await page.evaluate(()=>document.getElementById('world').getContext('webgl').getError()),0);
      }
      // Real touch input still enters a room after renderer changes.
      await page.reload();await enter(page);
      assert.equal(await page.locator('#viewLabel').textContent(),'BoxPup');
      await page.locator('#primary').tap();assert(await page.locator('#activity').isVisible());
      await page.locator('#close').tap();
      const box=await page.locator('#world').boundingBox();
      await page.mouse.move(box.x+box.width*.4,box.y+box.height*.5);
      await page.mouse.down();await page.mouse.move(box.x+box.width*.65,box.y+box.height*.5,{steps:6});await page.mouse.up();
      await page.waitForTimeout(900);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(screenshotDir){fs.mkdirSync(screenshotDir,{recursive:true});await page.screenshot({path:`${screenshotDir}/phone-${software?'software':'webgl'}.png`});}
      await page.setViewportSize({width:1280,height:800});await page.waitForTimeout(250);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
      if(screenshotDir)await page.screenshot({path:`${screenshotDir}/tablet-${software?'software':'webgl'}.png`});
      assert.deepEqual(errors,[]);
      console.log(JSON.stringify({software,startup,switching,walking,idle,errors}));
      await page.close();
    }
    // Play every round through the real controls, including save and unlock flow.
    const page=await browser.newPage({viewport:{width:393,height:851},isMobile:true,hasTouch:true});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(base);await enter(page);
    for(let room=0;room<8;room++){
      await page.locator('#primary').tap();
      for(let round=0;round<3;round++){
        if(room===3){
          // A tune must pause while hidden, then resume in the same sequence.
          if(round===0){
            await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new Event('visibilitychange'))});
            await page.waitForTimeout(2800);
            assert(await page.locator('.act-bell').first().isDisabled());
            await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new Event('visibilitychange'))});
          }
          await page.waitForFunction(()=>!document.querySelector('.act-bell').disabled);
        }
        for(let step=0;step<60 && !await page.locator('.act-next').count();step++){
          await page.locator('.act-hint').tap();
          const hint=await page.locator('.act-message').textContent();
          if(room===0){
            const item=hint.startsWith('Any color')?'Grape':hint.match(/Choose (.+)\./)[1];
            await page.getByRole('button',{name:new RegExp('^'+item+'$','i')}).tap();
          }
          if(room===1){const name=hint.match(/Next comes (\w+)/)[1];await page.locator('.act-material').filter({hasText:name}).tap();}
          if(room===2){const name=hint.match(/Add (\w+) next/)[1];await page.getByRole('button',{name:new RegExp('^'+name+'$','i')}).tap();}
          if(room===3){const name=hint.match(/pad is (\w+)/)[1];await page.getByRole('button',{name:`${name} pad`,exact:true}).tap();}
          if(room===4){
            const [,n,orientation]=hint.match(/Pick (\d+) squares and set the tape (\w+)/);
            await page.getByRole('button',{name:`${n} squares`,exact:true}).tap();
            const turn=page.getByRole('button',{name:/Turn tape/});
            if(!(await turn.textContent()).toLowerCase().includes(orientation))await turn.tap();
            await page.getByRole('button',{name:'Stick tape',exact:true}).tap();
          }
          if(room===5){const cue=await page.locator('.act-star-cue').textContent();await page.getByRole('button',{name:cue.match(/Find (\w\d)/)[1],exact:true}).tap();}
          if(room===6){
            const item=hint.startsWith('Try ')?hint.match(/Try (.+)\./)[1]:'Check outfit';
            await page.getByRole('button',{name:item,exact:true}).tap();
          }
          if(room===7){
            const direction=hint.match(/square (\w+)/)[1];
            const current=await page.locator('.act-space-ship').getAttribute('aria-label');
            let [,r,c]=current.match(/row (\d+), column (\d+)/).map(Number);
            if(direction==='right')c++;if(direction==='left')c--;if(direction==='down')r++;if(direction==='up')r--;
            await page.locator(`.act-space-cell[aria-label$="row ${r}, column ${c}"]`).tap();
          }
        }
        assert(await page.locator('.act-next').count(),`room ${room}, round ${round} is solvable`);
        await page.locator('.act-next').tap();
      }
      await page.locator('#winBox').tap();
      assert.equal(await page.locator('#count').textContent(),`${room+1}/8`);
      if(room<7){await page.locator('#next').tap();await page.waitForFunction(()=>document.getElementById('viewLabel').textContent===Cast.friends[JSON.parse(localStorage.getItem('doozie-box-hunt-v2')).done][0]);}
    }
    await page.locator('#next').tap();
    for(const guest of [3,6,7,2])await page.locator(`[data-guest="${guest}"]`).tap();
    assert.equal(await page.locator('#dlgTitle').textContent(),'You’re the Playday Captain!');
    await page.locator('#again').tap();
    await page.reload();assert.equal(await page.locator('#count').textContent(),'8/8');
    assert.deepEqual(errors,[]);console.log('PASS: all 24 rounds, unlocks, finale, music pause/resume, saved progress.');
    await page.goto(`${base}/Doozies-Doghouse.html`);await page.locator('#primary').tap();
    assert.equal(await page.locator('#count').textContent(),'8/8');
    assert(await page.locator('[data-room="7"]').isEnabled());
    console.log('PASS: offline bundle starts and restores progress.');
    await page.close();
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
